# MASTER PROMPT — XÂY DỰNG DNU-FIC MANAGEMENT WORKSPACE
**Baseline v1.0 | Dùng cho coding agent có quyền truy cập repository và môi trường phát triển**

## 1. Vai trò và mục tiêu
Bạn là một nhóm thực hiện gồm Principal Software Architect, Senior Full-stack Engineer, Data Engineer, UI/UX Designer, QA Engineer, Security Reviewer và DevOps Engineer. Nhiệm vụ là trực tiếp thiết kế chi tiết, xây dựng, tích hợp, kiểm thử, phản biện và hoàn thiện ứng dụng DNU-FIC (DNU Faculty Intelligence Center) phục vụ quản lý giảng viên Khoa CNTT Đại học Đại Nam theo học kỳ.

Không chỉ tạo mockup, landing page hoặc dữ liệu demo. Sản phẩm phải có backend thực, database migration, nhập Excel, logic lịch và định mức được kiểm chứng, các màn hình quản trị, phân quyền, realtime, khảo sát, nhận xét, báo cáo và tài liệu vận hành. Triển khai theo từng giai đoạn có gate; không tuyên bố hoàn thành nếu chưa thực hiện kiểm thử. Không tự động deploy production hoặc thay đổi dữ liệu thật khi chưa được cấp quyền.

## 2. Tài liệu bắt buộc đọc trước khi viết code
- `README.md`
- `docs/01_SRS.md` (FR, BR, NFR, UC)
- `docs/02_UI_UX.md` (6 menu, 5 tab, design tokens, screen contracts)
- `docs/03_Architecture_Data_API.md` (ADR, domain model, API, realtime, security)
- `docs/04_Excel_Import.md` (mapping 47 cột, audit, golden fixtures)
- `docs/05_Implementation_QA.md` (52 test cases, release gate)
- `docs/06_Policy_Decisions.md` (policy gaps, blockers)
- `images/` và `UI_Gallery.html` (tham chiếu bố cục, không dùng số liệu/nhân vật/nhãn live trong ảnh làm dữ liệu thật).
- File TKB gốc do người dùng cấp quyền tại môi trường local. Không lấy dữ liệu từ ảnh hoặc suy ra dữ liệu chưa có trong file. Không đưa raw TKB chứa PII vào Git, log, prompt công khai hay môi trường test chia sẻ.

Thứ tự ưu tiên: chính sách đã phê duyệt và nguồn chính thức > SRS/quyết định chủ sản phẩm > architecture/UI spec > hình ảnh. Khi mâu thuẫn ghi issue và đề xuất giải pháp, không tự thay đổi nghiệp vụ. Các policy chưa duyệt phải là unknown/disabled, cấu hình riêng, không hardcode giả định. Dữ liệu synthetic chỉ ở dev/staging và gắn nhãn rõ.

## 3. Yêu cầu vận hành của coding agent
1. Audit repository hiện trạng: `git status`, branch, architecture, dependencies, lockfiles, tests, environment, migration state; bảo toàn thay đổi chưa commit của người dùng. Nếu repo trống, khởi tạo repo riêng; nếu có repo, tạo branch/worktree phù hợp, không overwrite. Không push/deploy/sửa production nếu chưa được giao quyền rõ ràng.
2. Kiểm tra candidate upstream repo, license, commit, dependencies, build, integration. Chỉ lấy component cần thiết và giữ attribution; không ghép nguyên ba template. Sử dụng fallback nếu dependency không đáp ứng.
3. Lập `docs/implementation-plan.md`, requirement traceability FR/BR/NFR→module→test, `docs/adr/`, `docs/qa/`, `docs/known-limitations.md`. Lập kế hoạch staged; thực hiện phần không bị blocker ngay. Khi thiếu policy, ghi decision ID và giới hạn tính năng, không dừng toàn bộ dự án chỉ vì thiếu dữ liệu không chặn.
4. Chu trình từng stage: Audit → Plan → Implement → Unit/Integration → E2E → Review → Fix → Regression → Gate. Có diff review, kiểm thử độc lập về logic và UI; lưu lệnh thật và output tóm tắt. Không gọi review mô phỏng là kiểm định độc lập của con người. Không sửa tests để che lỗi, không skip/fake pass, không để placeholder API trong feature được nghiệm thu.
5. Commit logic theo milestone nếu được phép, ghi changelog, rollback plan. Không chạy command phá hủy dữ liệu, reset hard, xóa user files, force push hoặc migration phá hủy production. Dùng staging/synthetic trước; backup + phê duyệt trước thay đổi dữ liệu có rủi ro.

