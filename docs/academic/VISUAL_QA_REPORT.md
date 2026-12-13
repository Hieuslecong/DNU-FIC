# Kiểm thử trực quan học vụ

## Phạm vi và cách đọc

Một người rà soát độc lập với người viết giao diện. Chrome 158.0.8127.88 chạy qua Playwright trên Linux. Dùng Vite để dựng riêng component AcademicWorkspace với React của dự án, CSS toàn cục, font Be Vietnam Pro của bản dựng Next và khoảng đệm của vùng nội dung. Không có thanh điều hướng và header đăng nhập của AppShell, không đo hiệu năng của máy chủ thật. Bản thử chỉ lắng nghe loopback.

Playwright trả dữ liệu tổng hợp từ latest.json cho GET /api/v1/essoft/summary. Dùng thời điểm nguồn làm thời điểm đồng bộ minh họa và lịch sử trống. SHA-256 của tệp là `a295375627f46cf609c7754b433c9ecbdd2c377c841cf9a91e66ec4c3f127790`. Không truy cập API thật, không kiểm định phân quyền hay dữ liệu sinh viên. Giao diện ESSoft cũ được chụp riêng với danh sách rỗng. Hai trang có mục tiêu và nguồn khác nhau nên ảnh trước chỉ là mốc tham chiếu bố cục.

## Đo trên bản dựng tĩnh

Thời gian tính bằng ms. LCP và CLS do PerformanceObserver ghi nhận lúc chụp tổng quan trước tương tác. Đây là một lượt đo cục bộ mỗi kích thước. P95 tính theo thứ hạng trên 20 lần thay giá trị tìm kiếm xen kẽ HTTT và rỗng mỗi kích thước. Tính từ khi phát sự kiện input tới lúc bảng thay đổi và qua thêm hai khung hình. Không đồng nhất với INP thực địa.

| Khung nhìn | Ảnh | LCP | CLS | P95 lọc | Tràn ngang toàn trang (px) | Lượt axe | Vi phạm axe | Lỗi ngoài kịch bản |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920 × 1080 | 11 | 388 | 0.0040 | 120.7 | 0 | 1 | 0 | 0 |
| 1440 × 900 | 11 | 312 | 0.0079 | 112.7 | 0 | 10 | 0 | 0 |
| 1280 × 800 | 11 | 220 | 0.0082 | 146.8 | 0 | 1 | 0 | 0 |
| 1024 × 768 | 11 | 176 | 0.0200 | 130.6 | 0 | 1 | 0 | 0 |
| 768 × 1024 | 11 | 364 | 0.0167 | 150.0 | 0 | 1 | 0 | 0 |
| 390 × 844 | 11 | 208 | 0.0124 | 118.2 | 0 | 10 | 0 | 0 |

## Bằng chứng

Thư mục thử nghiệm cục bộ `/home/aiot-ws1/academic-qa` chứa baseline.json, after.json, driver.mjs, review.mjs và các tệp ảnh. Tên ảnh theo mẫu `screenshots/after/1440-overview.png`. Mỗi chiều rộng có overview, comparison, grouped, expanded, class, academics, quality, sync, loading, empty và error. Ảnh tham chiếu ở `screenshots/baseline/1440-before.png` và năm chiều rộng còn lại. Kịch bản loading giữ yêu cầu chờ, empty trả 404 và error trả 503. Những phản hồi này có chủ đích và được tách khỏi lỗi tải trang thông thường.

Axe kiểm tra các quy tắc WCAG 2.0 A/AA, 2.1 AA và 2.2 AA tự động. Tổng quan được quét ở cả sáu kích thước. Các trạng thái khác được lấy mẫu tại 390 và 1440. Cần kiểm định thủ công thêm với trình đọc màn hình và ứng dụng đầy đủ.

[Mốc tham chiếu]( /home/aiot-ws1/academic-qa/screenshots/baseline/1440-before.png ) · [Tổng quan](/home/aiot-ws1/academic-qa/screenshots/after/1440-overview.png) · [Điện thoại](/home/aiot-ws1/academic-qa/screenshots/mobile/390-overview.png) · [Ma trận](/home/aiot-ws1/academic-qa/screenshots/after/1440-expanded.png) · [Học vụ](/home/aiot-ws1/academic-qa/screenshots/after/1440-academics.png) · [Số đo](/home/aiot-ws1/academic-qa/after.json)

## Nhận xét độc lập

