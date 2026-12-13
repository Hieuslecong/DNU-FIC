# Benchmark kho báo cáo học vụ — fixture cô lập

**Trạng thái: PASS_ON_FIXTURE; chưa phải PASS_ON_STAGING.** Đã chạy một lượt trên PostgreSQL 16 Alpine trong Docker dùng `--pull=never`, loopback và volume dữ liệu `tmpfs`. Container được tạo mới, áp dụng migration trong repo, chỉ nạp dữ liệu tổng hợp rồi bị xóa khi kết thúc. Không dùng database vận hành, dữ liệu thật, credential/approval flags, mạng ngoài hay scheduler thật.

## Môi trường và fixture

- Node.js v22.23.5, Linux x64; PostgreSQL 16 Alpine; ứng dụng/helper hiện có và ExcelJS.
- 1.825 observation giả lập theo ngày trong 5 năm (2022-01-01 đến 2026-12-30), scope synthetic `CNTT-K15-K20`, 67 lớp/mỗi snapshot. Các giá trị sinh tổng hợp xác định; không chứa PII.
- Các cửa sổ 30/90/365/1.825 ngày. Mỗi query trả đủ số dòng trong cửa sổ và có assertion số lượng; truy vấn đầy đủ các cột Prisma, cùng thứ tự `endedAt DESC, id DESC` như `listObservations()`, không dùng projection hẹp hoặc giới hạn 100 dòng. Filter và so sánh gọi các hàm học vụ hiện hành. Workbook gọi `historyBook`, bảy sheet; chuỗi bị giới hạn tối đa 93 điểm. Mỗi cửa sổ/loại đo chỉ có một lần thực thi XLSX, không phải p95.
- Thời gian query/filter là p50/p95 trên 13 lượt sau một lượt warm-up; so sánh là p50/p95 trên 31 lượt. Môi trường không bị CPU/container-memory quota giới hạn; chỉ mount dữ liệu PostgreSQL tmpfs 768 MiB. Không có user concurrency. Lượt đo đầy đủ được chạy ngày 13/12/2026 UTC trong PostgreSQL 16 Alpine; không chạy `prisma generate`, dùng Prisma Client đã có sẵn.

## Kết quả quan sát được

| Lịch sử | Query DB p50 / p95 ms (số hàng trả) | Filter lớp p50 / p95 ms | So sánh 67 lớp p50 / p95 ms | Workbook: điểm / dung lượng / thời gian một lần |
|---:|---:|---:|---:|---:|
| 30 ngày | 4,75 / 5,17 (30/30) | 0,11 / 0,22 | 0,62 / 1,68 | 30 / 36.999 byte / 779,25 ms |
| 90 ngày | 9,39 / 15,11 (90/90) | 0,05 / 0,06 | 0,30 / 0,54 | 90 / 45.073 byte / 199,27 ms |
| 365 ngày | 21,16 / 29,71 (365/365) | 0,04 / 0,09 | 0,31 / 0,47 | 92 / 44.836 byte / 183,05 ms |
| 5 năm | 69,33 / 101,79 (1.825/1.825) | 0,02 / 0,02 | 0,28 / 0,31 | 92 / 45.096 byte / 248,44 ms |

Database sau seed: **17.439.767 byte** tổng DB; `essoft_summary_history` **5.824.512 byte**; `essoft_observations` **1.531.904 byte**; bảng archive/artifact còn rỗng, lần lượt 40.960/16.384 byte cho cấu trúc. Kích thước không bao gồm image Docker, filesystem ngoài DB, WAL/archive backup hoặc bản sao lưu vận hành. Quan sát Docker trong lượt benchmark cho PostgreSQL khoảng 72–180 MiB RAM và CPU sample cao nhất khoảng 36,21%; đây là mẫu ngắn theo tiến trình, không phải peak đáng tin cậy hoặc quota-bound. Tiến trình Node benchmark tăng RSS từ **113,6 MB lên 988,6 MB** và heap từ **10,5 MB lên 202,4 MB**: harness giữ toàn bộ fixture 1.825 × 67 trong bộ nhớ để nạp DB, nên đây **không** phải phép đo RAM của request production.

Kiểm tra giới hạn cửa sổ: **93 kỳ được chấp nhận, 94 kỳ bị từ chối**. Bộ workbook sinh đủ bảy sheet ở mọi cửa sổ. Lần xuất 30 ngày đầu tiên chịu chi phí warm-up; không coi một số đo này là ổn định lâu dài.

## Diễn giải và giới hạn

Các phép query/index và hàm tổng hợp chạy nhanh trong fixture cục bộ này, nhưng kết quả không xác nhận ngưỡng nghiệm thu trên staging, dữ liệu thật, cold-start production, mạng, backup/restore production, request đồng thời hay browser. Không đo được Next.js browser rendering/LCP/CLS, Excel Desktop, CPU/RAM ứng dụng trong cấu hình production, báo cáo định kỳ qua collector hoặc tăng trưởng WAL/backup. Các cửa sổ 365 ngày và 5 năm đọc đủ 365 và 1.825 dòng tương ứng trong một truy vấn DB; phần lịch sử được vẽ trong XLSX vẫn lấy mẫu tối đa 93 điểm như giới hạn sản phẩm. Artifact tables được migration nhưng không có báo cáo bytes được ghi trong fixture benchmark, do đó chưa đo được footprint XLSX trong PostgreSQL.

Không dùng benchmark này để tuyên bố PRIVATE_RELEASE_READY hoặc G01–G12 PASS. Cần chạy đo trên staging được phép, có cấu hình/mẫu/bộ đếm được ghi lại; G10 vẫn cần backup/restore (đã có kiểm tra riêng trên DB cách ly), G11 real-data staging và G12 UAT vẫn chưa được chứng minh bởi benchmark này.

## Tái lập

```bash
bash scripts/benchmark-academic-archive.sh
```

Script từ chối chạy nếu không đánh dấu rõ `ACADEMIC_ARCHIVE_BENCHMARK=disposable`, không pull image, từ chối khi `postgres:16-alpine` chưa có sẵn cục bộ, chỉ bind port loopback, và xóa container/tmpfs bằng trap. `prisma generate` là codegen cục bộ; không cài dependency. Các file harness: `scripts/benchmark-academic-archive.sh`, `scripts/benchmark-academic-archive.ts`.