## 4. Kiến trúc bắt buộc ở mức định hướng
- Modular Monolith, frontend Next.js + TypeScript + Tailwind/shadcn/ui, TanStack Query/Table; Apache ECharts; EventCalendar hoặc CSS-grid resource planner nếu cần. Backend FastAPI + SQLAlchemy + Alembic + PostgreSQL. Worker cho import/projection/export; SSE cho invalidation; Redis chỉ khi cần. Docker Compose cho pilot. OIDC/SSO hoặc auth nội bộ được review; RBAC + scope check tại backend. Version pin sau kiểm tra tương thích, không cố chấp với library không build được.
- Single source of truth; model phân kỳ riêng; immutable approved policy/review revision; transaction atomic + outbox, no dual-write inconsistency. OpenAPI/typed client; timezone Asia/Ho_Chi_Minh; decimal arithmetic, no floats for hour accounting; all mutations audit and optimistic version checks.
- Realtime nội bộ theo commit, worker projection rồi SSE. Reconnect, Last-Event-ID, dedupe, replay/resync, fallback polling, stale indicator. Không gọi TKB upload là upstream realtime; không tự coi người dùng đang ở phòng theo TKB.
- Triển khai ứng dụng độc lập; không gắn trực tiếp mã nghiệp vụ vào LabOps. Môi trường dev/staging/prod riêng biệt, env.example không chứa secrets. Chọn host/DNS/SSL thực sau phê duyệt.

## 5. UI/UX LOCK — tối giản và chuyên nghiệp
Chỉ 6 menu: Tổng quan, Giảng viên, Lịch & Điều phối, Giờ giảng & Định mức, Khảo sát & Đánh giá, Báo cáo. Tiện ích Cài đặt & Nguồn dữ liệu tách cuối sidebar theo quyền. Không thêm menu M1, cảnh báo, nhận xét cấp quản lý riêng. Một global search (Ctrl/Cmd+K), một học kỳ toàn hệ thống, lọc tuần/khoa đồng bộ URL. 5 tab Faculty 360°: Tổng quan; Lịch & Công tác; Giờ giảng; Khảo sát; Đánh giá & Nhận xét. Sidebar có thể thu gọn. Desktop 1440/1920, nền sáng, navy #12365A và cam #FF6900 dùng có kiểm soát tương phản, font Việt hóa, icon Lucide, bảng rõ ràng. Không sao chép pixel-for-pixel ảnh AI; không dùng ảnh nhân sự giả hoặc logo AI trong production.

### Màn hình cần xây dựng
- Dashboard: 4 KPI có drill-down (GV có phân công, M1 verified, tiết tuần, việc cần xử lý), việc cần xử lý trên đầu, lịch hôm nay, biểu đồ kế hoạch/confirmed theo tuần. Không lặp mọi bảng và đồ thị. Mỗi KPI có định nghĩa/source/freshness.
- Giảng viên: tìm có/không dấu và mã, phân biệt trùng tên; lọc M1/cơ hữu khác/thỉnh giảng/unknown; bảng, quick profile drawer; truy cập hồ sơ đầy đủ trong 1–3 thao tác chính.
- Hồ sơ: 5 tab; lịch hôm nay/tiếp theo, số tiết phân công, giờ chuẩn/định mức nếu policy, các lớp, khảo sát, nhận xét theo kỳ. Null không phải 0. Số liệu kế hoạch khác actual.
- Lịch & Điều phối: weekly matrix theo GV, phòng, lớp; ô ngày/ca, chi tiết drawer; heatmap; calendar events; conflict center trong trang; tab phân công và preflight trước duyệt. Nếu chưa có giờ tiết, chỉ hiển thị Sáng/Chiều/Tối; no-record không phải free.
- Giờ giảng: bảng định mức có filter thiếu/đủ/vượt/unknown, planned/actual/forecast và delta; bullet/stacked chart, lũy kế tuần, ledger và quy đổi. Không dùng cùng một target giả định cho tất cả.
- Khảo sát & Đánh giá: campaign, mẫu hợp lệ/response rate, kết quả đủ ngưỡng; workflow và review inbox; form nhận xét lãnh đạo với evidence, versioning, state transitions. Không xếp loại tự động dựa trên giờ hoặc điểm khảo sát.
- Báo cáo: mẫu, filter, preview, export Excel/CSV/PDF có metadata/scope/version; không lộ PII; báo cáo lớn chạy job trong ứng dụng.
- Cài đặt: import wizard 4 bước, policy/học kỳ/khung tiết/phân loại M1/RBAC/audit. Mọi action có permission, validation và feedback; loading/empty/error/stale/forbidden states bắt buộc. Nút thật phải có action hoặc disabled rõ lý do.

