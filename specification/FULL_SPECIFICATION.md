# DNU-FIC — ĐẶC TẢ HỆ THỐNG HOÀN CHỈNH
Baseline v1.0 | 07/12/2026

Tài liệu tổng hợp từ 6 đặc tả module. Các ảnh là mockup, không phải dữ liệu thật.


---

# 01 — Software Requirements Specification (SRS)
**DNU-FIC Management Workspace | Baseline v1.0 | Trạng thái: đề xuất triển khai**

## 1. Mục tiêu và phạm vi
Một không gian làm việc cho cán bộ quản lý khoa: trả lời “ai đang được phân công gì, ở đâu, bận khi nào, có vượt định mức không, cần xử lý gì?”. Mỗi tác vụ thường xuyên tối đa 1–3 thao tác chính sau khi đăng nhập (không tính nhập nội dung hoặc bước xác nhận bắt buộc). Phạm vi pilot Khoa CNTT; mô hình dữ liệu hỗ trợ nhiều khoa. Không thay thế hệ thống đào tạo, HR hoặc tính lương; không theo dõi vị trí vật lý, không chấm điểm/xếp loại nhân sự tự động.

### 1.1 Định nghĩa
- Giảng viên: nhân sự có định danh ổn định, không đồng nhất với tên hiển thị. Người được phân công môn của khoa không nhất thiết thuộc biên chế khoa.
- Học kỳ: thực thể quản trị theo năm học, lịch tuần đào tạo cấu hình riêng; không đồng nhất với cột F (kỳ trong chương trình học).
- Lớp hành chính khác lớp học phần; lớp học phần có thể có nhiều lớp hành chính, nhiều GV, nhiều giai đoạn phân công.
- Tiết phân công là đơn vị TKB. Giờ đồng hồ, giờ chuẩn dự kiến, giờ chuẩn đã xác nhận, định mức và giới hạn vượt giờ là các đại lượng khác nhau.
- M1 là nhóm cơ hữu 100% theo định nghĩa người dùng yêu cầu; chỉ gán khi có dữ liệu nhân sự được duyệt. CH/TG không đủ để suy ra M1.
- Realtime: phản ánh thay đổi dữ liệu hệ thống; không chứng minh sự hiện diện. Lịch chưa có dữ liệu không có nghĩa là rảnh.

## 2. Vai trò và phạm vi
| Vai trò | Quyền chính | Giới hạn |
|---|---|---|
| Quản trị kỹ thuật | Cấu hình, tài khoản, backup, vận hành | Không mặc định đọc nhận xét kín |
| Cán bộ đào tạo | Import, lập/đề xuất thay đổi lịch, xử lý lỗi | Chỉ scope khoa được giao |
| Trưởng bộ môn | Xem đội ngũ, đề xuất phân công, nhận xét | Trong bộ môn; không tự chốt cấp khoa |
| Ban lãnh đạo khoa | Dashboard, duyệt phân công, định mức theo quyền, nhận xét/chốt | Trong khoa; kiểm soát phân quyền chi tiết |
| Giảng viên | Xem hồ sơ/lịch/giờ cá nhân, bổ sung minh chứng, tự đánh giá, xác nhận buổi | Không đọc hồ sơ đánh giá người khác |
| QA khảo sát | Quản lý đợt khảo sát và thống kê | Không lộ danh tính phản hồi cho lãnh đạo/GV |
| Sinh viên (P1) | Gửi khảo sát được cấp quyền | Chỉ lớp và GV hợp lệ, mỗi lượt theo chính sách |
| Kiểm toán viên | Đọc audit được cấp quyền | Không chỉnh sửa |

RBAC kết hợp scope khoa/bộ môn/đối tượng và quyền hành động. Phân quyền cấp record trong backend; quyền export riêng. Không mặc định cho admin kỹ thuật quyền đọc phản hồi nhạy cảm. Ủy quyền có thời hạn, audit. Quyền nhiều khoa phải khai báo rõ.

## 3. Điều hướng chuẩn
6 menu: Tổng quan; Giảng viên; Lịch & Điều phối; Giờ giảng & Định mức; Khảo sát & Đánh giá; Báo cáo. Cài đặt & Nguồn dữ liệu là nhóm tiện ích theo quyền. 5 tab hồ sơ: Tổng quan, Lịch & Công tác, Giờ giảng, Khảo sát, Đánh giá & Nhận xét. Bộ chọn học kỳ, khoa, tuần nằm ở header; tìm kiếm toàn cục. Không tách M1/cảnh báo thành menu chính riêng.

## 4. Yêu cầu chức năng (FR)
P0: MVP; P1: hoàn thiện V1; P2: tùy chọn sau V1. Mọi thay đổi ghi audit và yêu cầu quyền hợp lệ.

| ID | Ưu tiên | Yêu cầu | Tiêu chí nghiệm thu |
|---|---|---|---|
| FR-01 | P0 | Học kỳ và tuần đào tạo | Tạo học kỳ; timezone Asia/Ho_Chi_Minh; ngày đầu/cuối, tuần học, nghỉ/bù; chuyển kỳ không ghi đè dữ liệu |
| FR-02 | P0 | Hồ sơ giảng viên | Tìm tên có/không dấu, mã; hiển thị trùng tên riêng; hồ sơ chưa định danh vào hàng chờ |
| FR-03 | P0 | Phân loại theo kỳ | M1, cơ hữu khác, thỉnh giảng, chưa xác minh; lịch sử hiệu lực và minh chứng |
| FR-04 | P0 | Import TKB | Đọc sheet chính gồm dòng ẩn; kiểm tra sheet K20 riêng; xem diff, duyệt, idempotency, rollback có kiểm soát |
| FR-05 | P0 | Lịch tuần | Ma trận hàng GV, cột ngày/ca; lọc theo GV, phòng, lớp; click mở chi tiết; thay đổi tuần/học kỳ |
| FR-06 | P0 | Lịch cá nhân | Xem lớp, môn, phòng, ngày, ca/tiết, số tiết, nguồn, trạng thái; phân biệt kế hoạch/xác nhận |
| FR-07 | P0 | Xung đột lịch | Phát hiện trùng GV, lớp, phòng; nếu thiếu thời gian ghi nguy cơ thay vì kết luận chắc chắn |
| FR-08 | P0 | Định mức | Quản lý chính sách phiên bản hóa, giảm trừ, quy đổi; chưa thiết lập => null, không báo thiếu/vượt giả |
| FR-09 | P0 | Bảng giờ giảng | Tiết phân công, tiết đã xác nhận, giờ chuẩn dự kiến/thực hiện, định mức, chênh lệch, lọc M1 |
| FR-10 | P0 | Dashboard | 4 KPI, công việc cần xử lý, biểu đồ tuần, lịch hôm nay, tìm kiếm; click KPI mở danh sách đúng filter |
| FR-11 | P0 | Live updates | Dữ liệu thay đổi sau commit cập nhật view liên quan; kết nối mất hiển thị stale; đồng bộ lại |
| FR-12 | P0 | Lịch công tác | Họp/công tác/nghỉ phép; khai báo và duyệt; loại thông tin riêng tư chỉ hiện busy theo quyền |
| FR-13 | P0 | Xác nhận buổi dạy | Scheduled/completed/cancelled/rescheduled; có bằng chứng, người duyệt và thời điểm; không tự hoàn thành theo đồng hồ |
| FR-14 | P1 | Phân công thêm lớp | Kiểm tra chuyên môn, thời gian, định mức/giới hạn; dự báo sau phân công; duyệt lại khi có thay đổi cạnh tranh |
| FR-15 | P1 | Quản lý khảo sát | Đợt khảo sát theo kỳ, lớp, GV; câu hỏi/version, mở/đóng, mẫu hợp lệ, tỷ lệ phản hồi |
| FR-16 | P1 | Kết quả khảo sát | Điểm theo tiêu chí, phân bố, số mẫu/tỷ lệ; ngưỡng ẩn nhóm nhỏ; không xếp hạng cá nhân mặc định |
| FR-17 | P1 | Nhận xét theo kỳ | Một hồ sơ đánh giá gồm tự đánh giá, nhận xét bộ môn/lãnh đạo, minh chứng, cải thiện |
| FR-18 | P1 | Phê duyệt đánh giá | Lưu nháp, gửi, trả bổ sung, duyệt/chốt, sửa đổi bằng phiên bản mới; người có thẩm quyền duyệt |
| FR-19 | P1 | Báo cáo | Excel/CSV/PDF theo bộ lọc và thời điểm dữ liệu, kèm đơn vị, policy version, nguồn; không export trường nhạy cảm ngoài quyền |
| FR-20 | P0 | Bảo mật và audit | Kiểm tra API, record, export; audit append-only logic, truy vết import, phân công, policy, review |
| FR-21 | P1 | So sánh học kỳ | Cùng chỉ số/đơn vị, cảnh báo thay đổi policy hoặc mẫu khảo sát; không so sánh sai mẫu |
| FR-22 | P2 | Tích hợp ngoài | Calendar free/busy và API đào tạo có quyền; read-only mặc định; incremental sync và freshness |

