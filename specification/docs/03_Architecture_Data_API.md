# 03 — Kiến trúc, dữ liệu, API và realtime
## 1. Architecture Decision Record (ADR đề xuất)
Modular monolith: Next.js/TypeScript frontend, FastAPI/Python backend, PostgreSQL, SQLAlchemy/Alembic, SSE, background worker xử lý import/projection/export. Redis chỉ thêm khi benchmark yêu cầu multi-instance distribution/cache. Docker Compose pilot; reverse proxy TLS; object storage hoặc storage volume private cho minh chứng, upload và báo cáo. Không ghép vào LabOps, chỉ dùng hạ tầng triển khai/giám sát chung. Không chia microservice nếu chưa có nhu cầu vận hành.

```mermaid
flowchart TD
  U[Manager / Lecturer / QA] --> W[Next.js Web]
  W --> API[FastAPI domain modules]
  API --> DB[(PostgreSQL)]
  X[Excel / authorized external API] --> ST[Staging & validation]
  ST --> API
  DB --> O[Transactional outbox]
  O --> WK[Worker: projections/conflicts/exports]
  WK --> DB
  DB --> SSE[SSE authorized events]
  SSE --> W
  API --> OS[Private file storage]
```

Frontend baseline ứng viên: https://github.com/Kiranism/next-shadcn-dashboard-starter ; charts https://github.com/apache/echarts ; calendar https://github.com/vkurko/calendar ; table https://github.com/TanStack/table ; tham khảo analytics https://github.com/tremorlabs/template-dashboard-oss. Chỉ chọn sau khi clone/build, xem license và dependencies tại pinned commit, kiểm tra tích hợp/resource timeline, accessibility. Không ghép nguyên các repo hoặc coi template auth đủ an toàn. Fallback calendar: CSS grid/TanStack Virtual tự xây ma trận Sáng/Chiều/Tối nếu thư viện không phù hợp. Tham khảo nghiệp vụ https://github.com/frappe/hrms , https://github.com/frappe/education , https://github.com/UniTime/unitime (không copy mã nếu license không phù hợp). Chưa kiểm thử trực tiếp các repo trong bộ đặc tả này.

## 2. Repository đề xuất
```text
dnu-fic/
  apps/web/src/{app,components,features,lib}/
  apps/api/app/{auth,faculty,semesters,imports,schedules,workload,surveys,evaluations,reports,alerts,realtime}/
  apps/api/{migrations,tests}/
  packages/{api-client,ui,config}/
  infra/{compose,proxy,monitoring,backup}/
  tests/{e2e,fixtures,performance}/
  docs/{adr,runbooks,qa,evidence}/
  .env.example
  compose.yml
  README.md
```
Mỗi module tách router/service/repository/domain schemas; không cho UI gọi DB trực tiếp. OpenAPI sinh typed API client. Domain service là nơi duy nhất tính workload và trạng thái; frontend chỉ render. Lockfile, reproducible dev setup, CI lint/typecheck/tests/build/migration. Version pin theo audit; không hardcode secret.

## 3. Data model (logical schema)
PK UUID, thời điểm UTC timestamptz; local academic date lưu date, timezone Asia/Ho_Chi_Minh; decimal numeric(12,4) cho giờ chuẩn và hệ số; integer cho tiết. FK, check, unique và index theo scope. Các bảng nghiệp vụ có created_at, updated_at, version, actor nếu cần. Các record lịch sử không hard-delete mặc định. Tenant/school scope rõ ràng nếu mở rộng.

