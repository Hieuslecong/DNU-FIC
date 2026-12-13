# Báo cáo thực thi đa vai trò — DNU-FIC V2.1.1

## Phạm vi

- Baseline Git: `master`, `3b6a9dd93f38be1a68ad182bf00584f208b299cb` (`v1.1.0-rc.3`); không tạo commit. Working tree vốn đã dirty, với các module Academic Intelligence chưa track; bảo toàn tất cả.
- Đặc tả đầu vào: `specification/MASTER_PROMPT.md`, V2.1.1 Final Hardening, 819 dòng. OMX runtime chỉ đọc `OMX_RUNTIME_VERIFICATION.md`; không chạy setup/audit, không đổi routing/sandbox/auth.
- Điều phối: Ralplan consensus tuần tự Architect → Critic phê duyệt kế hoạch; sau đó Ultragoal tạo sáu story bền vững. Bốn story Foundation, Archive/API/Excel, Scheduler/UI/fixtures, Integration được checkpoint. Story review/hardening đang tiến hành; release-readiness còn điều kiện chặn nên không báo tất cả goal hoàn tất.

## Các lane và đóng góp

| Lane / vai trò được route | Phạm vi kết quả | Kiểm chứng / giới hạn |
|---|---|---|
| `architect` (Astra role config) | Rà dependency graph, storage ADR, append-only và calendar | Architect Ralplan APPROVE; chỉ phê duyệt kế hoạch |
| `critic` (Astra role config) | Kiểm tra consistency, testability, risk | Critic Ralplan APPROVE; kế hoạch yêu cầu migration/restore test |
| `explore` | Đo exporter hiện hữu chỉ với fixture 67 lớp × 2 snapshot | `historyBook` bảy sheet = 28.796 byte; không phải workbook dữ liệu thật |
| `executor` — periods | `academic-periods.ts`, kiểm tra coverage/compatibility và tests | Target Vitest, typecheck và ESLint; xem RELEASE_READINESS |
| `executor` — calendar | Validator lịch, server selection/status, API trends integration | Lịch không có verified source không được chốt kỳ học vụ |
| `writer` — archive ADR/docs | REPORT_ARCHIVE và runbook/hướng dẫn | Tài liệu đối chiếu code; không xác nhận staging |
| `executor` — archive | Migration additive, artifact bytea, event/receipt lifecycle, service/reconcile | `bash scripts/test-report-archive-postgres.sh`, **8/8** PostgreSQL disposable + dump/restore |
| `executor` — API | Archive list/detail/artifact/generate; reader/session/scope/CSRF controls | Report HTTP unit/mocked tests; chưa có reader staging thật |
| `executor` — Excel | Bảy sheet, provenance/scope, cohort labels, readback | XLSX fixture; Excel Desktop chưa thử |
| `executor` — scheduler | Catch-up/pins, verified periods, failed report degradation | Vitest scheduler và Python venv **16/16**; timer không bật |
| `designer` — archive UI | Kho báo cáo, URL filters, preset, revision, pinned compare | UI lane; follow-up pagination fix cần re-run fixture |
| `test-engineer` — QA | Playwright fixture, 6 viewport + states, 9 screenshot | **7/7** ở isolated harness; không AppShell/auth/staging |
| `test-engineer` — DB/regression | Migration/backup tests và isolated regression | Archive **8/8**, ESSoft PG riêng **1/1**; full regression **111 passed, 9 gated/skipped, 1 failed** tại Stage 4 |
| `test-engineer` — benchmark | PostgreSQL fixture 30/90/365/1.825 ngày, workbook, limit | Chỉ synthetic DB; `docs/academic/ARCHIVE_BENCHMARK.md` |
| `executor` — cleanup | Giữ generatedAt ổn định khi retry, atomic persisted receipt, 409 conflict | TSC, scoped tests, PG fault injection; không refactor ngoài scope |
| `code-reviewer` (Astra role config) | Review độc lập code/security/performance | Initial REQUEST CHANGES (3 HIGH, 2 MED); High fixes accepted, narrow re-review COMMENT giữ pagination residual và Stage 4 failure |
| `architect` (Astra role config) | Devil’s advocate R1/R4/R5 | Re-review **CLEAR** sau sửa; không phải kiểm toán staging |
| `build`/verifier | Build Next trên allowlist sạch và anonymous smoke | `/tmp/dnu-v211-final-build.oriXBf`, 54/54; bỏ `.env` và collector root; trước cập nhật UI pagination cuối |

