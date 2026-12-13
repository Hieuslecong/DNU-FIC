# DNU-FIC ACADEMIC INTELLIGENCE V2.1.1

## FINAL HARDENING · AUTOMATED REPORT ARCHIVE · TEMPORAL CORRECTNESS · PRIVATE RELEASE

# 0. EXECUTION CONTRACT — OMX NATIVE HYBRID OPERATIONAL READY

**Specification:** DNU-FIC Academic Intelligence V2.1.1 Final Hardening — Hybrid Multi-Agent, operational baseline 13/12/2026.

Đây là specification triển khai duy nhất cho phạm vi Academic Intelligence V2.1.1. Tài liệu Baseline v1.0 cũ trong `specification/MASTER_PROMPT.md` chỉ được giữ làm lịch sử sau khi sao lưu; không dùng làm yêu cầu hiện hành. Các quy tắc điều phối dưới đây bổ sung yêu cầu nghiệp vụ ở mục 1–16, không mở rộng phạm vi sản phẩm. Nếu có xung đột, ưu tiên an toàn, quyền truy cập, tính đúng đắn dữ liệu, feature freeze và quy tắc vận hành cụ thể trong mục 0.

## 0.1. OMX baseline đã nghiệm thu theo báo cáo ngày 13/12/2026

- Host `aiot-ws1`, Debian 13; workspace `/home/aiot-ws1/DNU-FIC`.
- OMX 0.22.66; Codex CLI 0.177.3; Node.js 22.23.5 qua NVM; npm 12.2.2; tmux 3.5a (kiểm tra lại chỉ khi có vấn đề).
- `OMX_RUNTIME_VERIFICATION.md` là nguồn bằng chứng runtime đã được cập nhật.
- `NATIVE_HYBRID_OPERATIONAL_READY`: đạt theo báo cáo. `OMX_FULLY_QUALIFIED`: chưa đạt.
- Astra Low và Luna XHigh direct execution: PASS; leader runtime routing: PASS.
- Native configurations: 18/18; Native Multi-Agent E2E: 5/5 test PASS.
- Project skills: 30/30 discovered; discovery không đồng nghĩa functional verification của từng skill.
- MCP trực tiếp: 2 server; bao gồm plugin: 4 enabled theo inventory mới nhất. Hai server ưu tiên shadcn và Chrome DevTools đã handshake 2/2. Không gọi 17 bảng cấu hình tool là 17 server; không suy diễn tất cả MCP đã qua functional test.
- Team Runtime: NOT_APPLICABLE trong workflow native hiện tại. Setup idempotency: NOT_TESTED. Benchmark fixture: 126,449 giây, không dùng để suy ra chi phí tác vụ sản phẩm.
- Backup OMX: `/home/aiot-ws1/.backup/omx-hybrid-20261213-062213`.

**OMX FEATURE FREEZE:** không cài lại, không chạy setup, không nâng cấp, không thay model routing, sandbox, authentication, hooks, MCP hoặc custom agent. Không mở lại toàn bộ 15 gate OMX. Chỉ đọc báo cáo runtime và kiểm tra nhẹ khả năng sử dụng khi cần. Nếu một agent hoặc tool thực tế bị chặn, ghi bằng chứng và phạm vi; không âm thầm fallback model, không lặp lại lệnh lỗi khi điều kiện không đổi; tiếp tục công việc độc lập được phép.

## 0.2. Model routing bắt buộc

| Vai trò logic | Model | Reasoning | Phạm vi |
|---|---|---|---|
| Leader, Planner, Architect | `gpt-6.3-astra` | `low` | Kế hoạch, kiến trúc, dependency graph, phân rã |
| Analyst, Critic, Security Reviewer, Verifier | `gpt-6.3-astra` | `low` | Kiểm định thời gian, thống kê, dữ liệu, bảo mật, release gate |
| Backend, Frontend, Report, Scheduler Executor | `gpt-6-luna` | `xhigh` | Triển khai code, API, SQL, UI, Excel, scheduler |
| Test Engineer, Explore, Researcher, Writer | `gpt-6-luna` | `xhigh` | Khảo sát, test, benchmark, screenshot, tài liệu |

Tên trên là vai trò logic, không yêu cầu tạo thêm agent; map vào native role thực tế. Không thay đổi file cấu hình OMX để tạo role mới. Không đổi reasoning hay fallback nếu chưa được người dùng cho phép. Không ép model/effort chung ở CLI làm ghi đè worker. Bằng chứng model phải là metadata runtime, launch configuration hoặc log phù hợp; không dựa vào agent tự nhận model. Tách người thực hiện và người review khi native runtime cho phép; nếu không, ghi self-review và giới hạn.

