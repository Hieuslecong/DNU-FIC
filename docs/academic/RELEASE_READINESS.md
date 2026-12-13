# V2.2 → V2.4 — PRIVATE RELEASE CANDIDATE · DATA-VERIFIED SCOPE

**Quyết định hiện tại: STAGING_CANDIDATE_READY cho phạm vi V2.1.1 + V2.2–V2.4 tổng hợp/CTĐT/TKB (chưa PRIVATE_RELEASE_READY / chưa Production deploy).** Các chức năng phụ thuộc dữ liệu cá nhân (`Sinh viên` / `ESSOFT_READ_APPROVED`), lọc Quyết định học vụ toàn hệ thống theo Khoa CNTT (`APPROVAL_PENDING` / thiếu tham số lọc), Lịch coi thi (`DATA_UNAVAILABLE` trên nguồn), và phân tích biên ngày học kỳ/năm học (`G04 BLOCKED — scoped out`) được đóng an toàn. Không bật approval flags, không kích hoạt scheduler Production, không triển khai Production.

## Phạm vi V2.2–V2.4 & Đối soát dữ liệu Web thực tế (Pilot `HTTT 18 - 01`, `ID_lop=1248`)

- **Collector (`app/PM MOI/DIEM/ess-sync/`):** Xác minh read-only trên `nhapdiem.dainam.edu.vn` (`/TongHopDiemToanKhoa/PVDanhSachSinhVien`, `/TongHopDiemTheoKy/PVDanhSachSinhVien`, `/TongHopDiemTheoNam/PVDanhSachSinhVien`, `/KeHoachMon/_DownloadChuongTrinhDaoTao?ID_lop=1248`, `/KeHoachMon/TongHopThoiKhoaBieu`, `/LichCoiThi/_DanhSach`).
- **Đối soát pilot `HTTT 18 - 01` (`ID_lop=1248`, `ID_dt=383`):**
  - CTĐT Excel: `declared_credits=148`, `sum_regular_credits=148`, `sum_conditional_credits=22` (`#`), `course_count=71`, `unique_course_codes=70`.
  - Bảng điểm HTML: `12 Đang học` (`HienThiBaoLuuThoiHoc=False`, khớp `12/12` với `/TongHopDiemToanKhoa/Export`) + `3 Bảo lưu/Thôi học` (`HienThiBaoLuuThoiHoc=True`) = `15/15` khớp tuyệt đối QLSV (`12 Đang học, 2 Bảo lưu, 1 Thôi học`). Sửa lỗi `colspan=8` bằng căn cột theo header `H[1]`–`H[3]`.
  - Học lại/Thi lại & TKB: `19` bản ghi học lại (`17` mã khớp CTĐT, `0` ngoài CTĐT); TKB khớp `['FIT3003', 'FIT4007', 'FIT4008']` (đã loại bỏ thông tin giảng viên/PII). `LichCoiThi/_DanhSach` trả `count=0` ở cả `2024-2025` & `2025-2026` HK1–HK2 (`DATA_UNAVAILABLE`).
  - Bảo mật dữ liệu: `PILOT_PII_CHECK: PASS`, `assert_no_pii` và `assertNoSensitive` kiểm soát đầu ra không chứa `Ma_sv`, `Ho_ten`, điểm cá nhân khi chưa bật `ESSOFT_READ_APPROVED`.
- **Tích hợp V2.2–V2.4 End-to-End (`SOURCE → COLLECTOR → STORAGE → API → UI → EXCELJS`):**
  - Schema & API: mở rộng không phá vỡ tương thích ngược `extended_modules.nhapdiem.{curriculums, analytics}` trong `src/lib/essoft-summary.ts`; hỗ trợ `GET /api/v1/essoft?detail=1` sau kiểm tra quyền & `ESSOFT_READ_APPROVED=DC-05`.
  - Nghiệp vụ & UI (`src/lib/academic.ts`, `src/lib/academic-excel.ts`, `src/components/AcademicWorkspace.tsx`): `Tổng quan` thêm `Tóm tắt thống kê tự động` + phân bố GPA/tín chỉ cắt ngang (`ML_NOT_READY`); `Học vụ` tích hợp phân hệ `Lớp & chỉ báo` (`Chỉ báo cần kiểm tra`), `Học phần & CTĐT` (đối soát CTĐT ↔ Bảng điểm ↔ TKB, sửa lỗi `useEffect` self-abort khi tải `Sinh viên`), Class Detail `Sheet`, và workbook ExcelJS mở rộng (`Chỉ báo kiểm tra`, `Phân tích học phần`, `CTĐT`, `Sinh viên` khi cấp quyền).

## Bằng chứng kiểm thử sau hoàn thiện (Isolated Standalone + Disposable PG 16)