Role/model/effort ghi trên đây là mapping theo role launch configuration trong `AGENTS.md` và đường route native đã sử dụng, **không phải runtime telemetry độc lập xác thực từng model invocation**. Không có số token, không suy ra model chỉ từ lời tự khai. Bằng chứng report không khẳng định telemetry chưa thu thập.

## Tóm tắt review và kết quả

1. Architecture/scope: làm rõ series identity khác input fingerprint, cohort/scope version; không sửa migration legacy.
2. Temporal: cố định Asia/Ho_Chi_Minh, preset A/B, bảo vệ gap, coverage và N/A.
3. Statistical: review phát hiện partial totals; sửa tổng hợp coverage và weighted rate.
4. Snapshot/report integrity: sửa supersession identity, checksum, append-only; chuyển receipt `PERSISTED` cùng transaction artifact; thêm ambiguous-commit/rollback tests.
5. Scheduler/recovery: closed one-snapshot draft trở thành INCOMPLETE; retry pin exact; calendar rollback/conflict hiển thị; report failure đánh dấu degraded.
6. UI/Excel: thêm cohort/calendar/scope provenance, tách năm bắt đầu kỳ khỏi năm học; pagination academic-year filter từng bị comment; đã có sửa giữ trang đã tải khi lọc client-side, nhưng Playwright re-run sau sửa vẫn đang chờ.
7. Security/performance: test deny trước khi truy cập artifact, CSRF/session/reader/scope; benchmark synthetic, không báo field performance.
8. Regression: Stage 4 audit count vẫn thất bại độc lập tại `tests/stage4-workload-classification.test.ts:1090–1103` (3 so với tối thiểu 4). Điều tra cho thấy assertion đếm `WORKLOAD_POLICY_DRAFT_CREATED` / `WORKLOAD_POLICY_APPROVED` / `TEACHING_CONFIRMATION_WEEK_BULK`, còn routes phát `POLICY_DRAFT_CREATED` / `POLICY_APPROVED` / `TEACHING_CONFIRMATION_BULK`; owner phải quyết định contract và sửa đúng boundary. Không làm yếu assertion.

## Xác minh chính

- `vitest run tests/{academic-periods,academic-calendar,historical-excel,report-http,report-http-routes,report-scheduler,report-scheduler-route}.test.ts`: **42/42 PASS** trước follow-up UI cuối.
- `PYTHONPATH='app/PM MOI/DIEM/ess-sync' app/PM MOI/DIEM/ess-sync/.venv/bin/python -m unittest sync_pipeline.tests.test_schedule`: **16/16 PASS**.
- `bash scripts/test-report-archive-postgres.sh`: **8/8 PASS**, migration 004→005, rollback, concurrency, checksum, idempotent timestamps và pg_dump/restore trong PostgreSQL 16 disposable.
- `bash /tmp/dnu-full-regression.sh tests/essoft-postgres.test.ts`: **1/1 PASS** trên DB disposable với fixture tổng hợp.
- `bash scripts/test-academic-regression.sh`: **111 passed, 9 gated/skipped, 1 failed**. Stage 4 failure chưa được sửa hoặc giải thích đủ.
- `npm run build` trong allowlist sạch tại `/tmp/dnu-v211-final-build.oriXBf`: Next 15.5.29; compile, lint/type validation, static pages **54/54**; archive routes có trong manifest. Đây là trước lần thay đổi pagination UI gần nhất.
- Archive fixture Playwright: **7/7**, chín ảnh trong `artifacts/v211/`; không thay thế browser QA authenticated trên full app. Chrome DevTools MCP không khả dụng do profile bị khóa.
- Benchmark: `docs/academic/ARCHIVE_BENCHMARK.md`; chỉ fixture tổng hợp, không đo Excel Desktop, app LCP/CLS hoặc field environment.

## An toàn, quyết định và hạn chế

Không có database vận hành, dữ liệu cá nhân, endpoint ESSoft thật, approval flag, production timer hoặc deployment nào được dùng/bật. Không tự cấp quyền sử dụng dữ liệu, không đặt lịch chính thức, không xác nhận UAT. Migration chỉ được chạy trên container PostgreSQL disposable. Không commit artifact XLSX sinh ra.

**Quyết định bàn giao:** code/fixture evidence được giữ riêng với staging gates. Vì regression suite còn một test fail, học kỳ chưa có lịch verified, quyền/staging và UAT chưa xác nhận, không kết luận `PRIVATE_RELEASE_READY`. Xem `RELEASE_READINESS.md` để biết từng gate và hành động.