## 5. Luồng nghiệp vụ chủ đạo
### UC-01 Tra cứu giảng viên (FR-02/03/06/09/16/17)
Người quản lý nhập tên/mã từ bất kỳ trang nào → kết quả phân biệt mã/khoa → mở Quick Profile side panel. Hiện nhóm nhân sự, tổng tiết kỳ, giờ chuẩn/định mức (nếu đủ), lịch hôm nay, lịch tiếp theo, trạng thái dữ liệu và nút mở 5 tab. Không rời ngữ cảnh hiện tại khi xem nhanh. Không tìm thấy: cho gợi ý tìm không dấu, bỏ bộ lọc; không tự tạo hồ sơ. Scope không được phép: không lộ tên hoặc số đếm.

### UC-02 Tìm khung giờ họp/phân công (FR-05/07/12/14)
Chọn khoảng ngày/ca, lọc đối tượng M1 hoặc toàn khoa → ma trận hiển thị booked, unavailable, no-record/unknown, available-confirmed → chọn GV và xem chi tiết. Hệ thống chỉ nói “có thể tiếp nhận” nếu không xung đột và điều kiện khả dụng đã được xác minh. Khi đề xuất phân công, kiểm tra lại trước commit, hiển thị warning/hard block tùy chính sách; ghi người duyệt và lý do override hợp lệ. Không tự phân công.

### UC-03 Kiểm tra giờ (FR-08/09/10)
Chọn kỳ → nhấn KPI thiếu/vượt dự kiến → bảng đã lọc → click GV → chi tiết từng phân công/hoạt động và phép quy đổi → xử lý bằng điều chỉnh phân công hoặc policy đúng thẩm quyền. Phải phân biệt vượt định mức với vi phạm trần cho phép. Nếu chính sách năm học nhưng chưa có quy tắc kỳ, chỉ kết luận ở phạm vi năm học hoặc chưa xác định.

### UC-04 Import/cập nhật TKB (FR-04/20)
Upload → phân tích staging → xác minh mapping/học kỳ → phân loại thêm/sửa/trùng/thiếu → xử lý lỗi blocking → duyệt → transaction publish → rebuild projection → realtime. Nếu file chỉ là trích đoạn không được suy ra việc hủy các dòng vắng mặt. Dữ liệu xác nhận và chỉnh sửa thủ công không bị ghi đè âm thầm. Rollback tạo phiên bản bù trừ sau khi xem ảnh hưởng.

### UC-05 Xác nhận thực hiện (FR-13)
Giảng viên/cán bộ có quyền chọn buổi scheduled → xác nhận đã thực hiện (hoặc hủy/đổi lịch) → cung cấp số tiết thực, bằng chứng theo policy → duyệt nếu cần → ledger giờ chuẩn và dashboard cập nhật. Đổi lịch liên kết event cũ/mới; không đếm cả hai. Quá giờ kết thúc chưa xác nhận => quá hạn xác nhận, không tự tính đã dạy.

### UC-06 Đánh giá theo kỳ (FR-15–18)
Chọn kỳ → tổng hợp minh chứng và kết quả khảo sát đủ điều kiện → GV tự đánh giá → bộ môn nhận xét (nếu cấu hình) → lãnh đạo nhận xét → phê duyệt → khóa bản chính thức. Có quyền phản hồi/bổ sung theo quy chế; chỉnh sửa sau chốt tạo revision. Không ghi điểm khảo sát thiếu thành 0. Không tự động kết luận xếp loại dựa trên giờ giảng.

### UC-07 Báo cáo (FR-19/21)
Chọn loại, kỳ/phạm vi, trạng thái dữ liệu → preview → export đã kiểm soát quyền. File có ngày tạo, phiên bản dữ liệu/policy, tổng hợp và chú thích dữ liệu thiếu. Báo cáo lịch sử có snapshot/revision để tái lập kết quả.

## 6. Quy tắc nghiệp vụ
- BR-01: Bảo toàn raw provenance theo batch/sheet/row; không dùng TT, tên hoặc tên lớp đơn lẻ làm khóa xuyên kỳ.
- BR-02: CH/TG là thuộc tính nguồn; nhóm nhân sự theo kỳ có effective_from/to, nguồn xác nhận; chưa biết => unknown.
- BR-03: Giờ chuẩn dự kiến = tổng giờ quy đổi các hoạt động được phê duyệt theo kế hoạch; thực hiện = tổng ledger đã xác nhận. Dự báo cuối kỳ = đã xác nhận + phần dự kiến còn lại chưa xác nhận, loại hủy/trùng/superseded; tránh đếm hai lần.
- BR-04: D_adj = D_base − reduction hợp lệ; đơn vị, phạm vi, điều kiện, làm tròn, trần được cấu hình/version; không tự chia định mức năm cho hai kỳ; không clamp âm âm thầm. D_adj = 0 là trường hợp đặc biệt, tỷ lệ null.
- BR-05: Chênh lệch = giờ chuẩn dự kiến − định mức điều chỉnh; hiển thị thiếu/đủ/vượt theo epsilon cấu hình. Vượt định mức không đồng nghĩa vi phạm trần. Thiếu giữa kỳ không đồng nghĩa không hoàn thành.
- BR-06: Time intervals nửa mở [start,end); overlap khi startA < endB và startB < endA. Nếu chỉ biết ca, phát hiện potential conflict; cần xử lý team-teaching/cohort/group, phòng chung được phê duyệt.
- BR-07: Chỉ hiện “đang dạy theo lịch” khi thời gian hiện tại nằm trong lịch đủ chính xác; trạng thái thực tế cần xác nhận. Nếu ca không có giờ chỉ hiện “có lịch trong buổi”. Ô trống không đồng nghĩa rảnh.
- BR-08: Không tự phân loại LT/TH chỉ từ AI. Đọc M/N, O, AJ–AU, cấu hình nghiệp vụ; dữ liệu không đủ => unknown/mixed, yêu cầu xác minh.
- BR-09: Khảo sát dùng mẫu câu hỏi/version và ngưỡng công bố; xác định rõ mẫu hợp lệ, mẫu mời, missing và phương pháp tổng hợp; feedback riêng tư, không công bố nhóm nhỏ.
- BR-10: Lịch sử học kỳ không ghi đè; trạng thái, chính sách, đánh giá có hiệu lực và lưu phiên bản.

## 7. Yêu cầu phi chức năng (NFR)
- NFR-01: Giao diện tiếng Việt; hỗ trợ bàn phím, focus, tooltip, tương phản mục tiêu WCAG 2.2 AA; không chỉ dựa màu. Desktop 1440/1920, tablet đọc được, mobile tra cứu nhanh.
- NFR-02: Mục tiêu pilot (chưa benchmark): API đọc p95 ≤ 500 ms, tìm kiếm p95 ≤ 750 ms, dashboard p95 ≤ 1,5 s, update nội bộ p95 ≤ 3 s sau commit trên môi trường thử tải 50 người dùng đồng thời. Chốt tải thật trước production.
- NFR-03: Dữ liệu nhất quán sau commit; cập nhật có version; thời điểm và trạng thái đồng bộ rõ ràng. Không dùng số giả làm dữ liệu production.
- NFR-04: TLS, OIDC/SSO hoặc xác thực nội bộ an toàn, RBAC record-level, log redaction, không ghi token/PII; encryption at rest theo hạ tầng, secret manager, backup được kiểm tra.
- NFR-05: Mục tiêu pilot RPO ≤24h, RTO ≤4h, cần xác nhận bằng restore drill; audit và retention theo chính sách trường.
- NFR-06: Mã nguồn có typing, lint, migration, unit/integration/E2E, ADR và hướng dẫn triển khai; các phép tính có golden fixtures.

## 8. Ngoài phạm vi V1
Chấm công GPS, giám sát màn hình, tính lương, LMS, quản lý điểm/học phí, tự động xếp loại nhân sự, tối ưu lịch tự động toàn trường, microservice phân tán, ghi dữ liệu vào hệ thống đào tạo ngoài nếu chưa có thỏa thuận.


---

# 02 — UI/UX & Design System
**Mục tiêu: Search First, Action First, One Faculty — One Profile.**

## 1. Chuẩn giao diện
- Desktop-first, 1440×900 và 1920×1080; 12-column grid; sidebar 220–248px thu gọn 64px; header 64px; content padding 24px; gap 16/24px. Trên tablet sidebar drawer, mobile ưu tiên tìm kiếm và lịch dạng agenda.
- Nền #F6F8FB, surface #FFFFFF, border #E2E8F0, navy #12365A, accent thương hiệu #FF6900 (dùng cho điểm nhấn; chữ/nút cần kiểm tra tương phản, dùng cam đậm hơn nếu cần). Text #15243A, muted #59697D. Semantic: success #166534, warning #92400E, danger #B91C1C, info #1D4ED8. Không dùng màu đơn lẻ để biểu đạt trạng thái.
- Font Be Vietnam Pro hoặc Inter với fallback hỗ trợ tiếng Việt; 14px nội dung, 12px metadata, 18px tiêu đề khối, 24px tiêu đề trang, KPI 28–32px. Không nhồi nhiều bảng trong một viewport; whitespace hợp lý. Icon Lucide nhất quán. Logo dùng asset chính thức được cấp quyền, không lấy logo AI.
- Một bộ design tokens chung. Không gradient nặng, 3D, đổ bóng lớn, hình minh họa nhân sự giả trên bản production. Chỉ dùng initials khi không có avatar chính thức.
- Global context: năm học, học kỳ, phạm vi khoa/bộ môn, tuần (khi liên quan); lưu URL query, đồng bộ khi đổi route. Hiện breadcrumb và freshness: “Theo TKB — cập nhật …”, “Đã xác nhận”, “Mất kết nối — dữ liệu lúc …”. Không dùng nhãn LIVE nếu nguồn không live.

