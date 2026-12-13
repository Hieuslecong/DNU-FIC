BEGIN;

-- Keep the legacy UUID report table and its immutable trigger intact. This
-- additive index stores queryable identity; the artifact and lifecycle are
-- separate append-only records.
CREATE TABLE "essoft_academic_report_archive" (
  "report_id" UUID PRIMARY KEY REFERENCES "essoft_academic_reports"("id") ON DELETE RESTRICT,
  "report_type" TEXT NOT NULL CHECK ("report_type" IN ('WEEKLY','MONTHLY','SEMESTER','ACADEMIC_YEAR','CUSTOM')),
  "period_start" DATE NOT NULL,
  "period_end" DATE NOT NULL CHECK ("period_end">="period_start"),
  "scope" TEXT NOT NULL CHECK (length(trim("scope"))>0),
  "scope_version" TEXT NOT NULL CHECK (length(trim("scope_version"))>0),
  "cohort" INTEGER CHECK ("cohort" IS NULL OR "cohort" BETWEEN 15 AND 20),
  "series_key" CHAR(64) NOT NULL CHECK ("series_key" ~ '^[0-9a-f]{64}$'),
  "input_hash" CHAR(64) NOT NULL CHECK ("input_hash" ~ '^[0-9a-f]{64}$'),
  "revision" INTEGER NOT NULL CHECK ("revision">0),
  "supersedes_report_id" UUID REFERENCES "essoft_academic_report_archive"("report_id") ON DELETE RESTRICT,
  CHECK ("supersedes_report_id" IS NULL OR "supersedes_report_id"<>"report_id"),
  UNIQUE ("series_key","input_hash"),
  UNIQUE ("series_key","revision")
);
CREATE INDEX "ix_essoft_report_archive_period" ON "essoft_academic_report_archive" ("report_type","period_start" DESC);

