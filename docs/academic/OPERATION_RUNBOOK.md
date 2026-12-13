# Runbook vận hành Academic Intelligence và Report Archive

## Ranh giới an toàn

Đây là hướng dẫn chuẩn bị cho môi trường được phê duyệt; không phải ủy quyền triển khai. Không bật scheduler, không chạy migration trên Production, không đổi cờ phê duyệt, không nhập dữ liệu thật, không tạo tài khoản reader và không kết luận UAT. Trước thao tác trên staging cần có quyền xử lý dữ liệu, URL/token hợp lệ, tài khoản reader được duyệt và bản sao lưu đã kiểm tra.

## Thành phần cần biết

- Academic Intelligence `/academic`, lịch sử ESSoft `/essoft`; snapshot, observations, attempts và report archive thuộc PostgreSQL.
- Migration report archive: `prisma/migrations/202612130001_report_archive/migration.sql`, sau migration `202612120004_essoft_observations`. Migration mới additive, bảng legacy/trigger bất biến được giữ lại.
- Archive API: `GET/POST /api/v1/essoft/reports`, `GET /api/v1/essoft/reports/{uuid}`, tải gốc `GET /api/v1/essoft/reports/{uuid}/artifact`.
- `POST /api/v1/essoft/trends` lưu metadata của xuất biến động legacy; `GET /api/v1/essoft/trends?report=UUID` tái tạo workbook từ metadata/snapshot cũ, không tải artifact gốc.
- Cấu hình lịch server-side `ESSOFT_ACADEMIC_CALENDAR`; không đặt ngày chính thức nếu chưa có nguồn thẩm quyền.

## Quyền và approval phía máy chủ

Web archive cần phiên người dùng hợp lệ, vai trò/phạm vi đọc CNTT được `canRead` cho phép và `auth.user.id` đúng bằng `ESSOFT_ACADEMIC_READER_ID`. `ESSOFT_SUMMARY_WEB_APPROVED` phải đúng giá trị ứng dụng yêu cầu `CNTT-K15-K20` mới cho đọc archive. Ghi qua POST còn cần xác minh CSRF/origin, `application/json` cùng origin và header `X-Academic-Report: 1`.

Sync/catch-up đi qua `POST /api/v1/essoft/sync`, cần `ESSOFT_SUMMARY_INGEST_APPROVED=CNTT-K15-K20` và `DNU_FIC_SYNC_TOKEN` dài ít nhất 32 ký tự, chỉ lưu phía server/collector được quản lý. `mode=reports` kiểm tra thêm web approval. Không đặt secrets vào shell history, tài liệu, browser, screenshot hoặc log; không gửi body mang scope/snapshot cho mode này.

Các cờ nêu trên là điều kiện do ứng dụng kiểm tra, **không phải cờ cần bật trong tài liệu này**. Thiếu reader ID/cờ/quyền phải bị từ chối; không dùng tài khoản giả hoặc mở rộng scope để vượt lỗi 401/403.

## Kiểm tra trước vận hành staging

1. Xác nhận branch/commit, working tree và tệp migration; giữ nguyên các thay đổi đã có. Không `git reset`, không reset DB.
2. Xác nhận bản sao DB đích, kế hoạch restore vào môi trường cách ly, quyền và phạm vi dữ liệu. Không copy `.env` vào image/build.
3. Trên DB dùng một lần/cách ly, chạy migration chain đến `202612120004_essoft_observations`, chèn fixture legacy, rồi kiểm tra migration `202612130001_report_archive` bảo toàn row legacy, tạo artifact có checksum, tải lại, kiểm tra rollback và backup/restore.
4. Kiểm tra auth: reader đúng scope được phép; thiếu session/ID, sai role/reader/scope, CSRF cross-origin và approval thiếu bị từ chối.
5. Dùng fixture tổng hợp cho tuần/tháng, quality, checksum, concurrency, checksum mismatch, missing artifact và export failure. Chỉ thực hiện trên dữ liệu thật sau phê duyệt riêng.
6. Kiểm tra `/academic?tab=trends`, Kho báo cáo, tab ESSoft, console/network, các trạng thái empty/error/missing/incomplete, keyboard và các viewport trong kế hoạch QA. Không đưa PII vào screenshot.