- **Vòng 2 — nhận diện.** Tiêu đề đậm, tab gạch cam và số xanh đậm tạo thứ tự đọc rõ. Phông Be Vietnam Pro hiển thị được dấu tiếng Việt. Nhãn đơn vị và chú thích dưới bảng nhỏ hơn nhiều so với số KPI, cần đọc ở kích thước thật.
- **Vòng 3 — bố cục.** Ở 1440 × 900, một dải KPI và thanh tỷ trọng dành đủ chỗ cho cả sáu khóa và tổng. Bảng lớp có số căn phải. Trên điện thoại phải cuộn dọc mới đến số liệu của từng khóa. Mức thấp đã sửa gồm hiện tỷ lệ Khác dưới 0,1% cho một hồ sơ và tăng chiều cao nút đặt lại, định nghĩa từ 21 lên 34 px.
- **Vòng 4 — bảng.** Khi mở toàn bộ, có 67 dòng lớp. Tổng sáu nhóm 259 + 369 + 793 + 740 + 598 + 237 bằng 2.996. Khi cuộn xuống 100 px có 23 ô giữ vị trí dọc. Khi cuộn ngang trong bảng ở 768 và 390 có 75 phần tử giữ vị trí ngang. Tìm HTTT ẩn CNTT 15 - 01. Mở HTTT 18 - 01 hiện 15 hồ sơ. [Kiểm tra bổ sung](/home/aiot-ws1/academic-qa/extra.json) tại 1440 xác nhận sắp xếp tổng hồ sơ tăng và giảm trên năm hàng đầu, tải được XLSX sáu trang tính qua trình duyệt, ZIP toàn vẹn. Chưa kiểm từng ô hay công thức của tệp.
- **Vòng 6 — tương tác.** Dùng Enter mở chi tiết, Escape đóng và trả focus về nút lớp ở sáu kích thước. Ba trạng thái tải, trống, lỗi có ảnh riêng. Lỗi mức cao trong thử nghiệm đầu ở 390 px là CLS 0,182. Phông chữ thay đổi làm hàng bộ lọc xuống dòng rồi co lại, đẩy chỉ số lên 40 px. Năm lượt [đo ban đầu](/home/aiot-ws1/academic-qa/original-shifts.json) đều tái hiện. Đã đổi sang lưới hai cột.
- **Vòng 8 — giới hạn phát hành.** Học vụ hiện 1.847 lượt học lại, 530 lượt thi lại, 6.261 tín chỉ tạm tính. Không diễn giải 2.377 lượt là sinh viên duy nhất. Đây là kiểm tra hiển thị một bản tổng hợp. Cần xác nhận phân quyền, đồng bộ, dữ liệu thiếu và độ trễ thực tế trong môi trường tích hợp. P95 tại 768 sát ngưỡng 150 ms.

## Hồi quy và điểm giao diện

Bảng số đo kết hợp lượt đầy đủ ban đầu ở 768–1920 và [lượt chạy lại đủ 11 trạng thái ở 390](/home/aiot-ws1/academic-qa/mobile.json). Sau khi sửa bộ lọc và cập nhật tiêu đề chờ tải, [đo lại năm cỡ lớn](/home/aiot-ws1/academic-qa/refresh.json) ở tổng quan và chờ tải ghi nhận LCP tổng quan 200–428 ms, CLS 0,0017–0,0147, không tràn trang. [Năm lượt lặp ở 390](/home/aiot-ws1/academic-qa/shifts.json) có CLS 0,0124–0,0125. Ảnh bổ sung nằm trong screenshots/refresh và screenshots/mobile. Không lặp toàn bộ kiểm thử trên năm cỡ lớn sau chỉnh sửa cuối.

|Trang|Bảng /25|Đúng số hiển thị /20|Phân cấp /10|Chữ, khoảng cách /10|Biểu đồ /10|UX /10|Nhất quán /5|Đáp ứng, tiếp cận /5|Hiệu năng, bảo trì /5|Tổng|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Tổng quan|24|19|10|9|10|9|5|5|4|95|
|Khóa và lớp|25|19|10|9|9|10|5|4|4|95|
|Học vụ|24|19|9|9|9|9|5|4|4|92|

Trung bình đều 94/100 theo nhận định của người rà soát giao diện. Trừ điểm vì chỉ đối chiếu mẫu, chữ chú thích nhỏ, phải cuộn bảng rộng trên điện thoại và ít dư địa hiệu năng lọc. Các vạch trong ô ma trận mảnh, biểu đồ học vụ chiếm phần lớn chiều cao trước bảng lớp, cần cuộn để đọc tiếp. Điểm này chỉ phản ánh giao diện độc lập. Chưa đủ bằng chứng nghiệm thu bản phát hành trong hệ thống thật.

