# 05 — Kế hoạch triển khai, QA và release gate
## 1. Giai đoạn phát triển
Không phát hành production chỉ vì UI đẹp. Mỗi giai đoạn có code, test, evidence, review và rollback plan. Thời lượng chưa chốt vì chưa biết team/infra và quy định trường; ưu tiên milestone theo phụ thuộc.

| Stage | Deliverable | Gate |
|---|---|---|
| 0 Discovery | Audit repo/stack, source mapping, ADR, policy gaps, threat model, backlog | Build baseline, lockfile, scope được duyệt; không bịa policy |
| 1 Foundation | Repo, DB migrations, auth/RBAC/scope, CI, design system, semester context | Login, unauthorized/scope test, migrations clean DB, 6 menu |
| 2 Data integration | Staging import, normalize, diff, approval, lineage, fixtures | Golden source counts; 2nd import idempotent; rollback test |
| 3 Faculty & Schedule | Global search, 5-tab shell, directory, weekly matrix, calendars, conflict engine | Tra cứu chính xác; lịch tuần 19; unknown/busy semantics |
| 4 Workload | Policy versioning, confirmations, ledger, forecast, alerts | Decimal golden tests, annual/term split, unknown policy, correction |
| 5 Dashboard & Realtime | 4 KPI, tasks, charts, SSE/outbox, freshness | KPI drilldown reconciliation; reconnect/replay; measured latency |
| 6 Coordination | Proposal, preflight, approval, concurrency, calendar | Concurrent assignment, potential conflict, rollback |
| 7 Quality | Surveys, privacy, review workflow, evidence, revisions | One-use eligibility, suppression, authorization, approval locking |
| 8 Reports & Security | Scoped exports, reporting snapshots, audit, performance, backups | Security tests, restore, accessibility and visual review |
| 9 Pilot/Release | UAT khoa CNTT, training/runbook, data/policy sign-off | No blocking defects, approved policy, release evidence |

P0 pilot may stop after stage 5 with P1 screens hidden or explicitly disabled; do not present disabled features as complete. V1 only after stages 6–9 pass. P2 external sync after authorized API and privacy review.

## 2. Test matrix (minimum required)
Test expected values independent from implementation; no tests that simply call same calculator twice. Add negative/edge tests for every changed module.
| ID | Scope | Test | Expected |
|---|---|---|---|
| T01 | FR-04 | Workbook with hidden rows + 2 header rows + numbering row | All 3,878 TKB records read; numbering excluded |
| T02 | FR-04 | K20 aux 47 rows | Separate comparison; no automatic append |
| T03 | FR-04 | Same hash twice | No duplicate effective assignments or events |
| T04 | FR-04 | Partial file misses record | No automatic cancellation |
| T05 | FR-04 | Full snapshot removal proposal | Explicit diff/approval, preserve history |
| T06 | FR-04 | Broken dates, mixed phase, formula missing cache | Quarantine/warning; no invented events |
| T07 | FR-04/20 | Malicious zip/huge file/invalid format | Reject safely, no execution |
| T08 | FR-02 | Similar names and blank codes | No wrong merge; unresolved queue |
| T09 | FR-02 | Search with/without Vietnamese accents, code | Same authorized match set, no data leak |
| T10 | FR-03 | CH/TG Cơ hữu only | M1 unknown until verified |
| T11 | FR-01/03 | Change term / category effective date | Prior term unchanged |
| T12 | FR-05/06 | Golden 14 rows | 27 occurrence candidates, 135 planned periods |
| T13 | FR-05 | Golden week 19 | 4 events, 20 planned periods |
| T14 | FR-05 | Holiday/cancel/reschedule | Approved exception, no double count |
| T15 | FR-07 | Adjacent [08:00,09:00), [09:00,10:00) | No overlap |
| T16 | FR-07 | Same lecturer/class/room overlap | Correct conflict categories and canonical dedupe |
| T17 | FR-07 | Same session, no exact times | Potential conflict, not proven |
| T18 | FR-07 | Approved shared class/team teaching | Exception recorded, no silent suppression |
| T19 | FR-12 | No calendar record | Unknown/no recorded schedule, not free |
| T20 | FR-12 | Private meeting | Only busy shown outside permission |
| T21 | FR-13 | Past scheduled event not confirmed | Actual not incremented |
| T22 | FR-13 | Confirmed 4 of planned 5, revision | Effective actual 4; correction version audit |
| T23 | FR-08 | Missing policy/target/factor | Unknown, no fabricated delta |
| T24 | FR-08 | Approved annual target without term split | Annual only; no term shortage claim |
| T25 | FR-08 | Synthetic target 150, reduction 20, planned 140×1, actual 50 | Adjusted 130, forecast 140, delta +10 if policy permits; separate cap |
| T26 | FR-08 | Decimal factors, zero target, negative inputs | Exact deterministic rounding, ratio null at zero, invalid rejected |
| T27 | FR-09 | Confirm + cancel + reschedule + duplicate | Forecast excludes replaced/cancelled/confirmed remaining duplication |
| T28 | FR-10 | Click KPI and compare list count | Identical scope/filter/version, totals reconcile |
| T29 | FR-10 | Actual future/missing | Null, no zero/false progress |
| T30 | FR-11 | Commit → SSE → chart & profile | Correct version; latency recorded |
| T31 | FR-11 | Disconnect/reconnect duplicate/out-of-order event | Reconcile snapshot; stale status; no rollback |
| T32 | FR-11 | Worker failure/retry | Outbox retained, idempotent recovery, stale indicator |
| T33 | FR-14 | Two concurrent approvals conflicting schedule | One accepted or explicit authorized resolution; other 409 |
| T34 | FR-14 | Candidate no busy record but availability unknown | No automatic “rảnh” recommendation |
| T35 | FR-15 | Duplicate token, wrong target, campaign closed | Rejected; no duplicate response |
| T36 | FR-16 | Sample below threshold + filter intersections | Suppressed, not inferable via exports/API |
| T37 | FR-16 | Missing question / multiple teachers | Valid denominator; per lecturer target |
| T38 | FR-17/18 | Draft→submit→return→approve | Correct permission/transition/version audit |
| T39 | FR-18 | Edit approved review | Reject direct edit, revision workflow |
| T40 | FR-18 | No survey data | Not zero; no auto rating |
| T41 | FR-19 | Export filtered records | Matches UI count and units; metadata included |
| T42 | FR-19/20 | Formula injection in name/comment | Escaped cell; no executable formula |
| T43 | FR-20 | Lecturer accesses other private profile/review/export | 403/404; no leakage |
| T44 | FR-20 | Scope change during SSE | No unauthorized events |
| T45 | FR-20 | Audit read/write and PII logs | Protected, redacted, no token/PII |
| T46 | NFR | 1440/1920/1024/mobile, long Vietnamese labels | No clipping, readable, usable |
| T47 | NFR | Keyboard/search/drawer/focus and contrast | Accessible flows, no color-only meaning |
| T48 | NFR | 50 concurrent pilot users, realistic dataset | Measured p95 vs target; report environment |
| T49 | NFR | DB restore to staging | Verify data counts/hash and auth, measure RPO/RTO |
| T50 | NFR | Clean checkout install/build/migrate/run tests | Reproducible documented commands |
| T51 | FR-21 | Historical policy version change | Old report reproducible; comparison warnings |
| T52 | FR-04 | Import with conflicting manual/confirmed changes | Block unsafe overwrite, reconciliation |