Lệnh test có sẵn, nhưng cần Docker và image PostgreSQL cục bộ; script từ chối pull image và chỉ tạo DB loopback/tmpfs tạm:

```bash
bash scripts/test-report-archive-postgres.sh
bash scripts/benchmark-academic-archive.sh
```

Script test archive chạy migration 004→005, Vitest integration rồi `pg_dump/pg_restore` vào DB cách ly và so đếm/checksum. Benchmark chỉ dùng fixture; không chứng minh staging/Production. Không chạy script khi Docker/image hoặc điều kiện cách ly chưa rõ.

## Lập và tải báo cáo

Trong `/academic?tab=trends`, vào Kho báo cáo → **Lập báo cáo**. UI hiện nhận tuần, tháng hoặc khoảng tùy chọn đã kết thúc. Tuần phải đủ thứ Hai–Chủ nhật; tháng phải đủ tháng. Học kỳ/năm học cần lịch được xác minh. Server chọn snapshot/IDs/hash từ dữ liệu đã lưu; client không gửi scope hay snapshot tùy chọn.

Kỳ chưa đóng là `DRAFT`; kỳ đóng thiếu hai snapshot độc lập hoặc có quality note là `INCOMPLETE`; chỉ kỳ đủ điều kiện và có artifact đã ghi/checksum mới là `FINALIZED`. Bản trước chuyển thành `SUPERSEDED` theo trạng thái suy ra sau khi bản mới được finalized; cả hai artifact giữ nguyên. Không có snapshot phù hợp thì không tự lấy mốc gần hơn.

Nút **Tải Excel** dùng artifact gốc đã chốt. **Xem biến động** quay lại đúng các snapshot được ghim; nếu muốn xem tệp legacy theo UUID, dùng đường replay cũ nhưng hiểu rằng nó tái tạo workbook.

## Scheduler/catch-up — một timer, opt-in tường minh

Không có scheduler chạy liên tục trong ứng dụng. Một timer systemd lúc 06:00 `Asia/Ho_Chi_Minh` gọi service `scheduled_sync --collect $ESSOFT_SYNC_OPTIONS`. Tệp tuỳ chọn `%h/.config/dnu-fic/academic-sync-options.env` là tùy chọn; khi tệp vắng mặt, `$ESSOFT_SYNC_OPTIONS` rỗng, collector chỉ validate/dry-run và không gọi catch-up báo cáo. Sau khi được phê duyệt riêng cho cả việc ghi observation và tạo báo cáo, người vận hành có thể đặt `ESSOFT_SYNC_OPTIONS="--commit --reports"`. Biến này chỉ chứa cờ CLI, không chứa thông tin xác thực. Systemd truyền các cờ thành đối số chương trình, không chạy qua shell.

`--commit` vẫn thực hiện validate rồi dry-run, so hash và chỉ gửi commit sau khi đủ coverage; API tiếp tục yêu cầu token và `ESSOFT_SUMMARY_INGEST_APPROVED` ở phía máy chủ. `--reports` gọi `mode=reports` sau collection, kể cả khi collection lỗi, để catch-up từ observations đã lưu. Lỗi collector giữ `collectionStatus` riêng và exit khác 0. Nếu catch-up lỗi hoặc có conflict thì run kết thúc degraded/nonzero. Báo cáo kỳ đóng chỉ được chốt từ observations phù hợp; semester/year cần calendar verified, không lấy snapshot ngoài kỳ để thay thế. Không tạo tệp opt-in, thay approval phía API, cài hoặc bật timer trong lần này.

Timer dùng `Persistent=true`, nên systemd có thể chạy một lượt sau một mốc bị lỡ; đây không phải replay tất cả các ngày bị lỡ. Opt-in vẫn được áp dụng cho lượt chạy bù. Tệp unit/timer trong repository không chứng minh đã cài/bật. Kiểm tra cú pháp tĩnh bằng `systemd-analyze verify sync_pipeline/systemd/academic-sync.service sync_pipeline/systemd/academic-sync.timer`; việc kích hoạt, quyền dữ liệu, credentials, recovery và scheduler thật vẫn cần staging được phê duyệt.

