BEGIN;
-- No replacement of V2.0 JSON documents. Further observations reference their original payload.
CREATE TABLE "essoft_observations" (
  "id" VARCHAR(64) PRIMARY KEY CHECK ("id" ~ '^[0-9a-f]{64}$'),
  "runId" UUID UNIQUE,
  "payloadHash" VARCHAR(64) NOT NULL REFERENCES "essoft_summary_history"("hash") ON DELETE RESTRICT,
  "contentHash" VARCHAR(64) NOT NULL CHECK ("contentHash" ~ '^[0-9a-f]{64}$'),
  "previousId" VARCHAR(64) REFERENCES "essoft_observations"("id") ON DELETE RESTRICT,
  "generatedAt" TEXT NOT NULL,
  "startedAt" TIMESTAMPTZ(3),
  "endedAt" TIMESTAMPTZ(3) NOT NULL,
  "sourceUpdatedAt" TIMESTAMPTZ(3),
  "importedAt" TIMESTAMPTZ(3) NOT NULL,
  "scope" TEXT NOT NULL CHECK ("scope"='CNTT-K15-K20'),
  "status" TEXT NOT NULL CHECK ("status" IN ('ok','unchanged')),
  "schemaVersion" TEXT NOT NULL,
  "metricVersion" TEXT NOT NULL,
  "classCount" INT NOT NULL CHECK ("classCount"=67),
  "studentCount" INT NOT NULL CHECK ("studentCount">=0),
  "anomalyCount" INT NOT NULL CHECK ("anomalyCount">=0),
  CHECK ("startedAt" IS NULL OR "startedAt"<="endedAt")
);
CREATE INDEX "ix_essoft_observations_scope_time" ON "essoft_observations" ("scope","endedAt" DESC);
CREATE INDEX "ix_essoft_observations_content" ON "essoft_observations" ("scope","contentHash");

CREATE TABLE "essoft_collection_attempts" (
  "runId" UUID PRIMARY KEY,
  "scope" TEXT NOT NULL CHECK ("scope"='CNTT-K15-K20'),
  "startedAt" TIMESTAMPTZ(3),
  "endedAt" TIMESTAMPTZ(3) NOT NULL,
  "importedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "status" TEXT NOT NULL CHECK ("status" IN ('failed','partial')),
  "reason" TEXT NOT NULL CHECK ("reason" IN ('collection_failed','incomplete','validation_failed','delivery_failed')),
  CHECK ("startedAt" IS NULL OR "startedAt"<="endedAt")
);
CREATE INDEX "ix_essoft_attempts_scope_time" ON "essoft_collection_attempts" ("scope","endedAt" DESC);

CREATE TABLE "essoft_academic_reports" (
  "id" UUID PRIMARY KEY,
  "generated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB NOT NULL CHECK (jsonb_typeof("metadata")='object')
);
CREATE INDEX "ix_essoft_reports_generated_at" ON "essoft_academic_reports" ("generated_at" DESC);

-- One-time canonicalisation of persisted V2.0 JSON, matching snapshotHash's key order.
CREATE FUNCTION essoft_migration_canonical(v jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
BEGIN
  CASE jsonb_typeof(v)
    WHEN 'object' THEN
      RETURN (SELECT '{' || coalesce(string_agg(to_json(k)::text || ':' || essoft_migration_canonical(x),
        ',' ORDER BY k COLLATE "C"), '') || '}' FROM jsonb_each(v) AS e(k,x));
    WHEN 'array' THEN
      RETURN (SELECT '[' || coalesce(string_agg(essoft_migration_canonical(x), ',' ORDER BY i), '') || ']'
        FROM jsonb_array_elements(v) WITH ORDINALITY AS e(x,i));
    WHEN 'number' THEN RETURN trim_scale(v::text::numeric)::text;
    ELSE RETURN v::text;
  END CASE;
END;
$$;

-- Account for a complete current-only V2.0 document predating history capture.
-- An older projection without coverage/anomaly fields has no validated V2.0 identity.
INSERT INTO "essoft_summary_history" ("hash","scope","sourceAt","syncedAt","payload")
SELECT encode(sha256(convert_to(essoft_migration_canonical(s."payload"),'UTF8')),'hex'),
       s."scope",s."sourceAt",s."syncedAt",s."payload"
FROM "essoft_academic_summaries" s
WHERE s."payload"->'meta'->'source_status' = '{"qlsinhvien":"ok","nhapdiem":"ok","klgd":"ok"}'::jsonb
  AND jsonb_typeof(s."payload"->'extended_modules'->'nhapdiem'->'coverage')='array'
  AND jsonb_typeof(s."payload"->'anomalies')='array'
  AND NOT EXISTS (SELECT 1 FROM "essoft_summary_history" h WHERE h."scope"=s."scope" AND h."sourceAt"=s."sourceAt")
ON CONFLICT ("hash") DO NOTHING;

-- A migrated V2.0 hash remains addressable. Do not infer timestamps that were never collected.
WITH original AS (
  SELECT *, encode(sha256(convert_to(essoft_migration_canonical(
    jsonb_set("payload",'{meta,generated_at}','""'::jsonb)), 'UTF8')),'hex') AS digest
  FROM "essoft_summary_history"
  WHERE "payload"->'meta'->'source_status' = '{"qlsinhvien":"ok","nhapdiem":"ok","klgd":"ok"}'::jsonb
    AND "payload"->'extended_modules'->'nhapdiem'->'coverage' IS NOT NULL
)
INSERT INTO "essoft_observations" (
  "id","payloadHash","contentHash","previousId","generatedAt","endedAt","importedAt",
  "scope","status","schemaVersion","metricVersion","classCount","studentCount","anomalyCount")
SELECT "hash", "hash", digest, lag("hash") OVER w, "payload"->'meta'->>'generated_at', "sourceAt", "syncedAt",
  "scope", CASE WHEN lag(digest) OVER w = digest THEN 'unchanged' ELSE 'ok' END,
  '2.0','2.0', ("payload"->'summary'->>'class_count')::int, ("payload"->'summary'->>'student_count')::int,
  coalesce(jsonb_array_length("payload"->'anomalies'),0)
FROM original WINDOW w AS (PARTITION BY "scope" ORDER BY "sourceAt","hash");

DROP FUNCTION essoft_migration_canonical(jsonb);

CREATE FUNCTION essoft_reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ESSOFT_APPEND_ONLY: % %', TG_TABLE_NAME, TG_OP;
END;
$$;
CREATE TRIGGER essoft_history_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_summary_history"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
CREATE TRIGGER essoft_observations_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_observations"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
CREATE TRIGGER essoft_attempts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_collection_attempts"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
CREATE TRIGGER essoft_reports_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON "essoft_academic_reports"
  FOR EACH STATEMENT EXECUTE FUNCTION essoft_reject_mutation();
COMMIT;