## 2. Bản đồ điều hướng
| Route | Menu | Nội dung |
|---|---|---|
| /dashboard | Tổng quan | KPI, việc cần xử lý, lịch hôm nay, biểu đồ tuần |
| /faculty | Giảng viên | Danh bạ, filter M1, side panel |
| /faculty/:id?tab=overview | Hồ sơ (không thêm menu) | 5 tab trong cùng route |
| /schedule | Lịch & Điều phối | Lịch tuần, danh sách phân công, lịch công tác, xung đột |
| /workload | Giờ giảng & Định mức | Bảng điều hành, dự báo, chi tiết ledger |
| /quality | Khảo sát & Đánh giá | Hai tab Khảo sát / Đánh giá theo kỳ |
| /reports | Báo cáo | Danh sách mẫu, preview/export, lịch sử |
| /settings | Cài đặt & Nguồn dữ liệu | Tabs học kỳ, danh mục, định mức, import, phân quyền, audit |

Mở menu theo quyền. Không xây route riêng cho mọi KPI; click dẫn đến trang gốc có query filter. Alert bell mở drawer công việc, không thêm menu chính. Giữ back/forward và filter URL; bookmark được màn hình đã lọc. Không nhồi cùng KPI lặp ở các trang.

## 3. Thành phần dùng chung
GlobalSearch (Ctrl/Cmd+K; tìm không dấu, gợi ý mã, khoa, môn, lớp/phòng; giới hạn scope); SemesterContext; WeekPicker (prev/next/today); KPIButton; FreshnessIndicator; FilterBar; DataTable (server pagination, sort, column visibility, sticky header, search debounce, clear filters); DetailDrawer (420–480px); StatusChip; EmptyState; ErrorState; Skeleton; ConfirmDialog; ExportDialog; SourceRecordLink; ChartPanel (tooltip, đơn vị, dữ liệu rỗng, mô tả text, bảng thay thế); AuditTimeline.

Mỗi component có loading, empty, error, stale, forbidden; dữ liệu null dùng “Chưa có dữ liệu/Chưa thiết lập”, không dùng 0. Keyboard focus visible, escape đóng drawer, focus trả về nút mở; chart có text/table accessible. Nút lưu disabled khi invalid; chống double-submit; hiển thị lỗi validation tiếng Việt và retry. Không bỏ confirm cho thao tác phê duyệt hoặc thay đổi không thể hoàn tác.

## 4. Đặc tả màn hình
### UI-01 Dashboard — 1 màn hình định hướng (FR-10/11)
![Tham chiếu Dashboard](images/01-dashboard.png)
Header: Tổng quan khoa, học kỳ/tuần, tìm kiếm, tình trạng đồng bộ. Hàng 4 KPI: số GV có phân công kỳ, M1 đã xác minh, số tiết kế hoạch tuần, số việc chưa xử lý. Click KPI chuyển sang danh sách lọc. KPI phân loại M1 ghi rõ mẫu số/unknown. Nội dung: trái 7/12 công việc cần xử lý (xung đột, vượt dự kiến, import chưa duyệt, đánh giá quá hạn); phải 5/12 lịch hôm nay; bên dưới biểu đồ cột kế hoạch vs đã xác nhận theo tuần, đường lũy kế tùy toggle, một heatmap ca/ngày nhỏ nếu cần. Dữ liệu actual tương lai hoặc chưa xác nhận là null/unknown chứ không tự điền 0. Không hiển thị bảng dài toàn bộ GV tại trang chủ.

### UI-02 Danh mục giảng viên (FR-02/03/09)
![Tham chiếu Directory](images/02-faculty-directory.png)
Search nổi bật; filter chip M1 / Cơ hữu khác / Thỉnh giảng / Chưa xác minh; bộ môn, chuyên môn, định mức. Bảng: tên + mã, khoa chủ quản, nhóm kỳ, số tiết phân công, định mức/giờ chuẩn dự kiến, chênh lệch, lịch hôm nay, hành động. Cột có quyền tùy vai trò; click hàng mở drawer tóm tắt với lịch tiếp theo và nút Xem hồ sơ. Không mặc định rank nhân sự. Nếu có trùng tên phải hiện mã và trạng thái định danh. Filter M1 chỉ lấy trạng thái verified.

### UI-03 Faculty 360° (FR-02/06/09/16/17)
![Tham chiếu hồ sơ](images/03-faculty-profile.png)
Header nhỏ: initials/ảnh thật được phép, tên, mã, khoa, nhóm nhân sự, học kỳ. 4 KPI: tiết phân công, giờ chuẩn đã xác nhận, dự kiến/định mức, lớp học phần. 5 tab duy nhất:
1. Tổng quan: lịch hôm nay và buổi tiếp theo, tổng giờ, môn/lớp, trạng thái xác minh, tóm tắt khảo sát/đánh giá nếu được phép.
2. Lịch & Công tác: week calendar, agenda list, chuyển tuần/ngày, nguồn event, chi tiết phòng/ca/lớp; đăng ký lịch bận, xác nhận theo quyền.
3. Giờ giảng: bảng phân công và ledger, đơn vị rõ; quy đổi theo từng hoạt động; source row; bar chart theo tuần; export cá nhân.
4. Khảo sát: bộ lọc kỳ/lớp/GV, số mẫu hợp lệ, tỷ lệ phản hồi, horizontal bar tiêu chí thang 1–5 và phân bố; ẩn dữ liệu nhóm nhỏ, text feedback chỉ theo quyền.
5. Đánh giá & Nhận xét: trạng thái workflow, minh chứng, từng nhận xét có tác giả/vai trò/thời gian, revision; form nhận xét và kế hoạch cải thiện; không mặc định 5 sao hay xếp loại.

### UI-04 Lịch & Điều phối (FR-05/06/07/12/14)
![Tham chiếu lịch tuần](images/04-weekly-planner.png)
![Tham chiếu ma trận nguồn lực](images/08-resource-matrix.png)
View mặc định Resource Matrix: hàng = GV, cột = 7 ngày, mỗi ô chia Sáng/Chiều/Tối theo policy; sticky tên GV và tổng tiết tuần; không hiện giờ chính xác nếu thiếu period mapping. Có view day/week/month và theo phòng/lớp (theo quyền). Event block: mã môn, lớp, phòng, số tiết và trạng thái; icon cho lịch bận, họp, nghỉ, potential conflict. Drawer hiển thị provenance, diễn giải và nút đề xuất sửa/đổi lịch. Click khung ngày để xem những ai có lịch/busy/unknown/available-confirmed. Heatmap dùng số buổi hoặc số GV đồng thời, chú giải rõ. Bảng phân công là tab thứ hai trong trang lịch, không menu riêng:
![Tham chiếu phân công](images/07-assignments.png)
Drawer phân công mới: chọn học phần/lớp/giai đoạn → chọn GV → preflight xung đột + định mức → xem diff → duyệt theo quyền. Không kéo-thả ghi trực tiếp vào lịch chính thức; chỉ tạo proposal.

### UI-05 Giờ giảng & Định mức (FR-08/09)
![Tham chiếu workload](images/05-workload.png)
3–4 KPI có filter: dự kiến thiếu, đủ, vượt, chưa đủ dữ liệu. Bảng điều hành làm trung tâm: tên, nhóm, định mức điều chỉnh, tiết phân công, giờ chuẩn thực hiện, giờ dự kiến, chênh lệch, cảnh báo trần. Filter policy/nhóm; sắp xếp chênh lệch; click chi tiết nguồn. Biểu đồ horizontal stacked/bullet: đã xác nhận, còn theo kế hoạch, phần dự kiến vượt, target marker riêng từng GV; nếu thực hiện đã vượt, không vẽ đoạn âm. Đường lũy kế theo tuần có target tham chiếu tùy chọn, ghi rõ nếu phân bổ tuyến tính chỉ tham khảo. Không đồng nhất phần trăm giờ với xếp loại hiệu suất.

### UI-06 Khảo sát & Đánh giá (FR-15–18)
![Tham chiếu quality](images/06-quality.png)
Tab Khảo sát: campaign list, số lớp/GV, tỷ lệ phản hồi, trạng thái mở/đóng; drilldown câu hỏi/tiêu chí, số mẫu, độ phủ; ẩn nhóm nhỏ. Tab Đánh giá: bảng người cần xử lý, trạng thái tự đánh giá / bộ môn / lãnh đạo / phê duyệt; mở drawer rộng hoặc trang hồ sơ theo quyền. Màn hình đánh giá chia 2 cột: trái minh chứng, giờ giảng, khảo sát; phải nhận xét, điểm mạnh, hạn chế, kế hoạch cải thiện, xếp loại theo policy đã duyệt. Nút lưu nháp / gửi / trả bổ sung / phê duyệt theo trạng thái; không dùng số sao tự chấm. Hiện revision và audit, không overwrite nhận xét đã chốt.

