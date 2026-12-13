CREATE TABLE "essoft_rosters" (
  "scope" TEXT PRIMARY KEY,
  "sourceAt" TIMESTAMPTZ(3) NOT NULL,
  "syncedAt" TIMESTAMPTZ(3) NOT NULL,
  "students" JSONB NOT NULL CHECK (jsonb_typeof("students") = 'array')
);