## V2.1 · kiểm tra Next.js đầy đủ

Ghi nhận ngày 13/12/2026 trên aiot-ws1. Dựng bản sao web Next 15.5.29, Node 22.23.5, PostgreSQL 16 chạy tạm trên loopback. Dùng đăng nhập và AppShell thật với tài khoản QA riêng, dữ liệu 67 lớp và các mốc mô phỏng chỉ trong DB cách ly. Đã dừng máy chủ và DB tạm, dọn tệp cấu hình đăng nhập thử. Không dùng tài khoản production.

Người kiểm thử độc lập với phần giao diện chuẩn bị kịch bản, thực hiện vòng đầu bằng Playwright và Chrome DevTools MCP. Người triển khai kiểm tra lại sau sửa. Không chấm lại điểm V2.0 cho V2.1. Các phép đo sau dùng Chrome 158.0.8127.88 trên loopback, mỗi khung nhìn một lượt, không giả lập tốc độ mạng.

|Khung nhìn|Mở biểu đồ ms|Mở 67 lớp ms|Tràn trang px|Lỗi ngoài kịch bản|
|---|---:|---:|---:|---:|
|1440 × 900|850|147|0|0|
|390 × 844|863|183|0|0|
|1920 × 1080|856|128|0|0|
|1280 × 800|856|195|0|0|
|1024 × 768|713|225|0|0|
|768 × 1024|832|143|0|0|

Đo từ thao tác đến khi DOM sẵn sàng và qua hai khung hình. Không coi các số này là p95. Bản dựng sau cùng có LCP tổng quan 300–492 ms, CLS tối đa 0,0196. Chưa kiểm thử trình đọc màn hình thủ công.

- Vòng 5. Một bản chỉ có một điểm, không đường nối. Đã sửa vùng vẽ chưa sử dụng hết chiều ngang, giữ số và bảng thay thế. Đã thử hai mốc không đổi, chọn K18 và lớp 1248, mở đủ 67 lớp và xuất tệp.
- Vòng 6. Phát hiện tương phản logo khoảng 3,6 trên 1, chữ AppShell nhỏ, vùng cuộn trên điện thoại thiếu focus. Điều chỉnh trong /academic, bổ sung nhãn vùng và kiểm tra lại. Không có vi phạm tự động ở bốn lượt axe cho tháng và so sánh trên 1440, 390 và một lượt tổng quan. Còn hạng mục cần kiểm tra thủ công.
- Vòng 8. Lần đầu có lỗi favicon 404 và một lần kiểm tra tìm tên lớp không đạt. Đã bổ sung biểu tượng theo route. Chạy lại toàn bộ, tìm lớp đạt, chưa xác định nguyên nhân lần đầu. Các lượt không đăng nhập, sai người dùng, đúng người dùng trả 401, 403, 200. Kiểm tra trả focus khi đóng chi tiết đạt.

Bằng chứng trong /home/aiot-ws1/academic-qa/v21 gồm single-final.json cho một mốc, verified.json và screenshots/verified cho 60 ảnh biến động, recheck.json và screenshots/recheck cho 30 ảnh hồi quy, chrome.png cho MCP. Ảnh có nhiều kỳ chỉ minh họa kiểm thử. Không dùng để báo cáo biến động thật.

## V2.1.1 — Report Archive UI fixture QA (13/12/2026)

**Trạng thái: PASS_ON_FIXTURE; chưa phải PASS_ON_STAGING.** Thực hiện bằng Chromium/Playwright trên Next.js 15.5.29 chạy loopback từ một bản sao cách ly trong `/tmp`. Kho báo cáo thật không có session/quyền đã được xác nhận và `/academic`, `/essoft` được chuyển về `/login`; không dùng tài khoản thử, không sửa auth, không gọi API thật. Vì vậy kiểm tra tương tác component dùng danh mục, chi tiết và snapshot tổng hợp do `page.route` trong Playwright trả về.

Lệnh sau khi khởi tạo harness ở mục kế tiếp:

```bash
RUN_ARCHIVE_VISUAL_FIXTURE=1 E2E_BASE_URL=http://127.0.0.1:3111 \
  PATH=/home/aiot-ws1/.nvm/versions/node/v22.23.5/bin:$PATH \
  node_modules/.bin/playwright test tests/e2e/academic-archive-visual.spec.ts --reporter=line
```