ASTRA LOW THINKS → LUNA XHIGH EXECUTES → ASTRA LOW REVIEWS → LUNA FIXES → ASTRA VERIFIES.

## 0.3. Lean orchestration & file ownership

- Native subagents là mặc định. Không sử dụng Team/tmux riêng nếu không có nhu cầu đã được xác nhận.
- Tối đa 3 worker đồng thời, không tính leader; giảm số worker khi dependency hoặc file ownership xung đột. Không spawn agent cho một lệnh shell đơn giản.
- Mỗi task có ID, objective, input, dependency, allowed files, constraints, output, acceptance criterion, verification command. Worker chỉ nhận context cần thiết. Không giao cùng file/schema cho nhiều writer đồng thời; migration và DB write phải tuần tự.
- Dùng `$ralplan` và `$ultragoal` nếu khả dụng trong phiên bản đã cài để lập kế hoạch ngắn và duy trì checkpoint; không bắt buộc chạy lại deep-interview nếu yêu cầu đã rõ. Không dừng ở plan.
- Reviewer đọc diff, assertion, evidence trực tiếp; không dựa riêng vào báo cáo của executor. Chỉ review lại phần bị ảnh hưởng sau fix, tối đa ba vòng tự sửa cho cùng lỗi; nếu vẫn lỗi thì ghi blocker, chuyển task độc lập. Tám vòng chuyên môn không đồng nghĩa tám agent đồng thời.
- Không giả lập evidence, không gọi việc đọc tên model là runtime verification. Báo cáo model/agent theo bằng chứng thực tế.

## 0.4. Product baseline & implementation batches

V2.1 STAGING_READY là trạng thái được báo cáo, không phải production release. Kiểm tra đúng Git branch/commit/tag, working tree, báo cáo V2.1, migrations, schema, lockfile và test liên quan. Không reset cây làm việc; không audit lại toàn bộ DNU-FIC. Không di chuyển `app/PM MOI` hoặc đưa dữ liệu collector/`.env` vào Next/Docker build context. Không ghi đè file người dùng ngoài phạm vi.

Baseline số liệu để đối chiếu (không hard-code): K15=259, K16=369, K17=793, K18=740, K19=598, K20=237; 2.996 hồ sơ, 67 lớp; đang học 1.994, bảo lưu 128, thôi học 534, bỏ học 0, tốt nghiệp 339, khác 1; học lại 1.847 và thi lại 530 là số bản ghi; tín chỉ nợ 6.261 và vượt ngưỡng 291 là tạm tính. Chỉ một snapshot thật đã kiểm chứng; không tạo lịch sử giả. Chưa có lịch học kỳ chính thức, URL/token sync hợp lệ, UAT hoặc quyền triển khai Production theo báo cáo V2.1. Kiểm tra thay đổi thực tế trước khi cập nhật trạng thái.

Tổ chức dependency graph và checkpoint theo sáu batch:

1. Foundation: audit có trọng tâm, temporal/statistical correctness, calendar validation, lựa chọn storage. Astra review trước migration.
2. Data/backend: Luna triển khai archive lifecycle, artifact storage, report generation, Excel, API authorization; một writer cho schema.
3. Independent work: scheduler/recovery, Report Archive UI, test fixture có thể song song nếu contract ổn định và không tranh chấp file.
4. Integration: Next full build, PostgreSQL integration, Excel cell-level tests, E2E, security.
5. Review/hardening: tám góc độ, sửa theo findings, visual polish, benchmark, backup/restore, regression.
6. Release readiness: G01–G12, staging thật được phép, UAT checklist, runbook, rollback, quyết định phát hành. Không tự release.

# 1. NHIỆM VỤ

Tiếp tục trực tiếp từ DNU-FIC Academic Intelligence V2.1 STAGING_READY.

Hoàn thiện khả năng vận hành thực tế, lưu báo cáo định kỳ, kiểm chứng biến động theo thời gian và chuẩn bị nghiệm thu phát hành riêng cho một người dùng.

FEATURE FREEZE.

Không thiết kế lại toàn bộ dashboard.

Không xây dựng thêm module quản trị phức tạp.

Không cài thêm công cụ hoặc hạ tầng nếu chưa chứng minh cần thiết.

# 2. BASELINE

Host: aiot-ws1.

Workspace dự kiến:

`/home/aiot-ws1/DNU-FIC`

Các thành phần phải bảo toàn:

- AcademicWorkspace.
- Bốn tab Tổng quan, Khóa & Lớp, Học vụ, Biến động.
- DESIGN_CONTRACT.md.
- academic.ts.
- academic-periods.ts.
- METRIC_REGISTRY.md.
- PostgreSQL JSONB.
- essoft_academic_summaries.
- essoft_summary_history.
- Migration 202612120003_essoft_summary_history.
- Migration 202612120004_essoft_observations.
- Snapshot history.
- Observation metadata.
- Immutable history triggers.
- Snapshot hash và content hash.
- API summary, sync và trends.
- Single-user access restriction.
- Existing approval flags.
- Excel export.
- Existing ESSoft Sync Engine.