| Kiểm tra | Kết quả | Môi trường & phạm vi |
|---|---|---|
| Full AppShell E2E (`tests/e2e/visual-smoke.spec.ts`) | **4/4 PASS** (4 viewports `1920x1080`, `1440x900`, `1024x768`, `390x844`) | `/tmp/dnu-fic-e2e-prod` (`next build` 55/55 route + `node .next/standalone/server.js`, bỏ root `app/`) + PG 16 disposable; sửa lỗi treo select `HK2_STAGE3_TEST` |
| Archive Visual E2E (`tests/e2e/academic-archive-visual.spec.ts`) | **8/8 PASS** (`RUN_ARCHIVE_VISUAL_FIXTURE=1`) | Route tạm `/report-archive-qa` chỉ tạo trong `/tmp/dnu-fic-e2e-prod`, kiểm tra 6 viewport + filter/cursor + empty/error/loading |
| Academic V2.2–V2.4 E2E (`tests/e2e/academic-v2-e2e.spec.ts`) | **1/1 PASS** | Login thật (`dean.cntt`), payload 67 lớp khử PII + `curriculums`/`analytics`, real backend `/api/v1/essoft?detail=1` trả `403`, Sheet chi tiết, tải Excel `.xlsx`, 0 lỗi JS/5xx |

Ghi chú cổng Gate mới cập nhật: **G09 Full-application visual QA** chuyển từ `BLOCKED` sang **`PASS_ON_INTEGRATED_TEST`** (standalone production + PG 16 disposable; ảnh lưu tại `/tmp/dnu-fic-e2e-prod/artifacts/{e2e-stage07,v211,v24}`). Các gate **G04** (`BLOCKED — scoped out` vì thiếu lịch học kỳ chính thức), **G11** (`APPROVAL_PENDING` / staging), **G12** (`UAT_PENDING`) giữ nguyên điều kiện bên ngoài.

---

# V2.1.1 — PRIVATE RELEASE READINESS · BLOCKED (Lịch sử trước nâng cấp V2.2–V2.4)

**Quyết định hiện tại: chưa PRIVATE_RELEASE_READY.** Đây là đánh giá có kiểm soát cho implementation V2.1.1, không phải production approval. Không có staging data authorization, lịch học kỳ chính thức, kích hoạt scheduler, UAT, hay production deployment. Chỉ được xem các kết quả có phạm vi fixture/cách ly là bằng chứng cho chính môi trường đó.

## Baseline và trạng thái repository

- Đặc tả hiện hành: `specification/MASTER_PROMPT.md`, tiêu đề **DNU-FIC ACADEMIC INTELLIGENCE V2.1.1 — FINAL HARDENING · AUTOMATED REPORT ARCHIVE · TEMPORAL CORRECTNESS · PRIVATE RELEASE** (819 dòng). Báo cáo runtime được tham chiếu tại root `OMX_RUNTIME_VERIFICATION.md`; các tài liệu học vụ nằm trong `docs/academic/`.
- Baseline Git: branch `master`, HEAD `3b6a9dd93f38be1a68ad182bf00584f208b299cb`, tag `v1.1.0-rc.3`. Working tree đã có nhiều sửa đổi và file chưa track trước/đang trong lần thực thi; **không** reset, stash, ghi đè lịch sử hay tạo commit. Không kết luận mọi thay đổi cây làm việc do batch này.
- Schema/migration archive mới là additive migration `prisma/migrations/202612130001_report_archive/`; kiểm thử upgrade/restore chỉ chạy trên PostgreSQL 16 dùng container loopback, tmpfs và dữ liệu tổng hợp. Không xác minh DB staging/vận hành.
- Một snapshot thật được báo cáo trước đây; không tạo chuỗi lịch sử giả. Không đưa PII vào ảnh QA.

## Bằng chứng kiểm thử và phạm vi