### UI-07 Báo cáo (FR-19/21)
![Tham chiếu báo cáo](images/09-reports-alerts.png)
Mẫu: phân công kỳ, lịch tuần, M1, định mức, tiến độ đánh giá, khảo sát tổng hợp, xung đột. Chọn phạm vi/kỳ, preview bảng, export theo quyền; các report lớn async trong app có trạng thái và thông báo. Không lặp dashboard: chỉ tóm tắt cho báo cáo được chọn. So sánh kỳ với đơn vị/policy tương thích.

### UI-08 Cài đặt & Nguồn dữ liệu (FR-01/03/04/08/20)
Wizard nhập dữ liệu: 1 upload & chọn học kỳ; 2 mapping và thống kê; 3 diff và lỗi; 4 preview và duyệt. Hiện số dòng raw, hợp lệ, quarantine, trùng, thêm/sửa/hủy đề xuất, sheet phụ. Lỗi có row link và trường; export lỗi đã redact. Cấu hình học kỳ/lịch nghỉ, khung tiết, danh mục M1, policy quy đổi, workflow, quyền. Không bật publish khi còn lỗi blocking; dùng role approval riêng. Tab audit chỉ có theo quyền.

## 5. Biểu đồ và định nghĩa KPI
| Chart | Đơn vị | Nguồn | Tương tác |
|---|---|---|---|
| Weekly columns | Tiết | schedule_events effective và confirmations | Chọn tuần, mở danh sách |
| Cumulative line | Giờ chuẩn hoặc tiết, không trộn | ledger + forecast | toggle kỳ/nhóm; null nếu thiếu policy |
| Teaching heatmap | Buổi hoặc GV đồng thời | events, nhóm theo ngày/ca | click ô mở lịch |
| Workload bullet | Giờ chuẩn | ledger + policy | click tên mở hồ sơ |
| M1 composition | Người duy nhất | employment profile verified | filter theo nhóm, gồm unknown |
| Survey horizontal bars | Điểm 1–5 + n | response aggregate | drilldown đủ mẫu |
| Evaluation progress | Hồ sơ | review state | click trạng thái |

## 6. Quy tắc QA giao diện
Đánh giá thủ công tại 1440×900, 1920×1080, 1024×768 và mobile; Playwright screenshot kiểm chứng keyboard, loading, empty, error, permission, stale, long names, 200+ rows, dates, Vietnamese fonts. Không crop chữ/phòng. Kiểm tra 5 tác vụ: tìm GV, lịch hôm nay, vượt giờ, lọc M1, nhận xét cuối kỳ; ít thao tác chính và người dùng hiểu đơn vị. Các ảnh cũ có menu/năm học/nhãn live/giờ/định mức không nhất quán; chỉ dùng làm tham chiếu layout. Chuẩn đích là văn bản này, không pixel-copy mockup.


---

# 03 — Kiến trúc, dữ liệu, API và realtime
## 1. Architecture Decision Record (ADR đề xuất)
Modular monolith: Next.js/TypeScript frontend, FastAPI/Python backend, PostgreSQL, SQLAlchemy/Alembic, SSE, background worker xử lý import/projection/export. Redis chỉ thêm khi benchmark yêu cầu multi-instance distribution/cache. Docker Compose pilot; reverse proxy TLS; object storage hoặc storage volume private cho minh chứng, upload và báo cáo. Không ghép vào LabOps, chỉ dùng hạ tầng triển khai/giám sát chung. Không chia microservice nếu chưa có nhu cầu vận hành.

```mermaid
flowchart TD
  U[Manager / Lecturer / QA] --> W[Next.js Web]
  W --> API[FastAPI domain modules]
  API --> DB[(PostgreSQL)]
  X[Excel / authorized external API] --> ST[Staging & validation]
  ST --> API
  DB --> O[Transactional outbox]
  O --> WK[Worker: projections/conflicts/exports]
  WK --> DB
  DB --> SSE[SSE authorized events]
  SSE --> W
  API --> OS[Private file storage]
```

Frontend baseline ứng viên: https://github.com/Kiranism/next-shadcn-dashboard-starter ; charts https://github.com/apache/echarts ; calendar https://github.com/vkurko/calendar ; table https://github.com/TanStack/table ; tham khảo analytics https://github.com/tremorlabs/template-dashboard-oss. Chỉ chọn sau khi clone/build, xem license và dependencies tại pinned commit, kiểm tra tích hợp/resource timeline, accessibility. Không ghép nguyên các repo hoặc coi template auth đủ an toàn. Fallback calendar: CSS grid/TanStack Virtual tự xây ma trận Sáng/Chiều/Tối nếu thư viện không phù hợp. Tham khảo nghiệp vụ https://github.com/frappe/hrms , https://github.com/frappe/education , https://github.com/UniTime/unitime (không copy mã nếu license không phù hợp). Chưa kiểm thử trực tiếp các repo trong bộ đặc tả này.

## 2. Repository đề xuất
```text
dnu-fic/
  apps/web/src/{app,components,features,lib}/
  apps/api/app/{auth,faculty,semesters,imports,schedules,workload,surveys,evaluations,reports,alerts,realtime}/
  apps/api/{migrations,tests}/
  packages/{api-client,ui,config}/
  infra/{compose,proxy,monitoring,backup}/
  tests/{e2e,fixtures,performance}/
  docs/{adr,runbooks,qa,evidence}/
  .env.example
  compose.yml
  README.md
```
Mỗi module tách router/service/repository/domain schemas; không cho UI gọi DB trực tiếp. OpenAPI sinh typed API client. Domain service là nơi duy nhất tính workload và trạng thái; frontend chỉ render. Lockfile, reproducible dev setup, CI lint/typecheck/tests/build/migration. Version pin theo audit; không hardcode secret.

## 3. Data model (logical schema)
PK UUID, thời điểm UTC timestamptz; local academic date lưu date, timezone Asia/Ho_Chi_Minh; decimal numeric(12,4) cho giờ chuẩn và hệ số; integer cho tiết. FK, check, unique và index theo scope. Các bảng nghiệp vụ có created_at, updated_at, version, actor nếu cần. Các record lịch sử không hard-delete mặc định. Tenant/school scope rõ ràng nếu mở rộng.

| Table | Các cột chính (ngoài id) | Ràng buộc chính |
|---|---|---|
| departments | code, name | unique code |
| academic_units | department_id, code, name | unique dept/code |
| lecturers | employee_code nullable, full_name, search_name, degree, verified_status | unique employee_code non-null; không unique tên |
| lecturer_identifiers | lecturer_id, source_system, external_code | unique source/code |
| lecturer_affiliations | lecturer_id, department_id, unit_id, valid_from/to, verified_by | không suy khoa từ môn; hiệu lực |
| academic_years | code, start_date, end_date | valid dates |
| semesters | academic_year_id, code, start_date, end_date, status | unique year/code; dates ordered |
| academic_weeks | semester_id, week_no, start_date, end_date | unique semester/week; nonoverlap |
| academic_calendar_exceptions | semester_id, date, type, notes, approved_by | nghỉ/bù; không suy diễn |
| period_slots | calendar_id, code, session, start_time, end_time | valid time range; versioned mapping |
| employment_categories | code, label, fte_required nullable | M1 only verified |
| lecturer_semester_profiles | lecturer_id, semester_id, category_id, fte, source, verified_by, effective_from/to | versioned nonoverlap; unknown allowed |
| courses | code, name, managing_department_id | unique source/code |
| academic_classes | code, cohort, program | stable code scoped to school |
| course_sections | semester_id, course_id, external_section_key, group, status | unique semester/source/key; unresolved mapping quarantine |
| section_classes | section_id, academic_class_id | unique pair |
| rooms | building_code, room_code, type, capacity | unique building/room |
| teaching_assignments | section_id, lecturer_id nullable, import_batch_id, assigned_periods, activity_type, effective_from/to, status, revision | source lineage; unassigned allowed but not faculty workload |
| schedule_rules | assignment_id, weekday, session, periods_per_session, start_date, end_date, phase, source_week_start/end | valid bounds; missing fields flagged |
| schedule_events | assignment_id, rule_id, local_date, start_at nullable, end_at nullable, session, room_id, planned_periods, status, supersedes_id nullable | stable occurrence key; no double count replacements |
| event_confirmations | event_id, actual_periods, evidence_id, state, confirmed_by, approved_at, revision | one effective approved version |
| calendar_events | lecturer_id, start_at, end_at, type, visibility, state, source_ref | interval valid; privacy scope |
| availability_declarations | lecturer_id, start_at, end_at, state, source | explicit availability only |
| workload_policies | name, scope_type, effective dates, unit, status, version, config_json | approved version immutable |
| workload_targets | lecturer_semester_profile_id, policy_id, scope, base_hours, reduction_hours, effective_target, approval_state | nonnegative; annual targets not duplicated per term |
| workload_entries | lecturer_id, semester_id, activity_ref, activity_type, quantity, factor, standard_hours, policy_version, status, source_revision | unique effective source/activity/version; ledger adjustments/reversals |
| schedule_conflicts | type, left_ref, right_ref, confidence, severity, state, resolution | canonical pair unique per version |
| alerts | scope, entity_ref, kind, severity, fingerprint, state, assignee, due_at, version | dedup active fingerprint |
| survey_campaigns | semester_id, template_version, open_at, close_at, status, publication_threshold | immutable active version |
| survey_targets | campaign_id, section_id, lecturer_id, eligible_count | unique campaign/section/lecturer |
| survey_questions | template_version, code, group, scale, weight, required | validated version |
| survey_eligibility | target_id, opaque_token_hash, used_at | token one-use, protected separately |
| survey_responses | target_id, anonymous_response_id, submitted_at, valid_state | no student identity in analytics table |
| survey_answers | response_id, question_id, numeric_value nullable, text_value nullable | unique response/question; scale validation |
| evaluations | lecturer_id, semester_id, rubric_version, workflow_state, active_revision | unique lecturer/semester/type |
| evaluation_revisions | evaluation_id, revision_no, summary, proposed_rating, approved_by, approved_at | unique evaluation/version; immutable approved |
| evaluation_comments | evaluation_revision_id, author_id, role, visibility, text, created_at | append-only approved review |
| evaluation_evidence | revision_id, evidence_type, private_file_id, source_ref | authorized link, retention |
| improvement_plans | evaluation_id, objective, due_date, indicator, owner, state | versioned updates |
| files | storage_key, sha256, content_type, size, scope, retention | private paths; safe mime |
| import_batches | semester_id, source, file_hash, mapping_version, mode, state, uploaded_by, approved_by | unique scope/hash/mapping/mode or explicit reprocess revision |
| import_rows | batch_id, sheet, row_no, fingerprint, redacted_payload, status, error_codes | unique batch/sheet/row |
| import_lineage | import_row_id, target_type, target_id, version | traceability |
| users/roles/permissions/user_scopes | external_subject, scope, role grants | least privilege; separate action scopes |
| audit_logs | actor_id, action, entity_type/id, scope, redacted_before/after, request_id, occurred_at | append-only, protected access |
| outbox_events | event_id, aggregate_type/id, aggregate_version, scope, type, payload_minimal, occurred_at, published_at | transaction atomic; idempotent worker |
| projection_checkpoints | projection, scope, source_version, updated_at | freshness |