Kết quả được báo cáo:

- 67 lớp.
- 6 khóa.
- 2.996 hồ sơ.
- 31/31 Python tests.
- 29 Vitest PASS, 1 skipped.
- API comparison p95: 64,12 ms.
- 90 screenshot QA.
- 6/6 viewports.
- Một snapshot thực tế.
- Snapshot đầy đủ khoảng 19,6 KB.
- Observation không thay đổi khoảng 380 byte.

Xác minh baseline từ repository và checkpoint thực tế.

Không coi kết quả thử nghiệm trước đây là bằng chứng tự động cho mã mới.

# 3. TASK A — TEMPORAL CORRECTNESS AUDIT

Kiểm toán toàn bộ academic-periods.ts và Snapshot Comparison Engine.

## 3.1. Period Selection

Kiểm tra chính xác:

- Tuần bắt đầu thứ Hai, kết thúc Chủ nhật.
- Múi giờ Asia/Ho_Chi_Minh.
- Tháng dương lịch.
- Năm nhuận.
- Tuần chuyển năm.
- Tháng chuyển năm.
- Học kỳ kéo dài qua hai năm.
- Kỳ chưa kết thúc.
- Khoảng tùy chọn.
- Snapshot A/B.

Sử dụng khoảng thời gian nửa mở phù hợp để tránh lỗi biên thời gian.

Không bỏ sót bản quan sát ở cuối ngày.

## 3.2. Comparison Presets

Hoàn thiện các lựa chọn nhanh:

- So với lần đồng bộ trước.
- Tuần này so với tuần trước.
- Tuần vừa kết thúc so với tuần liền trước.
- Tháng này so với tháng trước.
- Tháng vừa kết thúc so với tháng liền trước.
- Đầu tháng đến hiện tại.
- Đầu học kỳ đến hiện tại.
- Học kỳ trước.
- Hai snapshot tùy chọn.

Mỗi chế độ so sánh phải xác định rõ hai mốc.

Không để lựa chọn tháng trước chỉ hiển thị một điểm mà người dùng không biết cách tạo đối chiếu.

Đối với kỳ đang diễn ra, ghi rõ dữ liệu chưa chốt. Nếu so sánh cùng tiến độ kỳ trước, phải chọn mốc thời gian tương ứng và ghi rõ cách chọn.

## 3.3. Missing Period Protection

Nếu tuần hoặc tháng đối chiếu không có snapshot:

- Hiển thị MISSING hoặc N/A.
- Không âm thầm chọn kỳ cũ hơn.
- Không tính delta giả.
- Không âm thầm thay kỳ liền trước bằng kỳ có dữ liệu gần nhất.
- Không nối biểu đồ qua khoảng thiếu.

Nếu người dùng chủ động chọn lần quan sát gần nhất, ghi rõ ngày của lần đó.

Kiểm thử trường hợp có dữ liệu tuần 1 và tuần 3 nhưng thiếu tuần 2.

## 3.4. Stock versus Flow

Phân biệt:

- Giá trị tồn lượng tại thời điểm quan sát.
- Biến động ròng giữa hai snapshot.
- Sự kiện thực tế phát sinh trong kỳ.

Không cộng số lượng sinh viên của các snapshot hàng ngày thành tổng tháng.

Không diễn giải thay đổi ròng về trạng thái thành số sinh viên thực sự chuyển trạng thái.

Không suy ra danh tính sinh viên từ dữ liệu tổng hợp.

Công thức: delta tuyệt đối = B−A; delta tương đối = (B−A)/A × 100% chỉ khi A khác 0 và hai giá trị hợp lệ; chênh lệch điểm phần trăm = tỷ lệ B − tỷ lệ A. Mẫu số 0, NULL, thiếu hoặc không tương thích phải hiển thị N/A cho phép tính tương ứng. Không lấy trung bình cộng tỷ lệ lớp thay cho tỷ lệ toàn khoa. Giữ nhãn tạm tính cho debt/warning. Chỉ tính delta/ranking khi scope, class identity, metric version, schema/mapping và source coverage tương thích. Không coi số bản ghi học lại/thi lại là số sinh viên duy nhất.

# 4. TASK B — ACADEMIC CALENDAR

Hoàn thiện cấu hình ESSOFT_ACADEMIC_CALENDAR.

Kiểm tra:

- Academic year.
- Semester code.
- Start date.
- End date.
- Cohort scope.
- Verification status.
- Source reference.