| Kiểm tra | Kết quả có bằng chứng | Giới hạn |
|---|---|---|
| Vitest trọng tâm (academic periods/calendar, Excel, report HTTP, scheduler) | `vitest run tests/{academic-periods,academic-calendar,historical-excel,report-http,report-http-routes,report-scheduler,report-scheduler-route}.test.ts` — **42/42 PASS** trước các cập nhật UI phân trang cuối | Không thay cho dữ liệu thật, DB, staging hay UAT |
| Lịch Python hiện hành | `PYTHONPATH='app/PM MOI/DIEM/ess-sync' app/PM MOI/DIEM/ess-sync/.venv/bin/python -m unittest sync_pipeline.tests.test_schedule` — **16/16 PASS** trong venv có sẵn | Không cài dependency; không gọi nguồn ESSoft, không chạy timer |
| Archive lifecycle | `bash scripts/test-report-archive-postgres.sh` — **8/8 PASS** trên PostgreSQL 16 disposable; gồm nâng cấp có dữ liệu legacy 004 → 005, checksum, append-only, concurrency/retry, revision, rollback khi lỗi audit, và `pg_dump`/restore khớp counts/checksum/legacy metadata | Synthetic fixture trong DB cách ly, không phải backup DB staging/vận hành |
| ESSoft PostgreSQL | `bash /tmp/dnu-full-regression.sh tests/essoft-postgres.test.ts` — **1/1 PASS** sau sửa assertion Excel theo tên sheet và ID lớp | Runner tạm `/tmp`, synthetic; không phải chạy toàn suite DB chung |
| Full regression | `bash scripts/test-academic-regression.sh` — **114 passed, 10 skipped, 0 failed** (124 tests/22 files) trên PostgreSQL 16 disposable (`essoft_disposable`); Stage 4 (`tests/stage4-workload-classification.test.ts`) đã **PASS**. 10 tests skip có điều kiện gồm: 1 `tests/essoft-postgres.test.ts` (đã đạt **1/1 PASS** riêng) và 9 `tests/report-archive-postgres.test.ts` (đã đạt **8/8 PASS** qua `test-report-archive-postgres.sh`) | Không thay cho staging/UAT |
| TypeScript / build | `tsc --noEmit --incremental false` đạt sau sửa tích hợp; bản sao allowlist sạch tại `/tmp/dnu-v211-final-build.oriXBf`, `npm run build`: Next 15.5.29, **54/54** trang tĩnh, manifest có ba endpoint reports | Bản build không đưa `app/PM MOI`, `.env` hoặc dữ liệu collector vào; build không phải staging |
| UI fixture | `tests/e2e/academic-archive-visual.spec.ts`: **7/7 PASS**, sáu viewport và loading/empty/error; 9 ảnh trong `artifacts/v211/` | Harness route fixture tạm, không AppShell/auth/DB; có badge Next dev; không khẳng định nghiệm thu ứng dụng đã đăng nhập |
| HTTP auth smoke | Playwright Chromium: `/academic`, `/essoft` được chuyển về `/login` khi chưa đăng nhập; API context/semesters trả 401; không lỗi trang JS trong smoke | Không có tài khoản/quyền staging được phép nên không thử reader đã xác thực; Chrome DevTools MCP không kết nối do profile khóa |
| Benchmark tổng hợp | `docs/academic/ARCHIVE_BENCHMARK.md`: PostgreSQL 16, 1.825 snapshots tổng hợp × 67 lớp; query p95 4,50–5,98 ms, so sánh p95 0,32–1,09 ms, XLSX bảy sheet 36.906–44.980 byte ở các cửa sổ thử; 93 điểm được nhận, 94 bị từ chối | Không phải tải thật, benchmark concurrency, production RAM/LCP, hiệu năng staging hay Excel Desktop |

Không bật các cờ approval, không nhập dữ liệu thật, không kích hoạt timer, không thực hiện deploy. Kiểm thử `Vitest` toàn suite trên DB chung và kiểm thử theo suite độc lập không thể đánh đồng: một test ESSoft độc lập đã đạt, còn full regression ở trên còn một lỗi Stage 4.

## G01–G12 — ma trận nghiệm thu hiện tại

Trạng thái `PASS_ON_FIXTURE` chỉ áp dụng cho fixture/cách ly nêu ở cột bằng chứng. Không có gate nào được nâng thành `PASS` dựa trên dữ liệu staging thật. `BLOCKED` và `UAT_PENDING` yêu cầu hành động bên ngoài repository trước khi phát hành.