| Table | Các cột chính (ngoài id) | Ràng buộc chính |
|---|---|---|
| departments | code, name | unique code |
| academic_units | department_id, code, name | unique dept/code |
| lecturers | employee_code nullable, full_name, search_name, degree, verified_status | unique employee_code non-null; không unique tên |
| lecturer_identifiers | lecturer_id, source_system, external_code | unique source/code |
| lecturer_affiliations | lecturer_id, department_id, unit_id, valid_from/to, verified_by | không suy khoa từ môn; hiệu lực |
| academic_years | code, start_date, end_date | valid dates |
| semesters | academic_year_id, code, start_date, end_date, status | unique year/code; dates ordered |
| academic_weeks | semester_id, week_no, start_date, end_date | unique semester/week; nonoverlap |
| academic_calendar_exceptions | semester_id, date, type, notes, approved_by | nghỉ/bù; không suy diễn |
| period_slots | calendar_id, code, session, start_time, end_time | valid time range; versioned mapping |
| employment_categories | code, label, fte_required nullable | M1 only verified |
| lecturer_semester_profiles | lecturer_id, semester_id, category_id, fte, source, verified_by, effective_from/to | versioned nonoverlap; unknown allowed |
| courses | code, name, managing_department_id | unique source/code |
| academic_classes | code, cohort, program | stable code scoped to school |
| course_sections | semester_id, course_id, external_section_key, group, status | unique semester/source/key; unresolved mapping quarantine |
| section_classes | section_id, academic_class_id | unique pair |
| rooms | building_code, room_code, type, capacity | unique building/room |
| teaching_assignments | section_id, lecturer_id nullable, import_batch_id, assigned_periods, activity_type, effective_from/to, status, revision | source lineage; unassigned allowed but not faculty workload |
| schedule_rules | assignment_id, weekday, session, periods_per_session, start_date, end_date, phase, source_week_start/end | valid bounds; missing fields flagged |
| schedule_events | assignment_id, rule_id, local_date, start_at nullable, end_at nullable, session, room_id, planned_periods, status, supersedes_id nullable | stable occurrence key; no double count replacements |
| event_confirmations | event_id, actual_periods, evidence_id, state, confirmed_by, approved_at, revision | one effective approved version |
| calendar_events | lecturer_id, start_at, end_at, type, visibility, state, source_ref | interval valid; privacy scope |
| availability_declarations | lecturer_id, start_at, end_at, state, source | explicit availability only |
| workload_policies | name, scope_type, effective dates, unit, status, version, config_json | approved version immutable |
| workload_targets | lecturer_semester_profile_id, policy_id, scope, base_hours, reduction_hours, effective_target, approval_state | nonnegative; annual targets not duplicated per term |
| workload_entries | lecturer_id, semester_id, activity_ref, activity_type, quantity, factor, standard_hours, policy_version, status, source_revision | unique effective source/activity/version; ledger adjustments/reversals |
| schedule_conflicts | type, left_ref, right_ref, confidence, severity, state, resolution | canonical pair unique per version |
| alerts | scope, entity_ref, kind, severity, fingerprint, state, assignee, due_at, version | dedup active fingerprint |
| survey_campaigns | semester_id, template_version, open_at, close_at, status, publication_threshold | immutable active version |
| survey_targets | campaign_id, section_id, lecturer_id, eligible_count | unique campaign/section/lecturer |
| survey_questions | template_version, code, group, scale, weight, required | validated version |
| survey_eligibility | target_id, opaque_token_hash, used_at | token one-use, protected separately |
| survey_responses | target_id, anonymous_response_id, submitted_at, valid_state | no student identity in analytics table |
| survey_answers | response_id, question_id, numeric_value nullable, text_value nullable | unique response/question; scale validation |
| evaluations | lecturer_id, semester_id, rubric_version, workflow_state, active_revision | unique lecturer/semester/type |
| evaluation_revisions | evaluation_id, revision_no, summary, proposed_rating, approved_by, approved_at | unique evaluation/version; immutable approved |
| evaluation_comments | evaluation_revision_id, author_id, role, visibility, text, created_at | append-only approved review |
| evaluation_evidence | revision_id, evidence_type, private_file_id, source_ref | authorized link, retention |
| improvement_plans | evaluation_id, objective, due_date, indicator, owner, state | versioned updates |
| files | storage_key, sha256, content_type, size, scope, retention | private paths; safe mime |
| import_batches | semester_id, source, file_hash, mapping_version, mode, state, uploaded_by, approved_by | unique scope/hash/mapping/mode or explicit reprocess revision |
| import_rows | batch_id, sheet, row_no, fingerprint, redacted_payload, status, error_codes | unique batch/sheet/row |
| import_lineage | import_row_id, target_type, target_id, version | traceability |
| users/roles/permissions/user_scopes | external_subject, scope, role grants | least privilege; separate action scopes |
| audit_logs | actor_id, action, entity_type/id, scope, redacted_before/after, request_id, occurred_at | append-only, protected access |
| outbox_events | event_id, aggregate_type/id, aggregate_version, scope, type, payload_minimal, occurred_at, published_at | transaction atomic; idempotent worker |
| projection_checkpoints | projection, scope, source_version, updated_at | freshness |