Snapshot local 12/12/2026 vẫn có cảnh báo cần mang theo khi đối soát: một lớp sĩ số bằng 0 có 6 hồ sơ học vụ liên quan, 9 lượt học lại, 9 lượt thi lại, 53 tín chỉ nợ tạm tính và 3 hồ sơ vượt ngưỡng; KLGD trả 45 dòng dù `source_records_total=0`, chỉ một dòng thuộc CNTT. Tổng 291 cảnh báo nguồn chia cho 2.996 hồ sơ không phải tỷ lệ rủi ro chính thức vì mẫu số gồm cả người đã tốt nghiệp/ngừng học. Không bỏ dòng, đổi số thiếu thành 0, hoặc dùng số trên để kết luận học vụ cá nhân.

## Checksum và sự cố artifact

Artifact được giới hạn 8 MiB và DB kiểm tra checksum SHA-256 khi insert; tải lại kiểm tra size/hash ở ứng dụng. Endpoint artifact từ chối trạng thái chưa finalize; checksum mismatch/missing cần giữ report ID, thời điểm, HTTP status và checksum dự kiến (không ghi bytes/token/PII). Không sửa artifact hay metadata append-only, không tạo lại từ snapshot hiện hành để ghi đè.

`reconcileReports()` phát hiện missing/checksum mismatch trên các report finalized theo trang; hiện chưa có API/CLI thao tác cho operator. `listReportExportAttempts()` giúp nhận diện `STARTED` quá 30 phút nhưng cũng chưa có endpoint vận hành. Không nhận đây là tự chữa lỗi hoặc chạy reconcile lúc startup. Khoanh vùng, bảo toàn DB/log và chuyển owner xử lý theo bằng chứng.

## Backup, restore, rollback

Backup snapshot history, observations, collection attempts, legacy reports, archive index, artifact bytes, lifecycle/export events và audit cùng một bản DB nhất quán. Chạy restore vào DB cách ly, so số hàng và SHA-256 artifact đã finalized, thử tải file gốc và kiểm quyền; chưa được chuyển bản restore vào môi trường thật nếu chưa có người có thẩm quyền phê duyệt. Tham khảo `ROLLBACK.md`.

## Build từ nhánh học vụ

Next.js ưu tiên thư mục `app/` ở gốc và có thể bỏ qua `src/app/`. Bản build web cần loại cả thư mục collector, kể cả tệp ZIP. Docker sử dụng `.dockerignore`. Với Git, chạy trong thư mục tạm mới từ gốc repository.

```bash
set -euo pipefail
web=$(mktemp -d)
git archive hardening/v2.1.1 -- src scripts tests prisma package.json package-lock.json tsconfig.json next.config.ts next-env.d.ts eslint.config.mjs postcss.config.mjs vitest.config.ts playwright.config.ts | tar -xf - -C "$web"
cd "$web"
mkdir -p public
npm ci
./node_modules/.bin/prisma generate
./node_modules/.bin/tsc --noEmit --incremental false
npm run lint
npm run build
node -e 'const m=require("./.next/server/app-paths-manifest.json"); if(!m["/academic/page"] || Object.keys(m).filter(k=>k.startsWith("/api/v1/essoft/reports/")).length!==3) process.exit(1)'
```

Môi trường kiểm thử dùng Node 22.23.5 và thư viện đã cài theo lockfile. Cần truy cập nguồn font Google khi biên dịch. Bộ hồi quy Stage 4 cần workbook đối chứng cục bộ ở đường dẫn `REAL_WORKBOOK_PATH` trong test. Không đưa workbook, dữ liệu nguồn hoặc thông tin đăng nhập vào Git.

## Nghiệm thu và UAT

Dùng [ma trận G01–G12](RELEASE_READINESS.md) để xem trạng thái, phạm vi kiểm thử và việc còn lại. Lưu bằng chứng đã ẩn thông tin nhạy cảm kèm lệnh, môi trường và người kiểm tra. Chỉ người có thẩm quyền xác nhận UAT.