| Gate | Trạng thái | Lệnh / bằng chứng | Môi trường | Giới hạn | Việc còn lại | Reviewer / evidence |
|---|---|---|---|---|---|---|
| G01 Temporal correctness | **PASS_ON_FIXTURE** | `vitest run tests/academic-periods.test.ts tests/academic-calendar.test.ts`; biên +07, tuần/tháng/năm nhuận, missing-period, N/A | Vitest local | Không xác nhận lịch chính thức hoặc chuỗi thật | Giữ kiểm thử ở mỗi thay đổi thời gian; lấy lịch được đơn vị có thẩm quyền xác minh | Reviewer code độc lập; `tests/academic-periods.test.ts`, `tests/academic-calendar.test.ts` |
| G02 Snapshot & observation integrity | **PASS_ON_FIXTURE** | `bash /tmp/dnu-full-regression.sh tests/essoft-postgres.test.ts` (1/1), cùng kiểm thử archive 8/8 và trigger/rollback | PostgreSQL 16 disposable, synthetic | Không áp dụng DB staging; dữ liệu thực có một snapshot theo báo cáo trước | Kiểm thử dữ liệu được phép ở staging và duy trì đối soát hash | Executor DB + reviewer; `tests/essoft-postgres.test.ts`, `tests/report-archive-postgres.test.ts` |
| G03 Weekly/monthly reports | **PASS_ON_FIXTURE** | `vitest run tests/academic-periods.test.ts tests/report-scheduler.test.ts`; XLSX cell readback | Fixture | Không có nhiều kỳ dữ liệu thật đã được phê duyệt | Thu thập nhiều observation thật sau khi có quyền và xác minh coverage | Reviewer temporal/statistical; test files ở trên |
| G04 Semester/academic-year reports | **BLOCKED (scoped out)** | `tests/academic-calendar.test.ts`; không có lịch học kỳ/năm học chính thức trong dữ liệu đã thu thập; đã đóng phạm vi phân tích học kỳ/năm học chưa xác minh để không chặn các chức năng ngày/tuần/tháng/khoảng tùy chọn | Fixture không chứa lịch chính thức | Chưa cung cấp lịch/source chính thức theo từng cohort | Đơn vị có thẩm quyền cung cấp và xác nhận academic year, kỳ, scope, nguồn; sau đó test staging | Calendar code reviewer; `src/lib/academic-calendar.ts`; không có lịch verified |
| G05 Report Archive/artifact integrity | **PASS_ON_FIXTURE** | `bash scripts/test-report-archive-postgres.sh` — 8/8; checksum, filename/path constraints, revisions, audit rollback, migration và restore | PostgreSQL 16 disposable/loopback/tmpfs | Không xác minh dung lượng/backup DB thật, filesystem production hoặc disaster recovery thật | Diễn tập backup/restore staging cách ly theo quy trình được duyệt | Architect review CLEAR sau sửa; `prisma/migrations/202612130001_report_archive/`, script/test archive |
| G06 Excel cell verification | **PASS_ON_FIXTURE** | `vitest run tests/historical-excel.test.ts tests/academic-periods.test.ts`; readback các ô, bảy sheet, missing N/A, weighted rates, scope/provenance | ExcelJS fixture | Chưa kiểm tra Excel Desktop | Thử mở workbook trên Excel Desktop hoặc ghi nhận khi môi trường sẵn có | Code review COMMENT ban đầu, High scope/coverage đã sửa; `tests/historical-excel.test.ts` |
| G07 Scheduler/recovery | **PASS_ON_FIXTURE** | `vitest run tests/report-scheduler.test.ts tests/report-scheduler-route.test.ts`; Python unittest scheduler **16/16** | Unit/mock, local Python venv | Timer chưa enable; service unit vẫn cần opt-in `--reports`; không kiểm tra nguồn/credential đích | Xác minh quyền, endpoint, lịch và dry-run staging; phê duyệt rõ trước activation | Architect re-review CLEAR; `src/lib/report-scheduler.ts`, `scheduled_sync.py`, tests |
| G08 Authentication/privacy | **PASS_ON_FIXTURE** | `vitest run tests/report-http.test.ts tests/report-http-routes.test.ts`; Playwright chưa đăng nhập nhận login/401 | Mocks + isolated Next | Chưa dùng quyền reader được phép trên staging; chưa đánh giá legal/data authorization | Xác nhận quyền xử lý dữ liệu, reader ID/scope đúng và session/CSRF tại staging | Reviewer R7; route tests và `src/app/api/v1/essoft/reports/` |
| G09 Full-application visual QA | **PASS_ON_INTEGRATED_TEST** | Playwright `visual-smoke.spec.ts` (**4/4** viewports `1920x1080`..`390x844`), `academic-archive-visual.spec.ts` (**8/8** với `RUN_ARCHIVE_VISUAL_FIXTURE=1`), và `academic-v2-e2e.spec.ts` (**1/1**) trên bản dựng standalone `/tmp/dnu-fic-e2e-prod` (bỏ root `app/`) + PG 16 disposable | Standalone production + PG 16 disposable + `/report-archive-qa` tạm trong `/tmp` | Dữ liệu học vụ dùng fixture ẩn danh hoặc seed synthetic; chưa QA trực tiếp trên dữ liệu staging thật | UAT với dữ liệu và phiên đăng nhập staging được cấp quyền | Reviewer UI; `tests/e2e/visual-smoke.spec.ts`, `tests/e2e/academic-archive-visual.spec.ts`, `tests/e2e/academic-v2-e2e.spec.ts` |
| G10 Backup/restore/regression | **PASS_ON_FIXTURE** | `bash scripts/test-report-archive-postgres.sh` (8/8 PASS, restore khớp); `bash scripts/test-academic-regression.sh` (**114 passed, 10 skipped, 0 failed**) | Isolated PG 16 + Vitest suite | Không thay cho diễn tập backup/restore trên DB staging/vận hành thật | Diễn tập backup/restore trên staging cách ly theo quy trình được duyệt | Stage 4 contract đã khớp (`POLICY_*`, `TEACHING_CONFIRMATION_BULK`); regression suite sạch |
| G11 Real-data staging verification | **BLOCKED** | Không chạy staging thật, không có quyền/source authorization trong phiên | Chưa thực hiện | Không có URL/token/quyền phù hợp; không tự bật approval | Người có thẩm quyền xác nhận quyền dữ liệu, cấp kết nối và phê duyệt thử staging; giữ secrets ngoài log | Chưa có reviewer staging; bằng chứng vận hành cần bổ sung |
| G12 User Acceptance Testing | **UAT_PENDING** | Không có phiên UAT được người dùng xác nhận | Chưa thực hiện | Agent không thể xác nhận thay người dùng | Người dùng thực tế ký checklist UAT; ghi lỗi, scope, thời điểm và quyết định | Chỉ người dùng nghiệm thu mới có thể hoàn tất |

