-- DNU-FIC V1.1.0-RC.3 Database Role Separation & Append-Only Audit Log Enforcement
-- Run as PostgreSQL owner role `dnu_fic` during migration / bootstrap, NOT as `dnu_fic_app`.
-- Separates:
--   1. `dnu_fic` (owner / migration role: DDL + Prisma migrations + backups)
--   2. `dnu_fic_app` (runtime least-privilege role: CRUD on domain tables, INSERT+SELECT ONLY on `audit_logs`)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dnu_fic_app') THEN
    CREATE ROLE dnu_fic_app WITH LOGIN PASSWORD 'dnu_fic_app_change_me_in_prod' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  ELSE
    ALTER ROLE dnu_fic_app WITH NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Restrict schema creation & database privileges
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM dnu_fic_app;
REVOKE ALL ON DATABASE dnu_fic FROM PUBLIC;
GRANT CONNECT ON DATABASE dnu_fic TO dnu_fic_app;
GRANT USAGE ON SCHEMA public TO dnu_fic_app;

-- Grant standard DML on all tables except audit_logs and Prisma migration metadata
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dnu_fic_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dnu_fic_app;

-- Protect migration table from runtime mutation
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE _prisma_migrations FROM dnu_fic_app;
GRANT SELECT ON TABLE _prisma_migrations TO dnu_fic_app;

-- Enforce strict append-only guarantees on audit_logs (no UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER)
REVOKE ALL PRIVILEGES ON TABLE audit_logs FROM dnu_fic_app;
REVOKE ALL PRIVILEGES ON TABLE audit_logs FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE audit_logs TO dnu_fic_app;

-- Ensure future tables created by migration role `dnu_fic` remain writable without granting DDL
ALTER DEFAULT PRIVILEGES FOR ROLE dnu_fic IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dnu_fic_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dnu_fic IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dnu_fic_app;