Indexes: lecturer search normalized accentless + trigram/appropriate index (review extension availability); schedules(semester_id via assignment, local_date, lecturer/room via indexed join/projection); calendar_events range; workload lecturer/semester/status; import hash; alerts state/scope; audit time/scope. Design migration after checking actual query plans. Avoid circular foreign keys; supersedes chain must acyclic. Exclusion constraints only for events that truly cannot overlap; potential overlaps stored for reconciliation, no silent drop.

## 4. Calculation contracts
Inputs approved workload target, factor rules, event/confirmation states, source versions. Missing policy/factor/coverage => nullable standard hours + reason_codes. Show known partial subtotal separately, never pretend complete. Forecast only count remaining scheduled occurrences not already confirmed, cancelled, or superseded. Corrections use ledger reversal/superseding effective revision. Policy scope annual/semester explicitly stored; compare only same scope/unit and effective policy. Target and cap separate. No `SUM(O)*factor` blindly if mixed LT/TH. Use decimal, deterministic rounding only per policy. Audit breakdown includes every source id and policy version.

## 5. REST API contract proposal
Prefix `/api/v1`; authentication via secure server-side session/OIDC or approved internal auth. ISO 8601 timestamps, local dates YYYY-MM-DD, UTC timestamps, decimal as string in wire contract. Error envelope `{code, message, details, request_id}`; 400 invalid input, 401 unauth, 403 forbidden, 404 scope-safe not found, 409 concurrent change, 422 invalid domain data, 429 rate limit, 503 dependency unavailable. Pagination cursor or stable page/page_size (max 100); stable sort tiebreak by id. All mutating endpoints use expected_version / If-Match, idempotency key when appropriate and audit. Responses never expose raw PII.

| Method & path | Chức năng |
|---|---|
| GET /context | user roles, authorized scopes, current semester/week |
| GET /semesters; POST /semesters | list/create authorized semester |
| GET /semesters/{id}/weeks | academic week mappings |
| GET /search?q=&semester_id=&scope_id= | global search authorized entities |
| GET /faculty?semester_id=&category=&workload_status=&q= | directory |
| GET /faculty/{id}?semester_id= | quick profile, freshness |
| GET /faculty/{id}/schedule?from=&to= | personal schedule |
| GET /faculty/{id}/workload?semester_id= | ledger/summary |
| PATCH /faculty/{id}/semester-profile | verified classification with evidence |
| GET /dashboard?semester_id=&week_id=&scope_id= | KPI, week series, tasks, freshness |
| GET /schedule/events?semester_id=&from=&to=&resource_type=&resource_id= | resource calendar |
| GET /schedule/availability?from=&to=&scope_id= | confirmed availability/busy/unknown |
| GET /assignments; POST /assignments/proposals | query/propose changes |
| POST /assignments/proposals/{id}/preflight | conflict and workload check |
| POST /assignments/proposals/{id}/approve | recheck inside transaction, publish |
| POST /schedule/events/{id}/confirmations | propose actual completion |
| POST /confirmations/{id}/approve | effective approved ledger update |
| POST /calendar/events; PATCH /calendar/events/{id} | authorized work calendar |
| GET /conflicts; POST /conflicts/{id}/resolve | issues and decision |
| GET /workload/summary?semester_id=&scope_id= | table with status, decimal values and reasons |
| GET /workload/policies; POST /workload/policies | policy draft/version |
| POST /workload/policies/{id}/approve | version activation |
| POST /imports | multipart upload, staging job |
| GET /imports/{id}; GET /imports/{id}/diff | progress, validation, preview |
| POST /imports/{id}/approve; POST /imports/{id}/rollback-proposals | publish / compensated rollback request |
| GET /surveys/campaigns; POST /surveys/campaigns | configure campaign |
| POST /surveys/targets/{id}/responses | one-use eligibility, validate |
| GET /surveys/results?semester_id=&faculty_id= | suppression enforced server-side |
| GET /evaluations?semester_id=&state= | review inbox |
| GET /evaluations/{id}; PATCH /evaluations/{id}/draft | review, authorized draft |
| POST /evaluations/{id}/transitions | submit/return/approve with reason/version |
| GET /alerts; PATCH /alerts/{id} | acknowledgement, assignee/resolution |
| POST /reports; GET /reports/{id} | export job, scoped secure download |
| GET /audit | privileged redacted audit |
| GET /events/stream | SSE, authorized scope only |

Illustrative workload response (not actual personnel record):
```json
{"lecturer_id":"demo-id","semester_id":"demo-term","assigned_periods":135,"confirmed_periods":null,"standard_hours_actual":null,"standard_hours_forecast":null,"target_hours":null,"delta_hours":null,"workload_status":"UNKNOWN","reason_codes":["POLICY_MISSING","CONFIRMATION_MISSING"],"data_version":4,"as_of":"2026-12-07T07:00:00Z"}
```
Dashboard uses same metric definitions as table; all KPI drilldowns use identical predicate and data_version. Distinguish unknown and true zero; percent denominator documented. API example values synthetic.

## 6. Realtime design
Write domain record + outbox atomically in DB transaction. Worker consumes with retry/backoff, stable idempotency key and checkpoint; computes affected lecturer/semester/week projections and conflict/alert updates. Publish scope-minimal invalidation events after projection commit (no private comment text). SSE endpoint reauth/scopes at connection and on privilege change; heartbeat ~20s, reconnect with Last-Event-ID, replay within retention or send resync_required, reconnect fetch snapshots. Client TanStack Query invalidates affected keys, not full reload; dedupe by event_id/version; ignore stale versions; show pending and last sync. Poll fallback 30–60s while SSE unavailable, mark stale explicitly. Server clock used for derived “according to schedule”; no completion inferred. Multi-worker concurrency: row locking/advisory scoped lock + uniqueness, outbox retry, DLQ/manual retry, reconciliation job. SSE proxy disable buffering, timeouts tested. Target internal update p95 ≤3s measured from DB commit to browser refresh; external sources report their own last sync, no promise of continuous upstream realtime.

## 7. Security & operational controls
OIDC if available; if local auth, vetted password hashing, reset, session expiry, rate limit, CSRF protection for cookie auth, secure HttpOnly SameSite cookie, TLS. CORS allowlist. Explicit record-level authorization for every query, write, search, aggregate, SSE, export/file download. Do not return aggregate counts revealing inaccessible groups. Survey token/identity separated from response data; retention and publication threshold approved before enabling. Encrypt backup and restricted source storage; mask raw identifiers, do not store unnecessary CCCD/insurance/contract IDs. Upload xlsx only, limit compressed/uncompressed bytes/rows/zip ratios, no external-link/macro/formula execution, validate content, quarantine. Export escape spreadsheet formula injection and sanitize PDF/HTML. File links scoped/expiring, virus scan as applicable. Audit redaction, no token/PII in logs; protect append-only audit permissions and backup. Threat tests: IDOR/BOLA, privilege escalation, CSRF, injection, malicious xlsx, export leakage, SSE cross-scope, concurrent approval, privacy threshold bypass. Dependencies reviewed and locked; SBOM/license report. Monitoring request latency/errors, job lag/outbox backlog, freshness, DB health, failed imports; no personal data as metric labels. Backup/restore staging drill, documented rollback with DB migration strategy; secrets out of Git. Production deployment only after policy and security approval.