Không tự tạo ngày học kỳ chính thức.

Chỉ sử dụng lịch đã được người dùng hoặc đơn vị có thẩm quyền cung cấp. Version hóa hoặc lưu tham chiếu cấu hình lịch đã dùng để báo cáo cũ không đổi khi lịch được sửa. Khi chưa có lịch verified, chặn FINALIZED cho học kỳ/năm học chính thức nhưng không chặn báo cáo tuần/tháng hợp lệ.

Hỗ trợ trường hợp các khóa có thời gian đào tạo khác nhau.

Nếu chưa có lịch chính thức, giữ chế độ phân tích khoảng ngày tùy chọn và nhãn chưa xác minh.

Hiển thị rõ:

- Đầu kỳ theo lịch.
- Snapshot đầu kỳ thực tế.
- Cuối kỳ theo lịch.
- Snapshot cuối kỳ thực tế.
- Số ngày lệch biên kỳ.

Kiểm thử các lịch chồng lấn, sai định dạng, ngày kết thúc trước ngày bắt đầu và cấu hình không có source hợp lệ.

# 5. TASK C — AUTOMATED REPORT ARCHIVE

Đây là tính năng bổ sung trọng tâm.

Hiện tại hệ thống đã lưu snapshot và metadata báo cáo theo UUID, nhưng chưa tự lưu tệp báo cáo định kỳ.

Hoàn thiện Report Archive bằng cách tái sử dụng metadata hiện có.

Không tạo hệ thống lưu trữ trùng chức năng.

## 5.1. Report Types

Hỗ trợ:

- WEEKLY.
- MONTHLY.
- SEMESTER.
- ACADEMIC_YEAR.
- CUSTOM.

Mỗi báo cáo gồm:

- Report ID.
- Report type.
- Period start.
- Period end.
- Scope.
- Snapshot IDs.
- Snapshot content hashes.
- Metric calculation version.
- Template version.
- Generated time.
- Report status.
- File checksum.
- Revision number.
- Superseded report reference nếu có.
- Data quality notes.

## 5.2. Report Lifecycle

Trạng thái đề xuất:

- DRAFT.
- FINALIZED.
- INCOMPLETE.
- SUPERSEDED.

Báo cáo kỳ chưa kết thúc là DRAFT.

Báo cáo kỳ đã kết thúc nhưng thiếu dữ liệu phải là INCOMPLETE hoặc chưa chốt.

Không gắn FINALIZED nếu chưa đáp ứng điều kiện chất lượng.

Báo cáo đã chốt không được ghi đè.

Nếu có dữ liệu đến muộn hoặc hiệu chỉnh nghiệp vụ, tạo revision mới có tham chiếu bản trước.

Bảo toàn trigger append-only. Không UPDATE metadata đã chốt để chuyển SUPERSEDED; sử dụng revision hoặc lifecycle events append-only và xác định trạng thái hiện hành khi đọc. Astra kiểm định state transition trước migration. Report identity phải gắn scope version, period, snapshot/observation IDs, content hashes, metric/template/calendar version (khi áp dụng).

## 5.3. Physical Report Storage

Lưu tệp XLSX thực sự đối với báo cáo định kỳ đã chốt.

Ưu tiên tái sử dụng artifact storage hiện có. Astra so sánh private filesystem + PostgreSQL metadata với lưu artifact trực tiếp trong PostgreSQL (ví dụ bytea nếu phù hợp); chọn một phương án theo kích thước XLSX đo được, atomicity, backup consistency, recovery, access control và chi phí vận hành. Không thêm MinIO/S3 hoặc dịch vụ mới nếu không cần. Không mặc định filesystem tốt hơn khi DB có thể bảo đảm giao dịch đơn giản hơn.

Không thêm object storage service mới chỉ cho một người dùng.

Yêu cầu:

- Atomic file creation.
- SHA-256 checksum.
- Access control.
- Backup.
- File existence validation.
- Safe filename handling.
- Không lưu vào public directory.
- Không cho phép path traversal.
- Không commit báo cáo thật lên Git.

Phân biệt rõ:

- Report metadata.
- Report artifact.
- Export attempt.
- Successfully persisted artifact.

Không coi HTTP response thành công là bằng chứng người dùng đã lưu tệp.

Bảo đảm không có metadata báo cáo FINALIZED nếu artifact chưa được lưu thành công và kiểm tra checksum.

Có cơ chế kiểm tra, phục hồi các artifact bị thiếu hoặc ghi dở.

