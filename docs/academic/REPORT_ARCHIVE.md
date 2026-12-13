# Kho báo cáo học vụ

## Tình trạng và phạm vi

Mã nguồn có phần lưu trữ báo cáo bất biến ở migration `202612130001_report_archive` và `src/lib/report-archive.ts`. Migration chỉ bổ sung các bảng; không thay hay xóa bảng cũ. Việc migration có mặt trong repository không chứng minh đã áp dụng trên staging hoặc cơ sở dữ liệu vận hành. Chưa có căn cứ ở tài liệu này để xác nhận G05/G10, dữ liệu thật, UAT hay phát hành.

Bảng legacy `essoft_academic_reports` (migration `202612120004_essoft_observations`) giữ UUID, thời gian và metadata JSONB, có trigger chặn `UPDATE`, `DELETE`, `TRUNCATE`. Bản ghi từ luồng xuất biến động cũ lưu lựa chọn và snapshot để tái tạo; không tự đồng nghĩa với artifact đã lưu. Archive mới liên kết metadata legacy bằng UUID, rồi tách artifact, sự kiện lifecycle và lần thử export thành các bản ghi riêng, đều append-only.

## Lưu trữ và provenance

Artifact được lưu PostgreSQL `BYTEA`, giới hạn 8 MiB (`REPORT_ARTIFACT_MAX_BYTES`). Migration áp ràng buộc độ dài, filename ASCII an toàn, loại MIME XLSX, kích thước và SHA-256 tính từ bytes. Ứng dụng tính SHA-256 khi ghi và kiểm tra cả độ dài lẫn checksum khi tải/đối soát. File danh mục chỉ đọc metadata; không truy vấn bytes XLSX.

Một lần đo `historyBook` bằng Node.js 22.23.5 cho workbook bảy sheet, 67 lớp tổng hợp và hai mốc giả lập là 28.796 byte. Benchmark riêng dùng 30–1.825 observation giả lập cho workbook khoảng 36.906–44.984 byte; các lần đó chưa ghi artifact vào bảng DB. Đây là số đo fixture, không phải giới hạn thực tế hay benchmark staging. Trần 8 MiB là giới hạn thực thi, không phải kích thước báo cáo kỳ vọng. Cần đánh giá tăng trưởng DB/WAL và backup trong vận hành được phép.

Metadata archive ghi loại kỳ, ngày đầu/cuối, scope và scope version, cohort, snapshot IDs/content hashes, metric/template/calendar version, thời điểm, revision, tham chiếu bản trước và ghi chú chất lượng. Khóa chuỗi xác định `(loại, scope, scope version, cohort, kỳ)`; fingerprint đầu vào xác định snapshot/hash/công thức/mẫu/lịch và metadata có liên quan. Unique index chống trùng fingerprint trong chuỗi và chống trùng số revision. Retry cùng đầu vào dùng lại báo cáo; nếu đầu vào đã bị revision mới hơn thay thế, không phục hồi bản cũ.

## Lifecycle

| Trạng thái | Ý nghĩa triển khai |
|---|---|
| `DRAFT` | Kỳ chưa kết thúc; chưa có XLSX finalized. |
| `INCOMPLETE` | Kỳ đóng nhưng thiếu điều kiện dữ liệu/chất lượng để chốt; không có artifact finalized. |
| `FINALIZED` | Kỳ đóng; metadata đủ điều kiện, không có data-quality note, có ít nhất hai snapshot ID khác nhau; artifact, checksum, lifecycle event và receipt `PERSISTED` được lưu trong transaction. Học kỳ/năm học còn cần lịch `VERIFIED`. |
| `SUPERSEDED` | Trạng thái suy ra khi revision mới hơn được chốt và tham chiếu bản trước. Không sửa bản trước; XLSX gốc vẫn giữ và tải được. |

Bảng event cho phép chuyển theo quy tắc DB: trạng thái khởi đầu `DRAFT`/`INCOMPLETE`; `DRAFT` có thể thành `INCOMPLETE` hoặc `FINALIZED` khi qua điều kiện. Không sửa trạng thái đã ghi. Tệp, sự kiện finalized và receipt persisted nằm trong một transaction PostgreSQL; thất bại giữa chừng rollback các phần của transaction. Export attempt `STARTED`, `FAILED`, `PERSISTED` riêng biệt để phân biệt yêu cầu export với artifact đã lưu.