---

# 04 — Đặc tả nhập Excel và kiểm chứng dữ liệu gốc
## 1. Source audit đã thực hiện
File: `TKB kỳ 2 2026-2027 (22-11) - Thêm lớp tín chỉ.xlsx` (tên gốc có Unicode tổ hợp). SHA-256: `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`. Kiểm tra trực tiếp cấu trúc OOXML của workbook trong phiên tạo tài liệu, không chỉnh sửa file gốc; không sao chép CCCD, số bảo hiểm, số hợp đồng vào bộ đặc tả.

| Kiểm chứng | Kết quả |
|---|---|
| TKB | 3.878 dòng học phần từ dòng 4–3881; 47 cột A:AU |
| K20 | 47 dòng học phần từ dòng 3–49; dimension có thể kéo đến dòng 2790 do định dạng |
| TKB filter | Cột P = Công nghệ thông tin; Z = Lê Trung Hiếu; 3.865 dòng dữ liệu ẩn, 13 hiển thị |
| TKB dòng 1–2 | Hai tầng header; dòng 3 đánh số cột, không phải học phần |
| K20 dòng 1–2 | Hai tầng header; dữ liệu bắt đầu dòng 3 |
| Khoa quản lý học phần CNTT | 296 dòng TKB; không phải số GV thuộc khoa |
| Tên giảng viên không trống phân biệt | 271 trên sheet TKB; không phải số định danh nhân sự đã xác minh |
| Mã giảng viên trống | 2.130 dòng TKB; không phải tất cả đều lỗi |
| Lê Công Hiếu (tên chính xác) | 14 dòng, 135 tiết kế hoạch, 27 buổi khai triển, 6 lớp học phần, 3 mã môn; CH/TG = Cơ hữu, M1 chưa xác minh |

Sheet `K20` là nguồn phụ cần đối chiếu, không append vào TKB. Không coi tên học kỳ trong filename hoặc cột F là bằng chứng tuyệt đối về học kỳ quản trị; người nhập phải xác nhận. Số dòng chỉ là baseline kiểm thử cho file hash này, không hardcode để xử lý file mới.

## 2. Mapping đầy đủ 47 cột
| Cột | Header nguồn | Đích / xử lý |
|---|---|---|
| A | TT | source_sequence, không làm PK |
| B | KHÓA | cohort |
| C | LỚP | academic_class_code_raw, có thể nhiều lớp |
| D | SĨ SỐ | actual_enrollment nullable |
| E | SĨ SỐ DỰ KIẾN | planned_enrollment nullable |
| F | KỲ | curriculum_term_no raw, không phải semester_id |
| G | NGÀNH | program_raw |
| H | MÃ HỌC PHẦN | course_code |
| I | TÊN HỌC PHẦN | course_name |
| J | NHÓM | group_raw |
| K | TÊN LỚP HỌC PHẦN | section_name_raw, candidate source key scoped kỳ |
| L | TỔNG TC | credits |
| M | LÝ THUYẾT | course_theory_periods, không mặc định assigned LT |
| N | THỰC HÀNH | course_practice_periods, không mặc định assigned TH |
| O | TỔNG SỐ TIẾT | assigned_periods nguồn, validate theo lịch |
| P | KHOA QUẢN LÝ HỌC PHẦN | course_department_raw, khác khoa nhân sự |
| Q | LOẠI PHÒNG | room_type |
| R | GIẢNG ĐƯỜNG | building_raw |
| S | PHÒNG HỌC | room_raw |
| T | ĐỐI TƯỢNG GIẢNG DẠY | teaching_audience_raw |
| U | TIẾT | periods_per_session |
| V | BUỔI THỰC TẾ VÀ THỨ | session_weekday_raw để kiểm tra chéo |
| W | BUỔI THỰC TẾ | session |
| X | THỨ | weekday (2=Mon…7=Sat; CN theo mapping được duyệt) |
| Y | MÃ GIẢNG VIÊN | external_code string, giữ số 0 đầu |
| Z | TÊN GIẢNG VIÊN DỰ KIẾN | lecturer_name_raw, tentative identity |
| AA | HỌC HÀM/HỌC VỊ | degree_raw |
| AB | CHUYÊN MÔN TỐT NGHIỆP | specialization_raw |
| AC | CH/TG | source_employment_type, Cơ hữu/Thỉnh giảng/unknown |
| AD | SỐ HỢP ĐỒNG | bỏ khỏi domain/analytics; nếu cần lưu restricted theo policy |
| AE | SỐ BẢO HIỂM | bỏ khỏi domain/analytics |
| AF | CCCD | bỏ khỏi domain/analytics |
| AG | HÌNH THỨC THI | exam_type_raw |
| AH | THỜI GIAN THI | exam_time_raw, không suy ra lịch dạy |
| AI | HÌNH THỨC HỌC | activity_type_hint_raw |
| AJ | LT - Giai đoạn học | theory_phase_raw |
| AK | LT - Số tuần học | theory_week_count |
| AL | LT - Tuần đầu | theory_week_from |
| AM | LT - Tuần cuối | theory_week_to |
| AN | LT - Thời gian bắt đầu | theory_start_date |
| AO | LT - Thời gian kết thúc | theory_end_date |
| AP | TH - Giai đoạn học | practice_phase_raw |
| AQ | TH - Số tuần học | practice_week_count |
| AR | TH - Tuần đầu | practice_week_from |
| AS | TH - Tuần cuối | practice_week_to |
| AT | TH - Thời gian bắt đầu | practice_start_date |
| AU | TH - Thời gian kết thúc | practice_end_date |

## 3. Pipeline import
1. Upload private; SHA-256, content-type, zip limits, antivirus nếu có; xác định sheet/header bằng mapping version, không giả định active sheet/visible rows. Đọc cell cached values (không chạy formula), cảnh báo formula missing cache. Xác nhận kỳ, phạm vi và mode FULL_SNAPSHOT hoặc PARTIAL_PATCH; mặc định PARTIAL_PATCH khi chưa biết completeness.
2. Parse toàn bộ hàng có dữ liệu, xác định header/row numbering dựa cấu trúc; bỏ dòng trống/format-only; ghi raw_count/header_count/ignored_count; provenance batch/sheet/row/hash; redacted payload loại AD–AF. Giữ file gốc hạn chế quyền và retention được duyệt hoặc xóa sau trích xuất nếu policy yêu cầu.
3. Normalize Unicode NFC, trim/space; lưu raw và normalized; tên tìm không dấu chỉ phục vụ search. Mã string, ngày date/Excel serial hoặc dd/mm/yyyy; reject ngày ambiguous; các trường số hữu hạn/không âm; số 0 có thể là placeholder theo mapping riêng (không biến toàn bộ 0 thành null). Không ghi tên, mã tự tạo thành định danh confirmed. Match mã nguồn trước; mã trống => unresolved hoặc đề xuất match thủ công theo tên + khoa; không auto merge trùng tên. Match phòng theo building+room; giữ alias raw.
4. Validate schema và semantics, đề xuất danh mục môn/lớp; khác tên cùng mã cần xác minh. Row fingerprint dựa các field nghiệp vụ canonical, loại thứ tự và PII. Xác định section candidate theo kỳ + course code + external section name/group; assignment key dựa source stable id nếu có, nếu không canonical candidate (section, lecturer external id, activity/phase, date, weekday/session, room) và diff có review khi key thay đổi. Không dùng duy nhất TT, không merge các dòng tuần xen kẽ. Identical rows được gắn duplicate candidate, không xóa ngầm; các row cùng kỳ/môn/lớp khác GV hoặc date giữ nguyên và so xung đột.
5. Expand lịch: xác định khoảng date theo mỗi phase hợp lệ, chọn ngày có weekday phù hợp trong [start,end] (inclusive), ánh xạ academic week bằng lịch đã duyệt. U là số tiết/buổi; giờ chính xác chỉ sinh khi có period mapping; nếu không dùng date+session. So sánh số occurrences và AK/AQ, tổng tiết với O; nếu cả LT/TH có dữ liệu mà cùng W/X/U nhưng không rõ split thì quarantine hoặc review, không tự nhân đôi O. Nếu không có ngày hoặc ca, lưu assignment planned nhưng unscheduled, không tạo event giả. Ngày nghỉ/bù chỉ áp dụng qua calendar exception được duyệt, giữ cả lịch nguồn và event sửa. Cancel/supersedes không tính trùng. Kiểm tra các overlap lecturer/room/class; team teaching hoặc nhóm lab có exception được duyệt.
6. Diff staging với phiên bản active: exact duplicate, added, modified, missing_candidate, unresolved, conflict. Nếu partial, missing không phải delete. Full snapshot cần xác minh coverage và phê duyệt explicit removals; bảo toàn confirmations/ledger, adjustments, manual edits, reviews. Hiện proposed removals và ảnh hưởng. Invalid row quarantine, cho phép commit phần hợp lệ khi người duyệt chấp thuận và không ảnh hưởng dữ liệu đã xác nhận; blocking batch errors thì không publish.
7. Approve atomically (version check, transaction), lưu lineage, outbox. Reimport same hash + mapping + scope + mode không tạo duplicate; nếu cần reprocess tạo revision rõ ràng. Worker rebuild projection và reconcile counts; lỗi projection hiển thị stale, retry; không báo import success nếu chưa commit, tách committed và projection_ready.
8. Rollback chỉ là phiên bản bù trừ sau review, giữ audit, không phá dữ liệu confirmation hoặc evaluation phát sinh. Export lỗi phải redact PII và formula escape.