Nếu dùng filesystem: tạo file tạm trong cùng filesystem, validate và hash, hoàn tất atomic rename không ghi đè artifact đã chốt, rồi ghi metadata FINALIZED. Xử lý crash, race, orphan artifact khi commit DB thất bại, artifact thiếu/corrupt và reconcile khi khởi động/lần kiểm tra tiếp theo. Không tuyên bố filesystem và PostgreSQL có chung atomic transaction. Nếu dùng DB: kiểm tra transaction, giới hạn kích thước, bộ nhớ, backup/restore và không tải toàn bộ artifact không cần thiết.

Tất cả endpoint xem/tải báo cáo phải kiểm tra session, role, reader ID, scope và approval phía server; UUID không phải quyền truy cập. Kiểm tra CSRF cho thao tác ghi theo cơ chế ứng dụng, validation, path traversal và redaction. Không lưu tệp vào public hoặc Git.

## 5.4. Report Reproducibility

Gắn báo cáo với snapshot IDs và phiên bản công thức cụ thể.

Không dùng snapshot hiện hành để tái tạo báo cáo lịch sử.

Không thay đổi nội dung báo cáo cũ khi công thức KPI thay đổi.

Nếu phiên bản tính toán cũ không còn được hỗ trợ, vẫn phải cho phép tải artifact gốc đã chốt.

Không cam kết trùng byte ZIP khi tái sinh Excel nếu chưa kiểm chứng.

# 6. TASK D — PROFESSIONAL REPORT ARCHIVE UI

Bổ sung khu vực Kho báo cáo trong tab Biến động.

Không tạo thêm sidebar hoặc module lớn.

Tái sử dụng Design Contract V2.1.

Hiển thị bốn nhóm:

- Tuần.
- Tháng.
- Học kỳ.
- Năm học.

Bảng báo cáo có các cột:

- Tên báo cáo.
- Kỳ báo cáo.
- Ngày dữ liệu thực tế.
- Số lớp.
- Tổng hồ sơ.
- Trạng thái dữ liệu.
- Ngày tạo.
- Phiên bản.
- Thao tác.

Các thao tác:

- Xem báo cáo.
- Xem biến động.
- Tải Excel.
- Xem nguồn dữ liệu.
- Xem phiên bản hiệu chỉnh.

Hỗ trợ:

- Search.
- Filter theo năm học.
- Filter theo loại báo cáo.
- Sorting.
- Sticky headers.
- Compact density.
- Professional empty state.

Khi click một báo cáo, mở đúng bộ snapshot đã chốt thay vì tính lại từ dữ liệu hiện hành.

Không tạo báo cáo mẫu trong giao diện chính thức.

# 7. TASK E — PROFESSIONAL EXCEL REPORT

Tái sử dụng ExcelJS hiện có.

Mỗi workbook lịch sử gồm bảy sheet:

1. Tổng quan điều hành.
2. Cơ cấu sinh viên.
3. Phân tích theo khóa.
4. Phân tích theo lớp.
5. Học vụ.
6. Chuỗi thời gian.
7. Chất lượng dữ liệu và phương pháp.

Yêu cầu:

- Header thương hiệu DNU-FIC.
- Grouped column headers.
- Freeze panes.
- AutoFilter.
- Column widths.
- Vietnamese number formats.
- Previous/current/delta.
- Percentage-point delta khi phù hợp.
- Grand totals.
- Subtotals.
- Conditional formatting.
- Snapshot provenance.
- Metric version.
- Report revision.
- Data quality notes.

Sử dụng công thức Excel phù hợp nếu có giá trị nghiệp vụ, không phụ thuộc công thức không được hỗ trợ.

Bổ sung test đọc lại từng ô quan trọng, không chỉ kiểm tra ZIP toàn vẹn hoặc số lượng sheet.

Kiểm tra:

- Số liệu tổng quan.
- Tổng theo khóa.
- Tổng theo lớp.
- Delta.
- Tỷ lệ.
- Giá trị N/A.
- Định dạng số.
- Bộ lọc.
- Snapshot IDs.

Kiểm tra bằng Excel Desktop nếu môi trường có sẵn. Nếu không, ghi rõ giới hạn.

# 8. TASK F — SCHEDULER & OPERATIONAL READINESS

Tái sử dụng cấu hình đồng bộ 06:00 hiện có.

Không thêm scheduler thứ hai.

Không tạo background browser service chạy liên tục.

## 8.1. Daily Observation

Đề xuất đồng bộ hàng ngày lúc 06:00 Asia/Ho_Chi_Minh, sau khi quyền truy cập và tải nguồn đã được xác minh.

Workflow:

1. Preflight.
2. Single-instance lock.
3. Kiểm tra credential server-side.
4. Kiểm tra checkpoint.
5. Thu thập ESSoft.
6. Schema validation.
7. Coverage validation.
8. Dry-run.
9. Commit nếu được phê duyệt.
10. Lưu observation.
11. Ghi audit.
12. Report generation nếu đến hạn.
13. Cleanup.