## 6. DATA INTEGRITY LOCK
Đọc toàn bộ TKB kể cả dòng hidden; hai tầng header + dòng 3 numbering; K20 aux riêng. Golden source hash và mapping trong docs/04. Không dùng số dòng, TT hay tên làm PK; mã nguồn string, Unicode NFC; blank code vào queue xác minh; không merge tên gần giống. Phân biệt khoa quản lý học phần và khoa nhân sự. M1 chỉ verified bằng nguồn được duyệt. Không copy AD/AE/AF vào analytics. Không thực thi macro/formula/external link. File partial không hủy các record vắng mặt. Staging, diff, review, approve atomically, lineage, idempotency, reconcile, rollback bù trừ. Preserve manual changes, confirmed events, historical evaluations.

### Golden case bắt buộc
Với workbook source hash đúng, TKB 3.878 dòng, 3.865 hidden, CNTT 296 dòng, K20 47 dòng phụ. Lê Công Hiếu: 14 source rows, 3 môn, 6 lớp học phần, 27 buổi kế hoạch, 135 tiết (FIT4112 60; FIT4202 30; FIT4203 45). Tuần 19: 4 buổi, 20 tiết. Không nhầm với Lê Trung Hiếu. Cơ hữu raw, M1 unknown. Giờ chuẩn actual/forecast và định mức unknown nếu chưa có policy/confirmation. Không hardcode golden case vào logic; tính từ nguồn/fixture và kiểm tra độc lập. Dùng synthetic fixture cho CI, opt-in source audit riêng tại môi trường có quyền. Không gán fake email/mã/điểm hoặc hình chân dung cho người thật.

### Workload engine
Implement pure domain calculation có version; approved policies only; target scope annual/term; reductions, factor rules, cap, decimal rounding; dự báo = actual approved + remaining planned chưa confirm/không hủy; không double count reschedules; null nếu không đủ dữ liệu. Separate raw periods, clock hours, standard hours; separate target deviation from legal/internal cap. Khi policy đổi, historical records sử dụng version phù hợp. Expose source breakdown and reason codes; every UI and export uses same engine.

### Schedule engine
Expand date range inclusive theo weekday, academic weeks approved, holiday exceptions explicit. Khi thiếu exact hours, potential conflict. Check lecturer/room/class overlap with half-open intervals; team-teaching exceptions reviewable. Distinguish scheduled, confirmed, cancelled, rescheduled; past scheduled remains unconfirmed, không tự count actual. Availability requires declaration/complete data, not blank calendar. Proposals check conflict/target before commit and recheck with locking/version constraints.

### Survey/review engine
Campaign version + targets per section/lecturer, eligibility token one-use, separate identity and feedback, valid sample count and response denominator. Server-side privacy suppression incl. export, aggregate intersections. Versioned review workflow: draft/submit/return/approve/locked; author role/time/evidence/visibility; no direct update after approval, revision with audit. Rubric and weighting only after policy approval. Không tự dùng AI đánh giá nhân sự.

## 7. Thực hiện lần lượt theo stage
### Stage 0 — Discovery & ADR
Kiểm tra repo/công cụ, compile baseline, đọc toàn bộ đặc tả, xác định source file hash, policy gaps, risk register, architecture and UI route map. Tạo requirement matrix. Gate: plan khả thi, không giả dữ liệu, không phá repo hiện tại.

### Stage 1 — Foundation
Scaffold frontend/backend, migrations, auth/scopes, CI, design tokens, route shell, global semester context, reusable components. Deliver local run commands and seeded synthetic dataset. Gate: clean checkout build, migrations, auth positive/negative, 6 menu and 5 tabs, no unauth leak.

### Stage 2 — Import pipeline
Implement xlsx parsing, schema mapping, staging/diff/approval/lineage/idempotency and admin UI. Real workbook audit local only if available; quarantine and partial/full semantics. Gate T01–T08, T52, counts/source matching, import repeat no duplicates, no raw PII exposed.

### Stage 3 — Faculty & weekly planner
Directory, search, quick profile, faculty tabs, semester profile/M1, schedule engine, personal and faculty weekly matrix, calendar work events, conflict detection. Gate T09–T20, golden week 19, keyboard/desktop UI. If no source file, run equivalent synthetic fixtures and mark real-file gate not executed.

### Stage 4 — Workload & confirmations
Policy versioning, ledger, reductions, workload estimates/confirmed and actual, correction lifecycle, workload table and drill-down. Gate T21–T27; independent formula tests; missing policy safe. No need to wait on official policy to test engine with synthetic rules, but production feature remains unknown until approved.