## 4. Error taxonomy
| Code | Mức | Hành động |
|---|---|---|
| INVALID_FILE / SCHEMA_MISMATCH | blocking | từ chối batch |
| SEMESTER_UNCONFIRMED | blocking | xác minh kỳ |
| IDENTITY_UNRESOLVED | row review | giữ chưa gán hoặc mapping thủ công |
| SECTION_AMBIGUOUS | row review | không merge tự động |
| DATE_INVALID / DATE_RANGE_INVALID | row review | không sinh lịch |
| WEEK_MISMATCH / PERIOD_MISMATCH | warning/review | giữ số nguồn, giải quyết trước xác nhận |
| SCHEDULE_UNSPECIFIED | warning | planned unscheduled, không suy đoán |
| MIXED_PHASE_AMBIGUOUS | review | không double count |
| ROOM_UNKNOWN / SESSION_UNKNOWN | warning | độ tin cậy giảm, potential conflict |
| DUPLICATE_CANDIDATE / AUX_SHEET_DIFF | review | đối chiếu, không append |
| CONFIRMED_DATA_OVERWRITE | blocking | yêu cầu proposal/reconciliation |
| POLICY_MISSING / M1_UNVERIFIED | domain warning | không đánh giá vượt/M1 |

## 5. Golden fixture đối chiếu (trên đúng source hash)
Dòng nguồn của Lê Công Hiếu: 532, 534, 536, 548, 550, 552, 554, 600, 602, 604, 610, 612, 614, 674. Các số dưới đây là tổng theo dữ liệu kế hoạch gốc, trước xử lý ngày nghỉ/bù/xung đột.
| Môn | Lớp | Phòng | Số buổi | Tiết |
|---|---|---|---:|---:|
| FIT4202 | CNTT 18-01 | P.306 lab CNTT-GD2 | 3 | 15 |
| FIT4202 | CNTT 18-02 | P.706-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-05 | P.703-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-06 | P.705-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-12 | P.705-GD2 | 6 | 30 |
| FIT4203 | CNTT 18-02 | P.302 lab CNTT-GD2 | 9 | 45 |
| Tổng | 6 lớp học phần | | 27 | 135 |

Tuần 19 (07–13/12/2026): 08/12 sáng FIT4202, CNTT 18-01, 306 Lab; 08/12 chiều FIT4112, CNTT 18-12, 705; 09/12 chiều FIT4112, CNTT 18-06, 705; 10/12 chiều FIT4202, CNTT 18-02, 706. Tổng 4 buổi, 20 tiết. T18=15, T19=20, T20=10, T21=25, T22=15, T23=20, T24–29=5 mỗi tuần. Tổng 135 tiết. Các ngày như 01/01/2027 hoặc dịp nghỉ Tết vẫn chỉ là lịch nguồn; không tự công nhận thực hiện.

Test phải kiểm tra: 14 source assignments; 27 occurrence candidates; 135 tổng tiết; 3 course codes; 6 sections; 4 buổi/20 tiết tuần 19; phân loại Cơ hữu raw, M1 unknown; không có giờ chuẩn/định mức/actual nếu thiếu policy/confirmation. Tên Lê Trung Hiếu phải là người khác. Không công bố tên/chi tiết cá nhân trong fixture public; tạo fixture synthetic tương đương, chỉ dùng file thật ở môi trường được phép.

## 6. Quy tắc về các phát hiện trước đó
Các xung đột ca/phòng/lớp nghi ngờ đã nêu trong trao đổi trước chỉ là candidate; engine phải kiểm lại theo nguồn và khung giờ/policy đã duyệt, không hardcode kết luận hay xóa các dòng. Các số thống kê còn lại không được coi là benchmark đã kiểm chứng độc lập nếu không có script tính lại. Khi xuất báo cáo, ghi rõ scope khoa quản lý môn hay khoa nhân sự, số record hay số người duy nhất.


---

# 05 — Kế hoạch triển khai, QA và release gate
## 1. Giai đoạn phát triển
Không phát hành production chỉ vì UI đẹp. Mỗi giai đoạn có code, test, evidence, review và rollback plan. Thời lượng chưa chốt vì chưa biết team/infra và quy định trường; ưu tiên milestone theo phụ thuộc.

| Stage | Deliverable | Gate |
|---|---|---|
| 0 Discovery | Audit repo/stack, source mapping, ADR, policy gaps, threat model, backlog | Build baseline, lockfile, scope được duyệt; không bịa policy |
| 1 Foundation | Repo, DB migrations, auth/RBAC/scope, CI, design system, semester context | Login, unauthorized/scope test, migrations clean DB, 6 menu |
| 2 Data integration | Staging import, normalize, diff, approval, lineage, fixtures | Golden source counts; 2nd import idempotent; rollback test |
| 3 Faculty & Schedule | Global search, 5-tab shell, directory, weekly matrix, calendars, conflict engine | Tra cứu chính xác; lịch tuần 19; unknown/busy semantics |
| 4 Workload | Policy versioning, confirmations, ledger, forecast, alerts | Decimal golden tests, annual/term split, unknown policy, correction |
| 5 Dashboard & Realtime | 4 KPI, tasks, charts, SSE/outbox, freshness | KPI drilldown reconciliation; reconnect/replay; measured latency |
| 6 Coordination | Proposal, preflight, approval, concurrency, calendar | Concurrent assignment, potential conflict, rollback |
| 7 Quality | Surveys, privacy, review workflow, evidence, revisions | One-use eligibility, suppression, authorization, approval locking |
| 8 Reports & Security | Scoped exports, reporting snapshots, audit, performance, backups | Security tests, restore, accessibility and visual review |
| 9 Pilot/Release | UAT khoa CNTT, training/runbook, data/policy sign-off | No blocking defects, approved policy, release evidence |

P0 pilot may stop after stage 5 with P1 screens hidden or explicitly disabled; do not present disabled features as complete. V1 only after stages 6–9 pass. P2 external sync after authorized API and privacy review.