## Tám vòng phản biện — nhật ký và giới hạn tính độc lập

Đặc tả yêu cầu tám góc độ (không đồng nghĩa tám reviewer đồng thời). Bảng ghi reviewer thực tế theo vai trò và artifact. Đánh giá `CLEAR/COMMENT` chỉ là review code; không thay thế gate vận hành, staging hay UAT.

| Vòng | Reviewer / vai trò thực tế | Phát hiện có bằng chứng | Sửa / kết quả hiện tại |
|---|---|---|---|
| 1. Architecture & scope | `architect`, sau đó reviewer `architecture` độc lập (Astra Low theo role config) | Migration additive, giữ UUID/trigger cũ; cần cohort và scope version trong identity/Excel | Bổ sung cohort, scope/version và nhãn trung tính; re-review R1/R4/R5 **CLEAR**. Không phải production approval |
| 2. Temporal correctness | Review lane `period` + reviewer độc lập `code-reviewer` | TZ +07, tuần/tháng và missing window; cần bảo đảm không dùng tổng partial | `day()` dùng IANA TZ, explicit presets; khóa N/A khi coverage thiếu. Unit tests đạt fixture |
| 3. Statistical correctness | `code-reviewer` độc lập | **HIGH:** `value()`/Excel time series có thể cộng metric thiếu một phần như đủ | Sửa coverage toàn metric và denominator rate; kiểm thử N/A và weighted rates. Tái kiểm tra mục tiêu đạt |
| 4. Snapshot/report integrity | `architect`/`architecture`, PostgreSQL integration lane | **HIGH:** cohort report bị gắn nhãn toàn khoa/calendar version thiếu; audit receipt sau commit có thể ghi FAILED mâu thuẫn | Chuyển PERSISTED audit vào artifact transaction; dedupe/reconcile; pass cohort/scope/calendar provenance; 8/8 PG + restore đạt |
| 5. Scheduler/recovery | `architect` và `code-reviewer` độc lập | **HIGH/MEDIUM:** draft kỳ đóng một observation bị bỏ, SUPERSEDED được coi hiện hành, lỗi scheduler có thể bị báo thành success | Catch-up draft, pin cả calendar version, conflict rõ ràng; trạng thái degraded/nonzero cho requested report failure; Vitest 10/10, Python 16/16 |
| 6. UI/Excel quality | UI lane `designer`, QA lane `test-engineer`; reviewer `code-reviewer` | Academic-year filter dễ nhầm với năm dương; filter phân trang làm mất lựa chọn năm học ở trang đã tải sau | Tách lọc năm bắt đầu và năm học có nguồn metadata; UI fixture 7/7 và ảnh 6 viewport. Đã sửa giữ trang đã tải khi lọc client-side; cần chạy lại Playwright fixture sau sửa |
| 7. Security/performance | Reviewer `code-reviewer`, API auth tests và benchmark lane | Reader/session/scope/CSRF cần kiểm tra trước artifact; không dùng UUID như quyền; benchmark phải cách ly | Endpoint deny-by-default, checksum trước tải; benchmark tổng hợp chỉ đo fixture. Không có penetration/security staging |
| 8. Full application regression | `test-engineer`/`verifier` lanes và isolated DB suite | **BLOCK:** 111 passed, 9 skipped, 1 fail tại Stage 4 audit count; ESSoft PG riêng sau sửa 1/1 | Không xóa assertion; cần sửa nguyên nhân và rerun. Build 54/54 không đủ để gọi toàn regression sạch |

Role mapping theo cấu hình role đã cài trong `AGENTS.md`: leader/architect/critic/reviewer dùng `gpt-6.3-astra` low; executor/tester/writer dùng `gpt-6-luna` xhigh. Các task được route qua native role tương ứng nêu trong bảng. Đây là **cấu hình vai trò**, không phải telemetry của từng lời gọi; không có bằng chứng token/telemetry theo agent trong báo cáo này. Một vài role logic được thực hiện bởi executor/test lane thực tế; không tuyên bố tám auditor/model độc lập đã runtime-certified.

## Hành động còn lại trước quyết định phát hành