Khi nội dung không thay đổi:

- Tái sử dụng snapshot payload.
- Lưu observation mới.
- Không tạo biến động giả.

## 8.2. Scheduled Report Generation

Trong cùng workflow scheduler, đánh giá các kỳ đến hạn từ lịch sử đã lưu, kể cả khi lần thu thập hiện tại thất bại (miễn lịch sử kỳ đó đủ điều kiện). Không đánh dấu thu thập thành công nếu nguồn lỗi.

- Thứ Hai: kiểm tra và tạo báo cáo tuần vừa kết thúc.
- Ngày đầu tháng: kiểm tra và tạo báo cáo tháng vừa kết thúc.
- Sau ngày kết thúc học kỳ: kiểm tra và tạo báo cáo học kỳ.
- Sau ngày kết thúc năm học: kiểm tra và tạo báo cáo năm học.

Scheduler chỉ chốt báo cáo khi có dữ liệu phù hợp với kỳ.

Không sử dụng snapshot sau thời điểm kết thúc kỳ để thay thế dữ liệu của kỳ trước nếu chưa có căn cứ nghiệp vụ.

Nếu server tắt tại thời điểm dự kiến:

- Phát hiện báo cáo chưa tạo ở lần chạy tiếp theo.
- Tạo bù từ dữ liệu lịch sử hợp lệ.
- Không tạo dữ liệu lịch sử giả.

Bảo đảm idempotency theo report type, scope, period và revision.

Không tạo hai báo cáo cùng phiên bản do chạy đồng thời.

## 8.3. Approval Protection

Giữ nguyên:

- ESSOFT_ACADEMIC_READER_ID.
- ESSOFT_SUMMARY_WEB_APPROVED.
- ESSOFT_SUMMARY_INGEST_APPROVED.
- DNU_FIC_SYNC_TOKEN.

Không tự bật các approval flags.

Không tự tạo tài khoản người đọc giả.

Không in token hoặc credential ra log.

Không kích hoạt production scheduler trước khi người dùng phê duyệt.

# 9. TASK G — LONG-TERM DATA INTEGRITY

Kiểm tra các trigger append-only hiện tại.

Bảo toàn lịch sử snapshot, observation, failed runs và metadata báo cáo.

Kiểm tra:

- Migration trên database cũ.
- Backfill metadata.
- Transaction rollback.
- Database backup.
- Restore vào môi trường cách ly.
- Khả năng truy xuất lại báo cáo.
- Snapshot hash stability.
- Duplicate content.
- Canonical serialization.
- Array ordering.
- Metric version compatibility.

Phân biệt hai mục đích:

- Chống sửa dữ liệu lịch sử trong vận hành thông thường.
- Cho phép phục hồi, hiệu chỉnh và migration theo quy trình được phê duyệt.

Không tự vô hiệu hóa trigger.

Không reset database.

## 9.1. Class Scope Evolution

Hợp đồng hiện tại yêu cầu 67 lớp K15–K20.

Giữ nguyên phạm vi đã phê duyệt.

Thiết kế cách version hóa scope để sau này có thể hỗ trợ khóa mới hoặc lớp mới.

Không tự thêm K21.

Không tự coi lớp bị thiếu là lớp giải thể.

Không trộn các scope khác nhau vào phép so sánh mà không có cảnh báo hoặc tập đối chiếu tương thích.

# 10. TASK H — UI/UX FINAL POLISH

Sử dụng bộ công cụ đã cài:

- UI/UX Orchestrator 1.0.0.
- UI/UX Pro Max 2.15.0.
- Hallmark 2.0.0.
- Impeccable 4.13.11.
- shadcn/ui Skill c666d3c.
- shadcn MCP 4.24.1.
- Playwright.
- Chrome DevTools MCP.

Phân công:

Orchestrator điều phối.

UI/UX Pro Max đánh giá historical report layout.

Hallmark phản biện visual hierarchy và tính chuyên nghiệp.

shadcn/ui Skill cùng MCP tái sử dụng component.

Impeccable chỉnh sửa spacing, typography, chart density và usability.

Playwright cùng Chrome DevTools kiểm thử giao diện thực tế.

Không thay đổi toàn bộ Design Contract. Giữ bốn tab; tổ chức khu vực Xu hướng và Kho báo cáo trong tab Biến động bằng điều hướng gọn. Ưu tiên bảng biến động toàn khoa/khóa/lớp; tái sử dụng Unified Academic Matrix, grouped headers, frozen identity columns, sticky headers, filter, sort, expand, subtotal, grand total và in-cell visualization. Giữ bộ lọc qua URL, drill-down về đúng observation. Chỉ dùng trend/heatmap/sparkline khi có dữ liệu thật phù hợp; không nối qua kỳ thiếu, không tạo fake trend, không dùng màu tăng/giảm thay cho đánh giá nghiệp vụ. Kiểm thử loading, empty, missing, incomplete, error, revision, keyboard focus và font tiếng Việt.