CREATE TABLE "essoft_academic_report_artifacts" (
  "report_id" UUID PRIMARY KEY REFERENCES "essoft_academic_report_archive"("report_id") ON DELETE RESTRICT,
  "bytes" BYTEA NOT NULL CHECK (octet_length("bytes") BETWEEN 1 AND 8388608),
  "checksum" CHAR(64) NOT NULL CHECK ("checksum" ~ '^[0-9a-f]{64}$' AND "checksum"=encode(sha256("bytes"),'hex')),
  "filename" VARCHAR(120) NOT NULL CHECK (length("filename") BETWEEN 5 AND 120 AND "filename" ~ '^[A-Za-z0-9_-]+[.]xlsx$' AND position('..' in "filename")=0),
  "media_type" VARCHAR(100) NOT NULL CHECK ("media_type"='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  "size_bytes" INTEGER NOT NULL CHECK ("size_bytes" BETWEEN 1 AND 8388608 AND "size_bytes"=octet_length("bytes")),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "essoft_academic_report_events" (
  "id" UUID PRIMARY KEY,
  "report_id" UUID NOT NULL REFERENCES "essoft_academic_report_archive"("report_id") ON DELETE RESTRICT,
  "status" TEXT NOT NULL CHECK ("status" IN ('DRAFT','INCOMPLETE','FINALIZED')),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "details" JSONB NOT NULL CHECK (jsonb_typeof("details")='object')
);
CREATE INDEX "ix_essoft_report_events_latest" ON "essoft_academic_report_events" ("report_id","created_at" DESC,"id" DESC);
CREATE UNIQUE INDEX "uq_essoft_report_event_initial" ON "essoft_academic_report_events" ("report_id","status") WHERE "status" IN ('DRAFT','INCOMPLETE');
CREATE UNIQUE INDEX "uq_essoft_report_event_finalized" ON "essoft_academic_report_events" ("report_id") WHERE "status"='FINALIZED';

CREATE FUNCTION essoft_report_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE has_finalized BOOLEAN;
DECLARE has_draft BOOLEAN;
DECLARE has_incomplete BOOLEAN;
DECLARE event_count INTEGER;
DECLARE report_metadata JSONB;
DECLARE period_end DATE;
BEGIN
  PERFORM 1 FROM "essoft_academic_report_archive" WHERE "report_id"=NEW."report_id" FOR UPDATE;
  SELECT count(*), coalesce(bool_or("status"='FINALIZED'),false), coalesce(bool_or("status"='DRAFT'),false), coalesce(bool_or("status"='INCOMPLETE'),false)
    INTO event_count,has_finalized,has_draft,has_incomplete FROM "essoft_academic_report_events" WHERE "report_id"=NEW."report_id";
  IF event_count=0 THEN
    IF NEW."status" NOT IN ('DRAFT','INCOMPLETE') THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_INVALID_INITIAL_STATE';
    END IF;
  ELSIF has_finalized OR has_incomplete OR NOT has_draft OR NEW."status" NOT IN ('INCOMPLETE','FINALIZED') THEN
    RAISE EXCEPTION 'ESSOFT_REPORT_INVALID_TRANSITION';
  ELSIF NEW."status"='INCOMPLETE' THEN
    SELECT a."period_end",r."metadata" INTO period_end,report_metadata
      FROM "essoft_academic_report_archive" a JOIN "essoft_academic_reports" r ON r."id"=a."report_id"
      WHERE a."report_id"=NEW."report_id";
    IF period_end >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      OR coalesce((report_metadata->>'finalizationEligible')::boolean,false) IS TRUE THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_INVALID_INCOMPLETE_TRANSITION';
    END IF;
  END IF;
  IF NEW."status"='FINALIZED' THEN
    SELECT r."metadata",a."period_end" INTO report_metadata,period_end
      FROM "essoft_academic_reports" r JOIN "essoft_academic_report_archive" a ON a."report_id"=r."id"
      WHERE r."id"=NEW."report_id";
    IF NOT EXISTS (SELECT 1 FROM "essoft_academic_report_artifacts" WHERE "report_id"=NEW."report_id") THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_ARTIFACT_REQUIRED';
    END IF;
    IF coalesce((report_metadata->>'finalizationEligible')::boolean,false) IS NOT TRUE
      OR coalesce(jsonb_array_length(report_metadata->'dataQualityNotes'),1)<>0 THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_QUALITY_REQUIRED';
    END IF;
    IF report_metadata->>'reportType' IN ('SEMESTER','ACADEMIC_YEAR')
      AND report_metadata->>'calendarStatus' IS DISTINCT FROM 'VERIFIED' THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_VERIFIED_CALENDAR_REQUIRED';
    END IF;
    IF period_end >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN
      RAISE EXCEPTION 'ESSOFT_REPORT_PERIOD_OPEN';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER essoft_report_event_transition BEFORE INSERT ON "essoft_academic_report_events"
  FOR EACH ROW EXECUTE FUNCTION essoft_report_event_guard();

-- Export-attempt events are distinct from persisted artifacts. A crashed
-- caller can leave STARTED without mutating it; reconciliation can inspect it.
CREATE TABLE "essoft_academic_report_export_events" (
  "id" UUID PRIMARY KEY,
  "attempt_id" UUID NOT NULL,
  "event_type" TEXT NOT NULL CHECK ("event_type" IN ('STARTED','FAILED','PERSISTED')),
  "report_id" UUID REFERENCES "essoft_academic_report_archive"("report_id") ON DELETE RESTRICT,
  "series_key" CHAR(64) NOT NULL CHECK ("series_key" ~ '^[0-9a-f]{64}$'),
  "input_hash" CHAR(64) NOT NULL CHECK ("input_hash" ~ '^[0-9a-f]{64}$'),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "details" JSONB NOT NULL CHECK (jsonb_typeof("details")='object'),
  CHECK (("event_type"='PERSISTED') = ("report_id" IS NOT NULL)),
  UNIQUE ("attempt_id","event_type")
);
CREATE INDEX "ix_essoft_report_export_events_time" ON "essoft_academic_report_export_events" ("created_at" DESC);
CREATE FUNCTION essoft_report_export_event_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_count INTEGER;
DECLARE started BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."attempt_id"::text,0));
  SELECT count(*), coalesce(bool_or("event_type"='STARTED'),false) INTO event_count,started
    FROM "essoft_academic_report_export_events" WHERE "attempt_id"=NEW."attempt_id";
  IF event_count=0 THEN
    IF NEW."event_type"<>'STARTED' OR NEW."report_id" IS NOT NULL THEN RAISE EXCEPTION 'ESSOFT_EXPORT_ATTEMPT_MUST_START'; END IF;
  ELSE
    IF NOT started OR NEW."event_type" NOT IN ('FAILED','PERSISTED') OR event_count<>1 THEN RAISE EXCEPTION 'ESSOFT_EXPORT_ATTEMPT_INVALID_TRANSITION'; END IF;
  END IF;
  IF NEW."event_type"='PERSISTED' AND NOT EXISTS (
    SELECT 1 FROM "essoft_academic_report_artifacts" WHERE "report_id"=NEW."report_id"
  ) THEN RAISE EXCEPTION 'ESSOFT_EXPORT_ARTIFACT_REQUIRED'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER essoft_report_export_event_transition BEFORE INSERT ON "essoft_academic_report_export_events"
  FOR EACH ROW EXECUTE FUNCTION essoft_report_export_event_guard();
CREATE TRIGGER essoft_report_export_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_academic_report_export_events"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();

CREATE TRIGGER essoft_report_archive_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_academic_report_archive"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
CREATE TRIGGER essoft_report_artifacts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_academic_report_artifacts"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
CREATE TRIGGER essoft_report_events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_academic_report_events"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();

COMMIT;
