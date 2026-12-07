# Rollback Runbook — DNU-FIC V1.1 Lean

This runbook separates **import batch rollback**, **identity reconciliation undo**, **application container rollback**, and **full database restore** so operators choose the least destructive recovery path.

---

## 1. Reversible Application-Level Rollbacks (No Downtime)

### A. TKB Excel Import Batch Rollback
If an imported TKB batch introduced bad or wrong-semester assignments:
- Open `Cài đặt & Nguồn dữ liệu -> Nhập thời khóa biểu` (or call `POST /api/v1/imports/[id]/rollback`).
- Deletes assignments created exclusively by that `ImportBatch`, rolls back batch status, and writes an immutable `AuditLog` event without touching other semesters or manual records.

### B. Identity Reconciliation Link Undo (`UNDO_LINK`)
If a human linked an `UNRESOLVED_IDENTITY` group to the wrong `Lecturer`:
- Open `Cài đặt & Nguồn dữ liệu -> Chất lượng dữ liệu` -> click **Undo** next to the `LINK_EXISTING` action (or call `POST /api/v1/data-quality/reconcile` with `{ action: "UNDO_LINK", action_id_to_undo }`).
- Atomically reverts affected `TeachingAssignment.lecturerId` back to `null` (`identityStatus = "UNRESOLVED_IDENTITY"`), marks the reconciliation action `UNDONE`, and records an `AuditLog` entry.

---

## 2. Application Code / Container Rollback (Backward-Compatible Schema)

When rolling back `web` to a previous Release Candidate / baseline tag (e.g., `v1.1-stage5` or commit `4ceb6b5`) whose additive migrations do not conflict:

```bash
# 1. Capture pre-rollback database safety backup first
docker exec dnu-fic-db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "/var/backups/dnu-fic/pre_rollback_$(date -u +%Y%m%dT%H%M%SZ).dump"

# 2. Checkout target release tag / image and rebuild web only
git checkout <previous-verified-commit-or-tag>
docker compose build web
docker compose up -d web

# 3. Verify healthcheck
curl -fsS http://127.0.0.1:3001/api/v1/health
```

---

## 3. Full Schema + Data Rollback (Database Restore)

Required only when reverting an applied Prisma schema migration (`_prisma_migrations`) or recovering from severe data corruption:

```bash
docker compose stop web
pg_restore -h 127.0.0.1 -p 54322 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  --clean --if-exists --no-owner --no-privileges \
  "/var/backups/dnu-fic/<known_good_backup>.dump"
git checkout <matching-code-commit>
docker compose build web
docker compose up -d web
```

Never run `prisma migrate reset` or `prisma db push --force-reset` against production or staging databases holding real records.
