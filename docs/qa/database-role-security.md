# DNU-FIC V1.1.0-RC.3 — Database Role Separation & Append-Only Audit Security

- **Migration / Provisioning Script**: [setup-db-roles.sql](file:///home/aiot-ws1/DNU-FIC/prisma/scripts/setup-db-roles.sql)
- **Immutability Trigger Migration (Stage 7)**: [202612070007_stage7_audit_immutability_trigger/migration.sql](file:///home/aiot-ws1/DNU-FIC/prisma/migrations/202612070007_stage7_audit_immutability_trigger/migration.sql)
- **Verification Test Suite**: [rc3-hardening.test.ts](file:///home/aiot-ws1/DNU-FIC/tests/rc3-hardening.test.ts)

## 1. Least-Privilege Role Matrix

| Role | Intended Usage | Schema / DDL Privileges | `_prisma_migrations` | Domain App Tables | `audit_logs` Table | Superuser / Role Admin |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`dnu_fic`** (Owner / Migration) | Prisma migrations (`migrate deploy`), backup (`pg_dump`), restore (`pg_restore`), bootstrap scripts | Owner of schema & tables (`CREATE`, `ALTER`, `DROP`) | Full owner access | Full owner access | Owner (blocked from `UPDATE`/`DELETE` via trigger unless explicitly altered by owner outside runtime) | Container superuser/owner |
| **`dnu_fic_app`** (Runtime App Role) | Runtime Next.js `DATABASE_URL` in pilot & production containers | **`USAGE ON SCHEMA public` ONLY** (`REVOKE CREATE ON SCHEMA public` from `PUBLIC` & `dnu_fic_app`) | **`SELECT` ONLY** (`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked) | `SELECT`, `INSERT`, `UPDATE`, `DELETE` (+ sequence `USAGE`, `SELECT`) | **`SELECT`, `INSERT` ONLY** (`REVOKE ALL` then `GRANT SELECT, INSERT`) | `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT` |

## 2. Defense-in-Depth on `audit_logs`

Even if an application bug or SQL injection payload occurred under the runtime DB connection:
1. **Trigger layer** (`AUDIT_LOG_IMMUTABLE` from Stage 7): blocks row-level `UPDATE` and `DELETE`.
2. **Role privilege layer** (`dnu_fic_app` in RC.3): prevents runtime connection from executing `UPDATE`, `DELETE`, `TRUNCATE TABLE audit_logs`, `ALTER TABLE audit_logs ...`, `ALTER TABLE audit_logs DISABLE TRIGGER ALL`, or arbitrary DDL (`CREATE TABLE ...`).

## 3. Automated Proof (`tests/rc3-hardening.test.ts`)

Verified against live PostgreSQL 16 (`dnu-fic-db`):
- Connecting directly as `dnu_fic_app`:
  - `INSERT` into `audit_logs` + `SELECT` on `audit_logs` -> **SUCCEEDS**.
  - `UPDATE audit_logs SET ...` -> **REJECTED** (`permission denied` / PostgreSQL enforcement).
  - `DELETE FROM audit_logs ...` -> **REJECTED**.
  - `TRUNCATE TABLE audit_logs` -> **REJECTED**.
  - `ALTER TABLE audit_logs DISABLE TRIGGER ALL` -> **REJECTED** (must be owner of table `audit_logs`).
  - `ALTER TABLE audit_logs ADD COLUMN ...` -> **REJECTED**.
  - `CREATE TABLE public.rc3_unauthorized_ddl (...)` -> **REJECTED**.
  - Normal domain queries (`department.findMany`) -> **SUCCEEDS**.

## 4. Pilot / Production Cutover Requirement

- Development/CI test suites continue running migrations & cleanup with `dnu_fic` as needed.
- For pilot/production `web` runtime, set `DATABASE_URL` to authenticate as `dnu_fic_app` with a strong secret password rotated via `ALTER ROLE dnu_fic_app WITH PASSWORD '<STRONG_SECRET>';` before startup, and run `npx prisma migrate deploy` strictly in the deployment step using `DIRECT_MIGRATION_URL` (`dnu_fic`).