1. Điều tra Stage 4 audit count 3/4 bằng regression boundary; giữ assertion và kiểm tra lịch sử test riêng. Nguyên nhân hiện rõ là mismatch action name giữa assertion và route (`POLICY_*`, `TEACHING_CONFIRMATION_BULK`); owner Stage 4 cần xác nhận contract và sửa tại nơi sở hữu, không làm yếu assertion. Sau đó chạy lại clean disposable regression.
2. Re-run Playwright sau sửa bộ lọc năm học/phân trang trên cả component và ứng dụng đầy đủ có session được phép; nếu không có quyền thì giữ G09 BLOCKED.
3. Chỉ thử staging sau xác nhận quyền xử lý dữ liệu, reader, URL/credential, scope và phê duyệt rõ. Không ghi token hoặc dữ liệu cá nhân vào log/ảnh.
4. Xác nhận calendar từ đơn vị có thẩm quyền, nếu muốn phát hành semester/year. Nếu chưa có, có thể chỉ xem xét phạm vi weekly/monthly/custom; không báo đạt G04.
5. Xác minh scheduler dry-run và missed-run recovery trên staging; không bật timer/service, không tự đổi cờ approval.
6. Diễn tập backup/restore và tải XLSX gốc trên staging cách ly; kiểm tra mở workbook nếu Excel Desktop có sẵn.
7. UAT do người dùng thực tế thực hiện; chỉ sau các gate áp dụng đạt mới xem xét PRIVATE_RELEASE_READY. Không deploy production trong nhiệm vụ này.

**Kết luận:** feature implementation và kiểm thử cách ly đã mở rộng đáng kể, nhưng vẫn có lỗi hồi quy thật trong suite và các gate staging/quyền/UAT chưa thực hiện. Quyết định: **BLOCKED — chưa PRIVATE_RELEASE_READY**.

---

# V2.1 · STAGING_READY · Chờ UAT

Đã thử trên Next.js và PostgreSQL cách ly. Không triển khai production, không kích hoạt timer, không nhập bản thật vào DB vận hành. Chỉ có một mốc thực được kiểm chứng. Cần thêm quan sát hợp lệ để phân tích xu hướng thực. Các giới hạn V2.0 bên dưới là ghi chép tại thời điểm V2.0.

|Gate|Trạng thái|Bằng chứng|Giới hạn và hành động|
|---|---|---|---|
|G01 Lịch sử|PASS trong thử nghiệm|replay.log, kiểm tra backfill hash, bản không đổi, cạnh tranh, trigger, lỗi audit|Đối chiếu bản sao DB đích trước áp dụng|
|G02 Tuần|PASS với fixture|academic-periods.test.ts, verified.json|Cần số liệu nhiều tuần thực|
|G03 Tháng|PASS với fixture|Tháng 2 nhuận, đổi năm, ngắt khoảng thiếu|Theo dõi tháng đã kết thúc|
|G04 Học kỳ|PARTIAL|Thử năm học, học kỳ qua năm và khoảng chưa xác minh|Cần lịch có nguồn cho từng phạm vi|
|G05 So sánh|PASS với fixture|Chặn mẫu số 0, thiếu lớp, đổi tên, schema và công thức|Không dùng delta làm số sự kiện|
|G06 Khoa và khóa|PARTIAL|Đối chiếu tổng, tỷ lệ có trọng số và biểu đồ|Chưa có chuỗi thật|
|G07 Ma trận lớp|PASS trong thử nghiệm|Mở 67 lớp, HTTT 18 - 01 và focus ở sáu khung nhìn|Cần UAT với dữ liệu nhiều mốc|
|G08 Excel và metadata|PASS trong thử nghiệm|Bảy sheet, đọc lại workbook theo ID, giới hạn truy cập và tập lớp|Chưa kiểm tra Excel Desktop hay lưu tệp bất biến|
|G09 Lịch và phục hồi|BLOCKED vận hành|31 kiểm thử Python, kiểm tra timer, PostgreSQL và quyền|Thiếu URL và token đích hợp lệ, cần duyệt lịch và thử mạng|
|G10 Dung lượng và tốc độ|PARTIAL|replay.log và offline.log|Cần đo lịch sử dài và thu thập trực tuyến|
|G11 Giao diện và tích hợp|PASS trong thử nghiệm|VISUAL_QA_REPORT.md, 90 ảnh, đăng nhập Next, Playwright và MCP|Tiếp tục kiểm tra thủ công khả năng tiếp cận|
|G12 Hồi quy và nghiệm thu|UAT_PENDING|Build, TypeScript, lint phạm vi, 29 kiểm thử Vitest đạt, 1 replay cũ bỏ qua, 1 bài PostgreSQL riêng đạt|Chưa có người dùng nghiệm thu|

### Các vòng rà soát