## 2. Test matrix (minimum required)
Test expected values independent from implementation; no tests that simply call same calculator twice. Add negative/edge tests for every changed module.
| ID | Scope | Test | Expected |
|---|---|---|---|
| T01 | FR-04 | Workbook with hidden rows + 2 header rows + numbering row | All 3,878 TKB records read; numbering excluded |
| T02 | FR-04 | K20 aux 47 rows | Separate comparison; no automatic append |
| T03 | FR-04 | Same hash twice | No duplicate effective assignments or events |
| T04 | FR-04 | Partial file misses record | No automatic cancellation |
| T05 | FR-04 | Full snapshot removal proposal | Explicit diff/approval, preserve history |
| T06 | FR-04 | Broken dates, mixed phase, formula missing cache | Quarantine/warning; no invented events |
| T07 | FR-04/20 | Malicious zip/huge file/invalid format | Reject safely, no execution |
| T08 | FR-02 | Similar names and blank codes | No wrong merge; unresolved queue |
| T09 | FR-02 | Search with/without Vietnamese accents, code | Same authorized match set, no data leak |
| T10 | FR-03 | CH/TG Cơ hữu only | M1 unknown until verified |
| T11 | FR-01/03 | Change term / category effective date | Prior term unchanged |
| T12 | FR-05/06 | Golden 14 rows | 27 occurrence candidates, 135 planned periods |
| T13 | FR-05 | Golden week 19 | 4 events, 20 planned periods |
| T14 | FR-05 | Holiday/cancel/reschedule | Approved exception, no double count |
| T15 | FR-07 | Adjacent [08:00,09:00), [09:00,10:00) | No overlap |
| T16 | FR-07 | Same lecturer/class/room overlap | Correct conflict categories and canonical dedupe |
| T17 | FR-07 | Same session, no exact times | Potential conflict, not proven |
| T18 | FR-07 | Approved shared class/team teaching | Exception recorded, no silent suppression |
| T19 | FR-12 | No calendar record | Unknown/no recorded schedule, not free |
| T20 | FR-12 | Private meeting | Only busy shown outside permission |
| T21 | FR-13 | Past scheduled event not confirmed | Actual not incremented |
| T22 | FR-13 | Confirmed 4 of planned 5, revision | Effective actual 4; correction version audit |
| T23 | FR-08 | Missing policy/target/factor | Unknown, no fabricated delta |
| T24 | FR-08 | Approved annual target without term split | Annual only; no term shortage claim |
| T25 | FR-08 | Synthetic target 150, reduction 20, planned 140×1, actual 50 | Adjusted 130, forecast 140, delta +10 if policy permits; separate cap |
| T26 | FR-08 | Decimal factors, zero target, negative inputs | Exact deterministic rounding, ratio null at zero, invalid rejected |
| T27 | FR-09 | Confirm + cancel + reschedule + duplicate | Forecast excludes replaced/cancelled/confirmed remaining duplication |
| T28 | FR-10 | Click KPI and compare list count | Identical scope/filter/version, totals reconcile |
| T29 | FR-10 | Actual future/missing | Null, no zero/false progress |
| T30 | FR-11 | Commit → SSE → chart & profile | Correct version; latency recorded |
| T31 | FR-11 | Disconnect/reconnect duplicate/out-of-order event | Reconcile snapshot; stale status; no rollback |
| T32 | FR-11 | Worker failure/retry | Outbox retained, idempotent recovery, stale indicator |
| T33 | FR-14 | Two concurrent approvals conflicting schedule | One accepted or explicit authorized resolution; other 409 |
| T34 | FR-14 | Candidate no busy record but availability unknown | No automatic “rảnh” recommendation |
| T35 | FR-15 | Duplicate token, wrong target, campaign closed | Rejected; no duplicate response |
| T36 | FR-16 | Sample below threshold + filter intersections | Suppressed, not inferable via exports/API |
| T37 | FR-16 | Missing question / multiple teachers | Valid denominator; per lecturer target |
| T38 | FR-17/18 | Draft→submit→return→approve | Correct permission/transition/version audit |
| T39 | FR-18 | Edit approved review | Reject direct edit, revision workflow |
| T40 | FR-18 | No survey data | Not zero; no auto rating |
| T41 | FR-19 | Export filtered records | Matches UI count and units; metadata included |
| T42 | FR-19/20 | Formula injection in name/comment | Escaped cell; no executable formula |
| T43 | FR-20 | Lecturer accesses other private profile/review/export | 403/404; no leakage |
| T44 | FR-20 | Scope change during SSE | No unauthorized events |
| T45 | FR-20 | Audit read/write and PII logs | Protected, redacted, no token/PII |
| T46 | NFR | 1440/1920/1024/mobile, long Vietnamese labels | No clipping, readable, usable |
| T47 | NFR | Keyboard/search/drawer/focus and contrast | Accessible flows, no color-only meaning |
| T48 | NFR | 50 concurrent pilot users, realistic dataset | Measured p95 vs target; report environment |
| T49 | NFR | DB restore to staging | Verify data counts/hash and auth, measure RPO/RTO |
| T50 | NFR | Clean checkout install/build/migrate/run tests | Reproducible documented commands |
| T51 | FR-21 | Historical policy version change | Old report reproducible; comparison warnings |
| T52 | FR-04 | Import with conflicting manual/confirmed changes | Block unsafe overwrite, reconciliation |

Use synthetic fixtures by default; source file exact hash tests opt-in local secure environment. Record test run command, commit, dataset, environment, expected/actual, logs/screenshots. No report `PASS` without executing and inspecting results. Coverage is supporting signal, not sufficient evidence; prioritize critical domain invariants and negative tests.

## 3. UAT scenarios for leadership
| Scenario | Acceptance |
|---|---|
| Find lecturer and check this week's timetable | Search → quick profile → schedule; no extra menu hopping |
| Check M1 staffing | Filter M1; source verified, unknown visible separately |
| Investigate over-target | Click KPI, filter table, open calculation source |
| Find meeting time | Weekly matrix, distinguish busy/no record/available |
| Import changed TKB | Upload, diff, fix/quarantine, approve; existing reviews/confirmations safe |
| Submit leadership feedback | Open lecturer review, evidence, comment, approval audit |
| Export semester report | Select scope, preview, export authorized report |

## 4. Release requirements
- All P0/P1 requirements in release scope traceable to automated or documented manual test evidence; no critical/high unresolved data-integrity/security defect, no blocking UAT issue.
- Real source reconciliation and independent QA review; verify calculations against independent fixture expectations and source rows. At least two separate review passes (domain/engineering and visual/security), do not call self-review independent human sign-off.
- Production approval: policy owners confirm semester, M1, workload formula/caps, attendance source, survey privacy threshold, review workflow and access matrix. If policy missing, keep affected functions unavailable/unknown; do not release feature that claims verified results.
- No mock/demo data in production, no hidden placeholder APIs, no test-only auth or credentials; CI clean build + migration plan + rollback strategy; dependency scan/license audit, data retention, encrypted backup and restore drill.
- Required operational files: architecture ADRs, OpenAPI, DB migrations, deployment guide, .env.example, smoke test, incident response, backup/restore, data dictionary, known limitations, change log, UAT evidence.

## 5. Deployment & monitoring
Staging first; separate database/user/storage/secrets from production. Deploy on approved host (WS or Track to be decided by owner), use TLS proxy and private DB network; restrict SSH/admin. No hardcoded server IP/password. Health/readiness distinguish app up from DB/job lag. Monitor API latency/error, projection lag, SSE connections/reconnects, import failures, disk/backups and alerts. Define notification recipients and escalation. Daily backup target subject to approval; restore drill before release. Keep previous artifact version, migration compatibility and rollback/forward-fix runbook. Rollback DB only with data-loss risk assessment and explicit approval.


---

# 06 — Quyết định nghiệp vụ và release blockers
Các mục sau chưa được cung cấp/duyệt. Chúng không ngăn phát triển UI và chức năng kế hoạch, nhưng ngăn kết luận nghiệp vụ chính thức ở các chức năng tương ứng. Người dùng có thể điền tài liệu này và giao lại coding agent.

| ID | Cần quyết định | Chủ sở hữu đề xuất | Khi chưa có |
|---|---|---|---|
| D01 | Năm học/kỳ, ngày đầu/cuối, mapping tuần 18–29, nghỉ lễ/Tết/bù | Đào tạo | Lịch nguồn provisional; không xác nhận actual |
| D02 | Khung giờ tiết, buổi, mapping U | Đào tạo | Chỉ hiển thị ca, potential conflict |
| D03 | Danh mục giảng viên và mã ổn định, khoa/bộ môn chủ quản | Nhân sự/khoa | Identity unresolved; không merge tên |
| D04 | Danh sách M1 100%, FTE và hiệu lực | Nhân sự/khoa | M1 unknown, không suy từ CH |
| D05 | Định mức năm/kỳ, giảm trừ, tỷ lệ FTE, quy đổi LT/TH/hướng dẫn, sĩ số, làm tròn, trần | Lãnh đạo/nhân sự | Chỉ tính tiết nguồn; giờ chuẩn và vượt unknown |
| D06 | Nguồn xác nhận buổi dạy, người duyệt, deadline | Đào tạo/khoa | Không tự chuyển planned thành actual |
| D07 | Quy tắc team teaching, nhóm lớp, chia giờ, phòng dùng chung | Đào tạo | Overlap candidate, review thủ công |
| D08 | Lịch công tác, ai có quyền xem loại việc, nguồn calendar/API | Khoa | No-record/unknown, không xác định rảnh |
| D09 | Mẫu khảo sát, eligibility, ngưỡng công bố, trọng số và tỷ lệ phản hồi | QA | Không bật công bố/đánh giá |
| D10 | Quy trình review, rubric, xếp loại, quyền phản hồi và phê duyệt | Lãnh đạo | Lưu draft/test; không chốt chính thức |
| D11 | Chính sách truy cập, retention, xử lý PII, export, quy định áp dụng | IT/nhân sự/pháp chế | Không triển khai dữ liệu thật ngoài môi trường được phép |
| D12 | Máy chủ, SSO, chứng chỉ, DNS, backup, tải đồng thời và SLA | IT | Staging với synthetic data |
| D13 | Quyền đồng bộ API đào tạo/Calendar, tần suất, read-only/write | IT/đào tạo | Excel versioned import; không giả live upstream |
| D14 | Chỉ tiêu UI/UAT và người nghiệm thu độc lập | Lãnh đạo/IT | Chưa tuyên bố production-ready |

## Decision record template
- ID:
- Quyết định đã phê duyệt:
- Nguồn văn bản hoặc dữ liệu (link/tệp được cấp quyền):
- Ngày hiệu lực / phiên bản:
- Phạm vi áp dụng:
- Người phê duyệt:
- Tác động migration, test, báo cáo và dữ liệu lịch sử:

## Phạm vi đã chốt ở mức thiết kế đề xuất
6 menu chính, 5 tab hồ sơ, một global search, semester context, weekly resource matrix, action-first dashboard, modular monolith, server-side authorization, versioned import and policies. Đây là lựa chọn kiến trúc dựa trên trao đổi, cần kiểm chứng và chốt với chủ sản phẩm. Tên/nhận diện trường, logo chính thức và quyền sử dụng phải xác nhận; mockups không phải bộ nhận diện đã phê duyệt.