Indexes: lecturer search normalized accentless + trigram/appropriate index (review extension availability); schedules(semester_id via assignment, local_date, lecturer/room via indexed join/projection); calendar_events range; workload lecturer/semester/status; import hash; alerts state/scope; audit time/scope. Design migration after checking actual query plans. Avoid circular foreign keys; supersedes chain must acyclic. Exclusion constraints only for events that truly cannot overlap; potential overlaps stored for reconciliation, no silent drop.

## 4. Calculation contracts
Inputs approved workload target, factor rules, event/confirmation states, source versions. Missing policy/factor/coverage => nullable standard hours + reason_codes. Show known partial subtotal separately, never pretend complete. Forecast only count remaining scheduled occurrences not already confirmed, cancelled, or superseded. Corrections use ledger reversal/superseding effective revision. Policy scope annual/semester explicitly stored; compare only same scope/unit and effective policy. Target and cap separate. No `SUM(O)*factor` blindly if mixed LT/TH. Use decimal, deterministic rounding only per policy. Audit breakdown includes every source id and policy version.

## 5. REST API contract proposal
Prefix `/api/v1`; authentication via secure server-side session/OIDC or approved internal auth. ISO 8601 timestamps, local dates YYYY-MM-DD, UTC timestamps, decimal as string in wire contract. Error envelope `{code, message, details, request_id}`; 400 invalid input, 401 unauth, 403 forbidden, 404 scope-safe not found, 409 concurrent change, 422 invalid domain data, 429 rate limit, 503 dependency unavailable. Pagination cursor or stable page/page_size (max 100); stable sort tiebreak by id. All mutating endpoints use expected_version / If-Match, idempotency key when appropriate and audit. Responses never expose raw PII.

| Method & path | Chức năng |
|---|---|
| GET /context | user roles, authorized scopes, current semester/week |
| GET /semesters; POST /semesters | list/create authorized semester |
| GET /semesters/{id}/weeks | academic week mappings |
| GET /search?q=&semester_id=&scope_id= | global search authorized entities |
| GET /faculty?semester_id=&category=&workload_status=&q= | directory |
| GET /faculty/{id}?semester_id= | quick profile, freshness |
| GET /faculty/{id}/schedule?from=&to= | personal schedule |
| GET /faculty/{id}/workload?semester_id= | ledger/summary |
| PATCH /faculty/{id}/semester-profile | verified classification with evidence |
| GET /dashboard?semester_id=&week_id=&scope_id= | KPI, week series, tasks, freshness |
| GET /schedule/events?semester_id=&from=&to=&resource_type=&resource_id= | resource calendar |
| GET /schedule/availability?from=&to=&scope_id= | confirmed availability/busy/unknown |
| GET /assignments; POST /assignments/proposals | query/propose changes |
| POST /assignments/proposals/{id}/preflight | conflict and workload check |
| POST /assignments/proposals/{id}/approve | recheck inside transaction, publish |
| POST /schedule/events/{id}/confirmations | propose actual completion |
| POST /confirmations/{id}/approve | effective approved ledger update |
| POST /calendar/events; PATCH /calendar/events/{id} | authorized work calendar |
| GET /conflicts; POST /conflicts/{id}/resolve | issues and decision |
| GET /workload/summary?semester_id=&scope_id= | table with status, decimal values and reasons |
| GET /workload/policies; POST /workload/policies | policy draft/version |
| POST /workload/policies/{id}/approve | version activation |
| POST /imports | multipart upload, staging job |
| GET /imports/{id}; GET /imports/{id}/diff | progress, validation, preview |
| POST /imports/{id}/approve; POST /imports/{id}/rollback-proposals | publish / compensated rollback request |
| GET /surveys/campaigns; POST /surveys/campaigns | configure campaign |
| POST /surveys/targets/{id}/responses | one-use eligibility, validate |
| GET /surveys/results?semester_id=&faculty_id= | suppression enforced server-side |
| GET /evaluations?semester_id=&state= | review inbox |
| GET /evaluations/{id}; PATCH /evaluations/{id}/draft | review, authorized draft |
| POST /evaluations/{id}/transitions | submit/return/approve with reason/version |
| GET /alerts; PATCH /alerts/{id} | acknowledgement, assignee/resolution |
| POST /reports; GET /reports/{id} | export job, scoped secure download |
| GET /audit | privileged redacted audit |
| GET /events/stream | SSE, authorized scope only |