Không dùng thêm tool chỉ để tăng số lượng tool calls.

Tập trung:

- Bảng biến động theo khóa.
- Bảng biến động theo lớp.
- Kho báo cáo.
- Tooltip định nghĩa delta.
- Missing-data states.
- Period comparison toolbar.
- Báo cáo chưa chốt.
- Report revision history.

Không để biểu đồ chiếm quá nhiều chiều cao khiến bảng lớp khó tiếp cận.

# 11. TASK I — INDEPENDENT REVIEW PROTOCOL

Thực hiện tám vòng phản biện tách biệt:

ROUND 1 — Architecture & Scope.

ROUND 2 — Temporal Correctness.

ROUND 3 — Statistical Correctness.

ROUND 4 — Snapshot & Report Integrity.

ROUND 5 — Scheduler & Recovery.

ROUND 6 — UI/UX & Excel Quality.

ROUND 7 — Security & Performance.

ROUND 8 — Full Application Regression.

Nếu có subagent hoặc reviewer khác, tách vai trò implementation và review.

Không gọi tự review của cùng một agent là independent audit.

Mỗi vòng:

REVIEW → FINDINGS → SEVERITY → FIX → RETEST → EVIDENCE.

Không báo điểm thẩm mỹ hoặc PASS nếu chưa thực thi.

Astra Low review theo tám góc độ; Luna XHigh thực thi fix/test. Reviewer trực tiếp kiểm tra diff và test evidence. Tách agent/context khi có thể, không gọi self-review là independent. Không bắt buộc chạy tám reviewer đồng thời. Khi cùng lỗi chưa xử lý sau ba vòng, ghi blocker và tiếp tục task độc lập.

# 12. MANDATORY REGRESSION TESTS

Kiểm thử tối thiểu:

- Một snapshot.
- Hai snapshot.
- Nhiều snapshot.
- Hai kỳ không liên tiếp.
- Kỳ trước bị thiếu.
- Kỳ trước bằng 0.
- Snapshot giống nội dung.
- Snapshot khác metric version.
- Snapshot khác scope.
- Snapshot partial.
- New class.
- Missing class.
- Tuần chuyển năm.
- Tháng chuyển năm.
- Năm nhuận.
- Học kỳ qua năm.
- Báo cáo kỳ chưa kết thúc.
- Report generation chạy hai lần.
- Report generation chạy đồng thời.
- File Excel ghi lỗi.
- Crash giữa lưu artifact và commit metadata; reconcile orphan artifact.
- Trùng observation do payload giống nhưng thời điểm khác.
- Báo cáo đến hạn khi collector lần hiện tại thất bại nhưng lịch sử kỳ đã đủ.
- Tải artifact gốc sau khi đổi metric/template version.
- UUID báo cáo đúng nhưng reader ID/scope sai.
- Metadata ghi lỗi.
- Checksum không khớp.
- Artifact không tồn tại.
- Báo cáo revision.
- Scheduler bỏ lỡ lịch.
- Session hết hạn.
- Unauthorized reader.
- Unauthorized export.
- Database migration.
- Backup và restore.
- Hồi quy /academic.
- Hồi quy /essoft.
- Hồi quy các module DNU-FIC bị ảnh hưởng.

Xác minh lý do của Vitest skipped hiện có.

Không ép kiểm thử PASS bằng cách xóa hoặc vô hiệu hóa assertion.

# 13. PERFORMANCE & STORAGE

Đo trên môi trường staging tích hợp.

Kiểm tra với dữ liệu mô phỏng lịch sử:

- 30 ngày.
- 90 ngày.
- 365 ngày.
- 5 năm.

Dữ liệu mô phỏng chỉ dùng trong test database cách ly.

Đánh giá:

- Metadata catalog size.
- History query.
- Comparison query.
- Report generation.
- Excel export.
- Browser rendering.
- RAM.
- CPU.
- PostgreSQL disk growth.

Kiểm tra giới hạn 93 kỳ và khả năng chọn khoảng dài.

Không tải toàn bộ metadata vô hạn nếu benchmark cho thấy bottleneck.

Không tự thêm materialized view hoặc caching service trước khi đo.