Generator chọn snapshot đầu và cuối *bên trong kỳ*, không thay bằng snapshot ngoài kỳ. Nó gắn report với hashes, metric version, template `2.1.1` và lịch đã dùng (nếu có). Tối thiểu hai snapshot độc lập, nguồn/scope/coverage hợp lệ, không có quality note và `finalizationEligible` mới cho phép chốt. Báo cáo mở hoặc thiếu điều kiện không được coi là artifact đã lưu. Một lần xuất HTTP thành công không phải bằng chứng người nhận đã lưu file cục bộ.

## API, phân quyền và giao diện

- `GET /api/v1/essoft/reports?type=...&year=...&limit=...&cursor=...`: danh mục có phân trang; `limit` 1–100, mặc định 20. API buộc scope học vụ đã duyệt.
- `GET /api/v1/essoft/reports/{uuid}`: chi tiết metadata, event, snapshot IDs/hashes và thông tin artifact, không trả bytes.
- `GET /api/v1/essoft/reports/{uuid}/artifact`: chỉ cho revision `FINALIZED`/`SUPERSEDED`; tải bytes gốc sau kiểm checksum. Filename do server sinh từ UUID.
- `POST /api/v1/essoft/reports`: nhận loại/ngày/cohort; server tự chọn observation và scope, không nhận snapshot IDs hay scope tùy ý từ client. Yêu cầu session hợp lệ, quyền đọc, reader ID khớp, cờ công bố bật ở phía server, CSRF hợp lệ, JSON cùng origin và header `X-Academic-Report: 1`.

Các route kiểm tra session, quyền `canRead`, `ESSOFT_ACADEMIC_READER_ID`, scope và `ESSOFT_SUMMARY_WEB_APPROVED` phía server; UUID không cấp quyền. Không ghi tệp vào `public`, log hoặc Git. Không ghi token hay dữ liệu cá nhân vào báo cáo tổng hợp.

UI Kho báo cáo nằm trong tab Biến động, không thêm module điều hướng lớn. Có nhóm Tuần/Tháng/Học kỳ/Năm học; “Tất cả” còn gồm `CUSTOM`. Bộ lọc loại và năm kỳ được gửi server; tìm kiếm, lọc năm học trong metadata và sắp xếp được áp dụng trên các trang đã tải ở client. Mỗi trang lấy 50 bản ghi, có thể tải thêm. Chi tiết cho thấy snapshot/hash, quality notes, revision, checksum, liên kết phiên bản trước; so sánh điều hướng về A/B snapshot đã ghim. Tải Excel lấy artifact gốc. Form UI hiện cho lập tuần, tháng, khoảng tùy chọn đã đóng; học kỳ/năm học cần cấu hình chính thức và có thể được scheduler/API xử lý khi đủ điều kiện.

## Artifact gốc và xuất lại legacy

`GET /api/v1/essoft/trends?report=<UUID>` vẫn là endpoint legacy: nó đọc metadata legacy, nạp lại các snapshot đã ghim rồi **tái sinh** workbook. Không đổi endpoint này thành tải bytes gốc và không cam kết ZIP tạo lại trùng byte. Artifact gốc của archive mới tải riêng qua `/api/v1/essoft/reports/{uuid}/artifact`. Metadata legacy không được nâng hồi tố thành `FINALIZED` nếu chưa có artifact đã lưu và checksum.

## Đối soát và giới hạn vận hành

`reconcileReports()` trong `src/lib/report-archive.ts` kiểm tra theo trang các báo cáo đã finalized để tìm `ARTIFACT_MISSING` hoặc `ARTIFACT_CHECKSUM_MISMATCH`; tối đa 50 bản/lượt, có cursor. Đây là helper nội bộ hiện chưa có API/CLI vận hành riêng và chỉ **phát hiện**, không tự sửa hay tái tạo. `listReportExportAttempts()` có thể đánh dấu `STARTED` quá 30 phút là stale, nhưng cũng chưa được nối vào route/CLI vận hành. Không tuyên bố có reconcile khi khởi động hoặc tự phục hồi crash.

Kiểm thử cách ly nằm ở `scripts/test-report-archive-postgres.sh` và `tests/report-archive-postgres.test.ts`; benchmark tổng hợp ở `scripts/benchmark-academic-archive.sh` và `docs/academic/ARCHIVE_BENCHMARK.md`. Tài liệu này không xác nhận các lệnh đó đã chạy trong lần cập nhật docs. Không chạy migration trên DB thật hoặc bật scheduler chỉ để kiểm tra.