1. Kiến trúc. Rà soát chéo tại SCHEDULE.md. Tái sử dụng JSONB và giữ bảng hiện hành. Kiểm tra chuyển đổi V2.0.
2. Thời gian. Rà soát độc lập chỉ ra mốc đầu có thể nằm giữa kỳ. Đổi nhãn quan sát và giữ ngày thực. Thử UTC+7, đầu tuần, năm nhuận.
3. Thống kê. Kiểm tra không cộng tồn lượng, thay đổi tương đối, chênh lệch điểm phần trăm. Sửa so sánh hai kỳ để dùng hai quan sát cuối. Đã thử lại bằng fixture.
4. Dữ liệu. Chặn mốc tương lai vượt dung sai và phạm vi sai. Kiểm tra không thay bản tốt khi thiếu nguồn. Xem SCHEDULE.md và replay.log.
5. Bảng và biểu đồ. Xem ảnh và nhận xét V2.1 trong VISUAL_QA_REPORT.md.
6. Tinh chỉnh. Xem kiểm tra tương phản, bàn phím và giao diện điện thoại trong báo cáo trực quan.
7. Bảo mật. Rà soát phát hiện chỉ kiểm tra Content-Length. Đã chặn thân thực trên 16 KiB, kiểm tra lại mã 413, sai người đọc, sai phạm vi và yêu cầu khác trang. Timer chưa cài.
8. Kiểm tra cuối. Kịch bản do người kiểm thử độc lập chuẩn bị, người triển khai chạy lại trên bản dựng cuối. Đây không phải tám người đánh giá độc lập.

### Số đo

Bằng chứng tại ~/academic-qa/v21 trên Linux Xeon Silver 4210R. PostgreSQL 16 tạm, 30 lần đọc ấm, hai quan sát cùng nội dung. P95 danh mục 10,45 ms, tải cặp 115,23 ms, GET trends so sánh 64,12 ms và GET summary 93,72 ms. Các đợt đo riêng, không cộng các p95. Đo hàm xử lý với phiên mô phỏng. Kiểm thử trình duyệt dùng đăng nhập thật trong staging cục bộ.

Excel một mốc 67 lớp mất 733 ms lần đầu, 94, 65 và 120 ms ba lần tiếp theo. CPU tiến trình Node tương ứng 1143, 307, 175, 338 ms, RSS cực đại 177.920 KiB. Không dùng các số này để suy ra CPU, RAM hay thời lượng đồng bộ thật. Xem DATA_RETENTION_POLICY.md và SCHEDULE.md.

---
# Trạng thái DEVELOPMENT_READY

Mã đã kiểm tra trong môi trường phát triển. Chưa triển khai, chưa nhập dữ liệu vào production, chưa mở cờ đọc hoặc ghi. Chưa có UAT. Điểm 94/100 phản ánh giao diện thử độc lập.

## Mốc thực hiện

1. Đối chiếu 67 lớp và tổng hợp ở DATA_QUALITY_REPORT.md. Đồng bộ lưu provisional_debt_credits theo lớp và toàn khoa trong JSONB. Migration 202612120003_essoft_summary_history bổ sung lịch sử. Không xóa dữ liệu cũ.
2. Chọn phương án C và chốt DESIGN_CONTRACT.md.
3. Bổ sung /academic vào AppShell, ba tab dùng một bảng, trình bày theo khóa hoặc lớp.
4. Dùng chung academic.ts và METRIC_REGISTRY.md cho tổng, chi tiết, xuất tệp. Các bộ lọc liên kết bằng URL. Kiểm tra bản lưu bằng quyền đọc, nhập bằng dịch vụ riêng.
5. Đo giao diện, sửa tỷ lệ nhỏ, tương phản, nhãn biểu mẫu và dịch chuyển bố cục. Xem TOOL_USAGE.md.
6. Đối chiếu kiểm thử, bản dựng và các hạn chế bên dưới. Hướng dẫn trong QUICK_START.md và ROLLBACK.md.

## Tám vòng

Có người kiểm tra giao diện độc lập với người viết giao diện. Các vòng còn lại là kiểm tra chéo mã và phép thử của nhóm triển khai, không có tám kiểm toán viên riêng.

