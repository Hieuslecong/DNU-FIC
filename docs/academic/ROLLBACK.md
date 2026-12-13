# Khôi phục và quay lui an toàn

## Nguyên tắc

Migration report archive `202612130001_report_archive` là additive; dữ liệu report/snapshot/artifact và trigger append-only cần được bảo toàn. Không chạy `git reset`, `DROP`, `TRUNCATE`, delete migration, sửa hash hay vô hiệu trigger để quay lui. Không đồng bộ lại snapshot cũ nhằm vượt kiểm tra stale. Không tự chuyển backup vào Production.

## Ứng phó khi lỗi

1. Ghi thời điểm, request/run ID, report UUID, mã lỗi chuẩn hóa và checksum mong đợi nếu có. Không ghi token, nội dung bytes, PII hoặc body nguồn.
2. Nếu scheduler/collector đã được bật hợp lệ bởi operator, ngăn lịch mới theo quy trình đã duyệt; không start job khác. Chờ transaction/in-flight job kết thúc hoặc xác định trạng thái. Không có timer được bật chỉ vì unit mẫu tồn tại.
3. Bảo toàn database/log và các bảng liên quan cùng nhau: `essoft_academic_summaries`, `essoft_summary_history`, `essoft_observations`, `essoft_collection_attempts`, `essoft_academic_reports`, `essoft_academic_report_archive`, `essoft_academic_report_artifacts`, `essoft_academic_report_events`, `essoft_academic_report_export_events`.
4. Khi nghi artifact hỏng/thiếu, không ghi đè. Endpoint tải tính lại length/SHA-256; `reconcileReports()` nội bộ chỉ phát hiện report finalized thiếu bytes hoặc sai checksum, không tự sửa và chưa có route/CLI operator. Giữ report ID/checksum/evidence rồi khoanh vùng.
5. Phục hồi backup vào DB cách ly. So counts, hashes, revision/event chain, thử tải bytes gốc và quyền. Chỉ chủ hệ thống có thẩm quyền quyết định chuyển bản restore hoặc mở lại dịch vụ.

## Quay lui ứng dụng

Có thể chuyển ứng dụng về artifact build đã lưu theo quy trình của đơn vị, sau khi dừng các thao tác ghi phù hợp. Không chạy writer V2.0 song song với writer history/archive mới vì chúng có hợp đồng metadata khác nhau. Nếu code cũ không dùng bảng mới, giữ nguyên migration và các hàng mới; không xóa schema để đồng bộ version ứng dụng. Xác nhận URL/read/write từ chối đúng quyền và mở lại trang cũ trên môi trường cách ly trước khi cân nhắc vận hành.

## Khôi phục DB

Bản sao lưu cần bao gồm PostgreSQL bytes và metadata trong cùng restore point. Với archive, kiểm tra artifact `FINALIZED` và `SUPERSEDED` bằng SHA-256 sau restore, cùng UUID, revision, `supersedesReportId`, status events và report scope. Tệp gốc đã chốt phải tải được mà không cần phiên bản metric/template cũ. Không chấp nhận chỉ thấy HTTP 200 hoặc đếm hàng trùng khớp làm bằng chứng đủ.

`bash scripts/test-report-archive-postgres.sh` chứa migration test 004→005 và restore round-trip trong PostgreSQL dùng một lần, khi Docker/image cục bộ sẵn có. Đây là harness cách ly, không phải restore drill Production. Tài liệu này không khẳng định test đã chạy hoặc backup vận hành đã được kiểm tra.

## Tiếp tục sau khắc phục

Chỉ tiếp tục sau khi root cause, phạm vi ảnh hưởng, DB/schema compatibility, quyền, checksum, observation history và idempotency được reviewer có thẩm quyền xác nhận. Thực hiện migration/retry theo kế hoạch staging đã được duyệt; không tạo revision thay thế để che lỗi và không xóa bản lịch sử. Lập UAT lại nếu người dùng thấy trạng thái hoặc số liệu bị ảnh hưởng.