Mục tiêu nghiệm thu đề xuất, không phải kết quả đã đo: LCP lab ≤ 2,5s; CLS ≤ 0,1; warm comparison API p95 ≤ 300ms; aggregate filter p95 ≤ 150ms; không overflow ngang toàn trang hoặc unexpected console errors. Ghi môi trường, sample count, cache, mạng và phạm vi; không suy diễn field performance. Kiểm thử trên ứng dụng Next.js đầy đủ có AppShell và authentication ở môi trường được phép, không chỉ Vite fixture. Sáu viewport 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024, 390×844; test màn hình chính trên cả sáu, trạng thái phụ dùng mẫu đại diện. Axe không đồng nghĩa chứng nhận WCAG; ghi giới hạn kiểm thử thủ công. Không đưa PII thật vào screenshot QA.

# 14. FINAL ACCEPTANCE GATES

G01 — Temporal Correctness.

G02 — Snapshot & Observation Integrity.

G03 — Weekly and Monthly Reports.

G04 — Semester and Academic Year Reports.

G05 — Report Archive and Artifact Integrity.

G06 — Excel Cell-level Verification.

G07 — Scheduler and Recovery.

G08 — Authentication and Privacy.

G09 — Full Application Visual QA.

G10 — Backup, Restore and Regression.

G11 — Real-data Staging Verification.

G12 — User Acceptance Testing.

Mỗi Gate phải ghi:

- Status.
- Test command.
- Evidence.
- Environment.
- Limitation.
- Remaining action.
- Reviewer và runtime/evidence path khi áp dụng.

Phân biệt rõ:

- PASS_ON_FIXTURE.
- PASS_ON_STAGING.
- BLOCKED.
- UAT_PENDING.
- PASS.

Không tự đánh dấu UAT PASS.

Không đánh dấu automatic sync hoạt động nếu mới tạo file cấu hình.

# 15. DELIVERABLES

Bàn giao:

- Mã nguồn V2.1.1.
- Report Archive.
- Scheduled report generator.
- Professional XLSX artifacts.
- Updated scheduler configuration.
- Tests.
- Screenshot QA.
- Benchmark.
- Release readiness matrix.

Tài liệu tối thiểu:

- HISTORICAL_ANALYTICS.md.
- METRIC_REGISTRY.md.
- REPORT_ARCHIVE.md.
- OPERATION_RUNBOOK.md.
- RELEASE_READINESS.md.
- ROLLBACK.md.
- VISUAL_QA_REPORT.md.
- MULTI_AGENT_EXECUTION_REPORT.md (có thể gộp vào release report nếu không mất evidence): actual role/model/effort, task, changed files, tool invocation, findings, test evidence, limitations; telemetry token chỉ ghi nếu có).

Tái sử dụng các tài liệu hiện có.

# 16. RELEASE RULES

Không triển khai Production khi chưa được phê duyệt.

Không tự mở approval flags.

Không tạo dữ liệu lịch sử giả.

Không làm mất snapshot cũ.

Không chỉnh sửa các module ngoài phạm vi.

Không bổ sung infrastructure không cần thiết.

Không tiếp tục mở rộng tính năng nếu còn blocker phát hành.

Chỉ kết luận PRIVATE_RELEASE_READY khi:

- Không còn Critical hoặc High issue ảnh hưởng phạm vi phát hành.
- Dữ liệu đã kiểm chứng.
- Scheduler và báo cáo định kỳ đã được xác minh trên staging.
- Backup và restore đã được kiểm thử.
- Quyền sử dụng dữ liệu đã được xác nhận.
- UAT hoàn thành.

Nếu lịch học kỳ chính thức chưa có, chỉ phát hành có giới hạn cho tuần, tháng và khoảng tùy chọn; không tuyên bố chức năng học kỳ chính thức đã nghiệm thu.

Toàn bộ báo cáo bằng tiếng Việt.

EXECUTION MODE:

RESUME VERIFIED OMX → TARGETED AUDIT → ASTRA PLAN/CRITIQUE → LUNA IMPLEMENT/TEST → REPORT ARCHIVE → SCHEDULER → INTEGRATION → ASTRA REVIEW → LUNA FIX/RETEST → ASTRA VERIFY → PRIVATE RELEASE READINESS.

Bắt đầu trực tiếp từ Batch 1. Không dừng ở kế hoạch. Chỉ triển khai staging/production và kích hoạt scheduler thật khi có phê duyệt tương ứng; không tự bật approval flags. Báo cáo cuối ghi baseline/final commit nếu có, phạm vi hoàn thành, actual agent/tool evidence, test, visual QA, benchmark, 12 gate, blockers, lệnh vận hành và rollback. Không tự đánh dấu UAT PASS. Không tuyên bố xu hướng thật khi chỉ có một snapshot. Nếu một chức năng bị chặn bởi quyền hoặc nguồn dữ liệu, ghi blocker và tiếp tục các phần độc lập an toàn.
