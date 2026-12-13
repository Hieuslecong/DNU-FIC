CREATE TABLE "essoft_academic_summaries" (
  "scope" TEXT PRIMARY KEY CHECK ("scope" = 'CNTT-K15-K20'),
  "sourceAt" TIMESTAMPTZ(3) NOT NULL,
  "syncedAt" TIMESTAMPTZ(3) NOT NULL,
  "payload" JSONB NOT NULL
    CHECK (jsonb_typeof("payload") = 'object')
    CHECK (jsonb_array_length("payload"->'classes') = 67)
);

CREATE INDEX "ix_essoft_academic_summaries_source_at"
  ON "essoft_academic_summaries" ("sourceAt" DESC);
