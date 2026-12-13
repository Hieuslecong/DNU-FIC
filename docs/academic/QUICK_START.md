# Bắt đầu kiểm tra Academic Intelligence

## Phạm vi

Mở `/academic` trong ứng dụng Next.js để xem workspace; `/academic?tab=trends` vào tab Biến động. Trang `/essoft` là khu vực ESSoft hiện có. Mã app dùng DB snapshot đã lưu; mở trang không đồng nghĩa khởi chạy collector. Không dùng dữ liệu cá nhân hoặc thư mục collector trong build/screenshot.

Trước kiểm tra UI, xác nhận tài khoản đã được cấp đúng vai trò/phạm vi. API archive yêu cầu session có quyền đọc, `ESSOFT_ACADEMIC_READER_ID` phía server khớp user ID và `ESSOFT_SUMMARY_WEB_APPROVED=CNTT-K15-K20`. Thiếu bất kỳ điều kiện nào phải bị từ chối; không tự bật cờ hoặc tạo reader.

## Dùng Biến động

1. Chọn ngày/tuần/tháng, khoảng tùy chọn, học kỳ/năm học hoặc hai snapshot. Ngày hiển thị dùng `Asia/Ho_Chi_Minh`; kỳ trống hiển thị missing/N/A, không thay bằng dữ liệu gần nhất.
2. Quick presets tạo hai cửa sổ để đối chiếu; xem A/B timestamp thực tế, trạng thái kỳ mở/chưa chốt, coverage và lý do N/A trước khi đọc delta.
3. Chọn cohort/lớp và metric. Biến động theo lớp chỉ có khi membership, metric/schema version, coverage tương thích. Delta là B−A, không phải số sự kiện chuyển trạng thái.
4. Lịch học kỳ/năm học phải là cấu hình server-side có source xác minh. Nếu chưa có, dùng khoảng tùy chọn mang nhãn chưa xác minh; không tự nhập ngày chính thức.

## Kho báo cáo

Trong tab Biến động mở “Kho báo cáo”. Nhóm theo tuần/tháng/học kỳ/năm học; “Tất cả” còn hiện `CUSTOM`. Có thể xem chi tiết report, snapshot/hash/quality/revision, so sánh snapshot ghim, tìm/sắp xếp các trang đã tải và tải Excel gốc của bản đã chốt. Bản nháp/chưa đủ dữ liệu không có nút tải artifact finalized. Form giao diện hiện tạo tuần/tháng/khoảng tùy chọn đã kết thúc; kỳ tuần/tháng phải có bounds chuẩn, kỳ học kỳ/năm cần lịch official.

Phân biệt:

- **Tải Excel gốc** ở Kho báo cáo đọc artifact bytes đã lưu và kiểm SHA-256.
- `GET /api/v1/essoft/trends?report=<UUID>` là replay legacy từ metadata/snapshot ghim, tái tạo workbook chứ không đảm bảo tải file gốc.
- **Xuất Excel biến động** tạo metadata yêu cầu legacy; không chứng minh file được lưu trên máy người dùng.

## Kiểm thử cách ly

Từ root repo, với dependencies/Prisma Client đã có và không chép `.env` vào build:

```bash
node_modules/.bin/vitest run tests/academic-periods.test.ts tests/academic-calendar.test.ts tests/historical-excel.test.ts
bash scripts/test-report-archive-postgres.sh
```

Lệnh đầu chạy unit fixtures. Lệnh sau tạo PostgreSQL 16 dùng một lần trên loopback/tmpfs, yêu cầu Docker và image `postgres:16-alpine` đã có cục bộ; script tắt pull, dừng container và kiểm tra migration/DB/test/restore. Không chạy lệnh với DB vận hành hoặc đổi `DATABASE_URL` sang DB thật. Benchmark fixture riêng:

```bash
bash scripts/benchmark-academic-archive.sh
```

Benchmark dùng fixture tổng hợp/cơ sở tạm, không chứng minh hiệu năng staging. Các lệnh trên được nêu theo script hiện có; người viết không coi chúng đã chạy thành công trong lần cập nhật tài liệu.

## Collector và scheduler

`app/PM MOI/DIEM/ess-sync/sync_pipeline/scheduled_sync.py` có cờ `--reports`, nhưng yêu cầu `--collect`; collector 06:00 mẫu hiện không truyền cờ này. `--reports` có thể liên hệ endpoint bằng token cấu hình để catch-up report; thao tác có thể truy cập nguồn/gửi request. Không chạy/enable timer, không đặt credentials hoặc approval flags trong lần đọc thử. Điều kiện, catch-up và giới hạn xem `OPERATION_RUNBOOK.md` và `docs/academic/SCHEDULE.md`.

## Checklist UAT (không tự xác nhận)

- Xác nhận quyền xử lý dữ liệu CNTT và tài khoản user thật do đơn vị chỉ định.
- Kiểm tra ngày/tuần/tháng, kỳ thiếu, preset, A/B và timestamp thực tế.
- Kiểm tra `DRAFT`, `INCOMPLETE`, `FINALIZED`, `SUPERSEDED`; xem notes/snapshot hashes và download gốc.
- Xác minh delta, weighted rate, N/A, coverage, stock-vs-flow và nhãn số liệu tạm tính với người dùng nghiệp vụ.
- Xác minh calendar có source/version và đúng cohort trước khi duyệt học kỳ/năm.
- Xem lỗi/empty/loading, keyboard, tiếng Việt, bố cục sáu viewport và screenshot đã redacted.
- Kiểm tra backup/restore cách ly, quyền sai/phiên hết hạn, migration và checklist regression.
- Người dùng có thẩm quyền ký UAT; ghi gate evidence/limit trong release matrix. Fixture/test không thay UAT hoặc staging.

Tham khảo `HISTORICAL_ANALYTICS.md`, `METRIC_REGISTRY.md`, `REPORT_ARCHIVE.md`, `OPERATION_RUNBOOK.md` và `ROLLBACK.md`.
