# ESSoft V5.1 · HTTT 18 - 01

The Linux worker uses the V5 DC-05 field names and paging parameters. The HTTPS envelope below is a proposed integration contract. Confirm it with the university before enabling access. All switches default off.

1. Sign in through the official portal as gv.cntt. Record permitted faculties, classes and operations without copying personal data. Confirm CNTT and HTTT 18 - 01 IDs. UI access alone leaves the worker disabled.
2. Obtain written approval for automated reads, a supported HTTPS endpoint and a delegated bearer token. Supply ESSOFT_ROSTER_URL (no query), ESSOFT_ACCESS_TOKEN (worker only), ESSOFT_FACULTY_ID, ESSOFT_CLASS_ID and ESSOFT_READ_APPROVED=DC-05 through the service environment. Keep secrets outside the repository and browser. The issuer must renew expired tokens externally.
3. Run `node_modules/.bin/tsx scripts/essoft-sync.ts` from the repository root. With storage disabled the worker reports only count, source time and storage status. Compare the count at that timestamp with the portal. Check student codes and names against the authorized source in an approved environment before publishing.
4. After storage approval for student code and name, deploy the Prisma migration through the normal release process. Supply DATABASE_URL and ESSOFT_STORAGE_APPROVED=DC-05. Repeat three times and compare the roster with the same source snapshot. Each successful run replaces one scope atomically. Empty or partial snapshots leave the last roster intact.
5. For approved web access configure the same IDs and read/storage flags on the web service plus ESSOFT_WEB_APPROVED=DC-05. The /essoft page uses GET /api/v1/essoft. Confirm the proposed reader policy with the data owner. Non-synthetic ACADEMIC_STAFF and FACULTY_LEAD accounts need ALL or CNTT department scope. Disable web approval on revocation. A failed refresh leaves the prior snapshot available while web approval remains enabled.
6. Only if periodic access is supported, schedule the same command with a Linux timer at the approved interval. Monitor nonzero exits. No schedule is installed by default.

## Source contract

The request uses id_khoa, id_lop, page (starting at 1), pageSize (100) and fields. Each HTTP 200 JSON page must carry the same sourceAt and total. A synthetic final page follows.

```json
{
  "account":"gv.cntt", "dataset":"DC-05", "facultyCode":"CNTT",
  "className":"HTTT 18 - 01", "sourceAt":"2026-01-01T00:00:00Z",
  "page":1, "total":1, "hasMore":false, "nextPage":null,
  "items":[{"ID_sv":"1","Ma_sv":"S1","Ho_ten":"Test","ID_khoa":1,"ID_lop":2}]
}
```

Non-final pages require nextPage equal to page plus one. Limits are 100 pages and 2,000 students. Only DC-05 is implemented. Other catalogs, statuses, grades, graduation and scheduling require separate scope confirmation and mappings.

## CNTT K15-K20 aggregate feed

The separate Python `sync_pipeline/` collector produces a full-cohort aggregate
snapshot for the DNU-FIC API at `POST /api/v1/essoft/sync`. It is intentionally
separate from the DC-05 roster contract above. The summary feed includes the
67-class catalog, aggregate status counts and rates, decision timelines,
retake/debt metrics, and teaching-load aggregates. It does not accept individual
student rows or store collection diagnostics.

The receiving route and reader API remain disabled until all configuration is
approved in the web service environment:

- `ESSOFT_SUMMARY_INGEST_APPROVED=CNTT-K15-K20`
- `ESSOFT_SUMMARY_WEB_APPROVED=CNTT-K15-K20`
- `DNU_FIC_SYNC_TOKEN` as a separate service bearer secret of at least 32 characters

The worker reads `DNU_FIC_SYNC_URL` and `DNU_FIC_SYNC_TOKEN` from its own `.env`.
It only publishes a complete 67-class snapshot when all three feeds report
`ok`; the current KLGD total-count mismatch and paused NhapDiem OIDC both prevent
publication. The receiver rejects partial samples, PII, schema mismatches, and
snapshots older than the stored one. Its database migration is pending and has
not been applied to any database.

Run `node_modules/.bin/vitest run tests/essoft.test.ts`. To include the replay test, set ESSOFT_TEST_DATABASE_URL to a disposable PostgreSQL database with the new migration applied.