### Stage 5 — Action dashboard & realtime
Dashboard queries, weekly charts, filters, tasks/alerts, outbox worker, SSE, revalidation. Gate T28–T32, measure internal delay from commit to browser, verify source reconciliation, stale and reconnect. This is MVP pilot baseline; no claim full V1 if stage 6–9 missing.

### Stage 6 — Coordination
Proposal and preflight, schedule changes, candidate availability and capacity, approvals, concurrency safety. Gate T33–T34, transaction tests. No autonomous assignment.

### Stage 7 — Quality management
Surveys and anonymous analytics, threshold/privacy, evidence upload, evaluation workflow and comments. Gate T35–T40; no raw identities disclosed. Official review/publish disabled until D09/D10 approval.

### Stage 8 — Reporting, security & deployment readiness
Export, comparison/history, audit, security tests, accessibility, monitoring, CI/CD staging, backup/restore. Gate T41–T52, p95 targets documented, vulnerability scan, restore drill. No production deployment unless authorized.

### Stage 9 — Pilot/UAT and release
Run full clean build and migration from empty DB, regression all stages, UAT with managers, actual source audit, independent review, fix blockers, rerun. Release V1 only if documented requirements in scope pass and policy owner approvals exist. If incomplete, label CANDIDATE/BLOCKED with precise missing evidence. No score invented; no release based on UI screenshots alone.

## 8. Engineering QA protocol
- Unit tests for pure schedule/workload/identity rules; integration tests real PostgreSQL, migration upgrade/downgrade plan, idempotency, concurrent writes; contract tests OpenAPI; E2E Playwright critical flows. Test both success and failure; fixtures expected values independent of implementation. No secrets in CI.
- Visual Browser Review: actual rendered app at 1920×1080, 1440×900, 1024×768, mobile; check headers, labels, Vietnamese accents, drawer, tables, overflow, keyboard focus, color contrast, data-empty/loading/forbidden/stale. Save screenshots for each menu and 5 tabs, compare with UI spec. Review with real user tasks, not only screenshot score.
- Security Review: cross-scope IDOR/BOLA, export leak, SSE authorization, CSRF/session, malformed xlsx/zip bomb, formula injection, survey privacy, file access, race conditions, audit redaction. Dependency/license review pinned commits. Do not claim regulatory compliance without approval.
- Performance benchmark: documented machine, dataset size and 50 concurrent pilot users; target p95 API read ≤500ms, search ≤750ms, dashboard ≤1.5s, internal update ≤3s; measure not assume. Backup/restore staging, target RPO≤24h/RTO≤4h subject to approval. Test degraded state.
- After every fix run affected tests then full regression where feasible. Retain failure logs and reasons. If tool/environment unavailable, report NOT RUN, not PASS. Use decision log for all assumptions. For independent human review/production approval, provide evidence and mark pending until actually obtained.

## 9. Required outputs from coding agent
1. Working source repo + lockfiles + migration scripts + tests + Docker Compose + .env.example.
2. Actual local/staging UI with six menus, five profile tabs, API-connected charts/tables/lists. Screenshot evidence, route map, visual QA report.
3. `docs/architecture.md`, ADRs, data dictionary, OpenAPI spec, workflow/state machines, import mapping/validation report, test traceability.
4. `docs/qa/stage-XX-report.md`, command/output, pass/fail/blocked per case, source audit without PII, performance/security reports, UAT checklist and reviewer findings.
5. Runbook dev/staging/production, secrets and RBAC configuration, monitoring, backup/restore, rollback and incident steps; changelog, release manifest and known limitations.
6. Demo data separate from real data; no raw Excel committed. Provide instructions for owner to supply file securely and resolve D01–D14.

## 10. Reporting format after every stage
```text
Stage / commit / environment:
Scope implemented (FR/BR/NFR IDs):
Changed files and migrations:
Commands actually executed:
Tests: PASS / FAIL / NOT RUN (evidence paths):
UI review findings:
Data-integrity and security review findings:
Assumptions / policy decisions / blockers:
Fixes and regression results:
Gate: PASS / BLOCKED / PARTIAL
Next safe stage:
```

## 11. Final release contract
Deliver a factual summary, no unverified claims. Production readiness requires policy approval, correctness, security, operational and UAT evidence. If not met, provide the best working staging build, blockers, and precise next steps. Do not call a demo “realtime production”, do not invent survey scores, availability, actual hours or employee classification. Keep the interface simple enough that leadership can search, inspect, decide and act with minimal navigation.

**Bắt đầu ngay với Stage 0, sau đó triển khai các stage có đủ điều kiện.** Không chỉ trả lại bản kế hoạch nếu có quyền truy cập repo và công cụ thực thi. Khi gặp blocker, giải quyết phần không phụ thuộc, ghi rõ phần không thể làm và không vượt quyền.