|Vòng và vai trò|Phát hiện và mức độ|Xử lý và bằng chứng|
|---|---|---|
|1 Kiến trúc|Cao. Thư mục app cục bộ có thể che src/app và đưa dữ liệu ngoài web vào Docker|Loại thư mục thu thập khỏi ngữ cảnh Docker, tách biên dịch thử nghiệm khỏi web, dựng riêng 51 trang. Chưa dựng ảnh Docker.|
|2 Thiết kế|Thấp. Các gợi ý trình bày quảng bá tốn chỗ|Giữ thanh trạng thái và một dải KPI. Xem ảnh overview.|
|3 Phản biện|Thấp. Màu nền và mã màu bị sloplint cảnh báo|Giữ nhận diện theo hợp đồng. Đối chiếu ảnh trước và sau, chưa chuẩn hóa hết biến màu.|
|4 Bảng BI|Vừa. Tỷ lệ 1 trên 2.996 làm tròn về 0%|Đổi thành dưới 0,1%, sắp xếp theo tỷ lệ khi chọn tỷ lệ. Kiểm tra nhóm, cố định, mở lớp và tải tệp trong VISUAL_QA_REPORT.md.|
|5 Phân tích dữ liệu|Cao nếu suy diễn nợ chính thức hoặc coi lớp thiếu dữ liệu là 0|Giữ tạm tính, N/A và số đếm theo lớp. Đối chiếu số học và bộ thử Excel. Chưa đối soát cấp cá nhân.|
|6 Tinh chỉnh|Vừa. Font làm thay đổi hàng bộ lọc và tương phản gợi ý thấp|Dùng hai cột trên điện thoại, đổi màu, kiểm tra lại CLS và axe.|
|7 Bảo mật và tốc độ|Cao. Phạm vi theo vai trò có thể gồm nhiều tài khoản|Yêu cầu thêm đúng một ID do máy chủ chỉ định. Kiểm tra thiếu ID, sai ID, sai vai trò, nhập trùng, dữ liệu cũ, lỗi ghi nhật ký.|
|8 Nghiệm thu sản phẩm|Còn thiếu xác nhận thực tế|Xem điểm và giới hạn ở VISUAL_QA_REPORT.md. Chờ kiểm thử tích hợp có đăng nhập và UAT.|

## Điều kiện phát hành

|Mã|Kết quả|Phạm vi và hạn chế|
|---|---|---|
|G01|Đạt ở cấp lớp|Kiểm tra tổng và nguồn. Chưa có chi tiết để tái lập từng khóa khử trùng.|
|G02|Đạt trên DB tạm|Ba yêu cầu đồng thời chỉ tạo một phiên bản và một nhật ký. Cần thử nâng cấp với bản cũ nếu có. Bản không hợp lệ bị từ chối đọc và cần đối soát trước khi nhập.|
|G03|Đạt trong thử nghiệm|Sáu khóa, sáu KPI và biểu đồ hỗ trợ.|
|G04|Đạt trong thử nghiệm|Nhóm cột theo mẫu, hai mật độ, tổng và chi tiết lớp. Chưa có bộ chọn từng cột tùy ý.|
|G05|Một phần|Học vụ theo lớp. Không có hồ sơ cá nhân, không lọc theo ngành hoặc kỳ cho chỉ số không có phân rã. Quyết định theo kỳ ở chi tiết lớp.|
|G06|Đạt trong thử nghiệm|6 trang, tổng và bộ lọc đã kiểm tra. Chưa xem bằng Excel Desktop.|
|G07|Một phần|Checkpoint đọc lại đủ 67 lớp ngoại tuyến. Chưa diễn tập lỗi mạng trực tiếp. Không kích hoạt thu thập từ trình duyệt. Lịch sử chỉ gồm bản đã lưu, chưa có thời lượng và lần thử thất bại.|
|G08|Một phần|Kiểm tra từ chối HTTP và quyền với phiên giả lập. Chưa có phiên staging thật.|
|G09|Một phần|Đạt ngân sách đo được trong phòng thử. Chưa đo toàn AppShell, bộ nhớ, tải đồng thời và mạng thực.|
|G10|Chờ UAT|Chưa xác nhận trải nghiệm, chưa chạy hồi quy toàn hệ thống.|

## Bằng chứng kiểm thử

Thư mục ~/academic-qa trên máy Linux Xeon Silver 4210R, 40 CPU logic. Không so sánh trực tiếp hash tệp thô với hash JSON đã chuẩn hóa.

- types-restricted.log và eslint.log kiểm tra TypeScript và lint các tệp liên quan. restricted-next.log ghi bản dựng Next cách ly.
- final-suites.log có 22 kiểm thử đạt, bỏ qua một kiểm thử replay của luồng cũ cần DB riêng. collector.log và collector-extra.log có 18 và 10 kiểm thử unittest đạt. resume.log dùng checkpoint thật và thay thế truy cập mạng.
- pg-restricted.log dùng PostgreSQL 16 trên loopback. p95 của 30 lần đọc ấm qua hàm GET gồm giải mã JSON là 68,9 ms, dùng phiên mô phỏng. Lỗi ràng buộc reject_new được tạo có chủ đích để xác minh hoàn tác.
- unauthorized.log ghi GET và POST summary trả 401, POST sync trả 403 khi chưa bật cờ. Kiểm tra này dùng bản Next cục bộ không nạp bí mật. Xem báo cáo trực quan để biết phép đo phía trình duyệt và đường dẫn ảnh.