Use synthetic fixtures by default; source file exact hash tests opt-in local secure environment. Record test run command, commit, dataset, environment, expected/actual, logs/screenshots. No report `PASS` without executing and inspecting results. Coverage is supporting signal, not sufficient evidence; prioritize critical domain invariants and negative tests.

## 3. UAT scenarios for leadership
| Scenario | Acceptance |
|---|---|
| Find lecturer and check this week's timetable | Search → quick profile → schedule; no extra menu hopping |
| Check M1 staffing | Filter M1; source verified, unknown visible separately |
| Investigate over-target | Click KPI, filter table, open calculation source |
| Find meeting time | Weekly matrix, distinguish busy/no record/available |
| Import changed TKB | Upload, diff, fix/quarantine, approve; existing reviews/confirmations safe |
| Submit leadership feedback | Open lecturer review, evidence, comment, approval audit |
| Export semester report | Select scope, preview, export authorized report |

## 4. Release requirements
- All P0/P1 requirements in release scope traceable to automated or documented manual test evidence; no critical/high unresolved data-integrity/security defect, no blocking UAT issue.
- Real source reconciliation and independent QA review; verify calculations against independent fixture expectations and source rows. At least two separate review passes (domain/engineering and visual/security), do not call self-review independent human sign-off.
- Production approval: policy owners confirm semester, M1, workload formula/caps, attendance source, survey privacy threshold, review workflow and access matrix. If policy missing, keep affected functions unavailable/unknown; do not release feature that claims verified results.
- No mock/demo data in production, no hidden placeholder APIs, no test-only auth or credentials; CI clean build + migration plan + rollback strategy; dependency scan/license audit, data retention, encrypted backup and restore drill.
- Required operational files: architecture ADRs, OpenAPI, DB migrations, deployment guide, .env.example, smoke test, incident response, backup/restore, data dictionary, known limitations, change log, UAT evidence.

## 5. Deployment & monitoring
Staging first; separate database/user/storage/secrets from production. Deploy on approved host (WS or Track to be decided by owner), use TLS proxy and private DB network; restrict SSH/admin. No hardcoded server IP/password. Health/readiness distinguish app up from DB/job lag. Monitor API latency/error, projection lag, SSE connections/reconnects, import failures, disk/backups and alerts. Define notification recipients and escalation. Daily backup target subject to approval; restore drill before release. Keep previous artifact version, migration compatibility and rollback/forward-fix runbook. Rollback DB only with data-loss risk assessment and explicit approval.
