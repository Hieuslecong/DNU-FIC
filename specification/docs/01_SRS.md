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
