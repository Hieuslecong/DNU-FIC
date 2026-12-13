-- Keep the existing latest snapshot intact. Archive its predecessor lazily on first commit.
CREATE TABLE "essoft_summary_history" (
  "hash" VARCHAR(64) PRIMARY KEY CHECK ("hash" ~ '^[0-9a-f]{64}$'),
  "scope" TEXT NOT NULL CHECK ("scope" = 'CNTT-K15-K20'),
  "sourceAt" TIMESTAMPTZ(3) NOT NULL,
  "syncedAt" TIMESTAMPTZ(3) NOT NULL,
  "payload" JSONB NOT NULL CHECK (
    jsonb_typeof("payload") = 'object' AND "payload" ? 'classes'
    AND jsonb_array_length("payload"->'classes') = 67
  )
);
CREATE INDEX "ix_essoft_history_scope_time" ON "essoft_summary_history" ("scope", "sourceAt" DESC);