Illustrative workload response (not actual personnel record):
```json
{"lecturer_id":"demo-id","semester_id":"demo-term","assigned_periods":135,"confirmed_periods":null,"standard_hours_actual":null,"standard_hours_forecast":null,"target_hours":null,"delta_hours":null,"workload_status":"UNKNOWN","reason_codes":["POLICY_MISSING","CONFIRMATION_MISSING"],"data_version":4,"as_of":"2026-12-07T07:00:00Z"}
```
Dashboard uses same metric definitions as table; all KPI drilldowns use identical predicate and data_version. Distinguish unknown and true zero; percent denominator documented. API example values synthetic.

## 6. Realtime design
Write domain record + outbox atomically in DB transaction. Worker consumes with retry/backoff, stable idempotency key and checkpoint; computes affected lecturer/semester/week projections and conflict/alert updates. Publish scope-minimal invalidation events after projection commit (no private comment text). SSE endpoint reauth/scopes at connection and on privilege change; heartbeat ~20s, reconnect with Last-Event-ID, replay within retention or send resync_required, reconnect fetch snapshots. Client TanStack Query invalidates affected keys, not full reload; dedupe by event_id/version; ignore stale versions; show pending and last sync. Poll fallback 30–60s while SSE unavailable, mark stale explicitly. Server clock used for derived “according to schedule”; no completion inferred. Multi-worker concurrency: row locking/advisory scoped lock + uniqueness, outbox retry, DLQ/manual retry, reconciliation job. SSE proxy disable buffering, timeouts tested. Target internal update p95 ≤3s measured from DB commit to browser refresh; external sources report their own last sync, no promise of continuous upstream realtime.

## 7. Security & operational controls
OIDC if available; if local auth, vetted password hashing, reset, session expiry, rate limit, CSRF protection for cookie auth, secure HttpOnly SameSite cookie, TLS. CORS allowlist. Explicit record-level authorization for every query, write, search, aggregate, SSE, export/file download. Do not return aggregate counts revealing inaccessible groups. Survey token/identity separated from response data; retention and publication threshold approved before enabling. Encrypt backup and restricted source storage; mask raw identifiers, do not store unnecessary CCCD/insurance/contract IDs. Upload xlsx only, limit compressed/uncompressed bytes/rows/zip ratios, no external-link/macro/formula execution, validate content, quarantine. Export escape spreadsheet formula injection and sanitize PDF/HTML. File links scoped/expiring, virus scan as applicable. Audit redaction, no token/PII in logs; protect append-only audit permissions and backup. Threat tests: IDOR/BOLA, privilege escalation, CSRF, injection, malicious xlsx, export leakage, SSE cross-scope, concurrent approval, privacy threshold bypass. Dependencies reviewed and locked; SBOM/license report. Monitoring request latency/errors, job lag/outbox backlog, freshness, DB health, failed imports; no personal data as metric labels. Backup/restore staging drill, documented rollback with DB migration strategy; secrets out of Git. Production deployment only after policy and security approval.