Kết quả quan sát được: **7/7 PASS** — mỗi khung nhìn 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024 và 390×844 có một test; test thứ bảy kiểm tra empty, lỗi HTTP 503 và loading. Trên các khung nhìn, `document.documentElement.scrollWidth <= innerWidth`; bảng vẫn nằm trong vùng cuộn riêng. Test bàn phím đưa focus vào báo cáo, Enter mở chi tiết có snapshot ghim và liên kết revision R2, Escape đóng chi tiết. Fixture có một bản FINALIZED, một SUPERSEDED, một DRAFT để kiểm tra trạng thái và thao tác; dữ liệu là fixture tổng hợp, không phải chuỗi lịch sử hay số liệu để phân tích.

Ảnh trong `artifacts/v211/` (đã bị `.gitignore` loại khỏi Git): `1920x1080-archive.png`, `1440x900-archive.png`, `1280x800-archive.png`, `1024x768-archive.png`, `768x1024-archive.png`, `390x844-archive.png`, `390-empty.png`, `390-error.png`, `390-loading.png`. Ảnh chụp gồm trang fixture độc lập, không có AppShell; nó chứng minh cách bố trí của thành phần ReportArchive chứ không tái hiện toàn bộ Dashboard. Ảnh trong lượt test có huy hiệu Next.js dev ở góc trái dưới; đây là overlay phát triển, không phải thành phần UI sản phẩm.

### Tạo lại harness cách ly

Không thêm route QA hoặc bỏ qua auth trong source sản phẩm. Tạo một bản sao tạm, không chép collector/ESSoft discovery, môi trường, build output hay `.git`; dùng `node_modules` hiện có:

```bash
QA_DIR=/tmp/dnu-v211-build-qa
mkdir -p "$QA_DIR"
rsync -a --exclude='.git' --exclude='node_modules' --exclude='.next' \
  --exclude='artifacts' --exclude='playwright-report' --exclude='test-results' \
  --exclude='app/PM MOI' --exclude='essoft-discovery' --exclude='.env' \
  --exclude='**/.env*' ./ "$QA_DIR/"
ln -s /home/aiot-ws1/DNU-FIC/node_modules "$QA_DIR/node_modules"
mkdir -p "$QA_DIR/src/app/report-archive-qa"
```

Trong **bản sao tạm** `src/app/providers.tsx`, mount `children` trực tiếp, không gắn `AuthProvider` hoặc `AppShell`:

```tsx
"use client";
import type { ReactNode } from "react";
export function Providers({ children }: { children: ReactNode }) { return children; }
```

Tạo `src/app/report-archive-qa/page.tsx` trong bản sao: một client page hiển thị `ReportArchive` và truyền `URLSearchParams`, `change` gọi `history.replaceState`, `onCompare` chỉ ghi ra một `output` fixture. Route không truy cập DB hoặc xác thực. Playwright mock `/api/v1/essoft/reports` và `/:id`; dữ liệu nằm trong `tests/e2e/academic-archive-visual.spec.ts`. Tắt dev indicator trong `next.config.ts` bản sao nếu chụp ảnh. Khởi chạy với môi trường tối thiểu, không nạp `.env`:

```bash
cd "$QA_DIR"
env -i PATH="/home/aiot-ws1/.nvm/versions/node/v22.23.5/bin:/usr/bin:/bin" \
  HOME=/tmp NODE_ENV=development NEXT_TELEMETRY_DISABLED=1 \
  ./node_modules/.bin/next dev -p 3111
```

Thông số `RUN_ARCHIVE_VISUAL_FIXTURE` làm test **skip mặc định** trong Playwright suite thường, tránh phụ thuộc vào route tạm hoặc server đang chạy.

### Giới hạn

- Đây là kiểm tra fixture component, không staging tích hợp; không chứng minh auth/role/scope/CSRF, PostgreSQL, artifact tải, data thật hoặc luồng AppShell.
- Các trạng thái revision/detail và API đều mock; không có generated historical data trong repository hay database.
- `axe`, trình đọc màn hình thủ công, Excel Desktop, metric browser LCP/CLS và visual test 6 viewport trên ứng dụng đầy đủ chưa thực hiện trong lượt này. Không suy diễn kết quả QA cũ của trang `/academic` thành bằng chứng cho kho báo cáo mới.
- Ảnh fixture chỉ giữ ở ignored `artifacts/v211/`; không commit hoặc đưa vào release evidence như screenshot dữ liệu thật.
