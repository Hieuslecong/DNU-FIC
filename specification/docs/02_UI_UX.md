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
![Tham chiếu Dashboard](../images/01-dashboard.png)
Header: Tổng quan khoa, học kỳ/tuần, tìm kiếm, tình trạng đồng bộ. Hàng 4 KPI: số GV có phân công kỳ, M1 đã xác minh, số tiết kế hoạch tuần, số việc chưa xử lý. Click KPI chuyển sang danh sách lọc. KPI phân loại M1 ghi rõ mẫu số/unknown. Nội dung: trái 7/12 công việc cần xử lý (xung đột, vượt dự kiến, import chưa duyệt, đánh giá quá hạn); phải 5/12 lịch hôm nay; bên dưới biểu đồ cột kế hoạch vs đã xác nhận theo tuần, đường lũy kế tùy toggle, một heatmap ca/ngày nhỏ nếu cần. Dữ liệu actual tương lai hoặc chưa xác nhận là null/unknown chứ không tự điền 0. Không hiển thị bảng dài toàn bộ GV tại trang chủ.

### UI-02 Danh mục giảng viên (FR-02/03/09)
![Tham chiếu Directory](../images/02-faculty-directory.png)
Search nổi bật; filter chip M1 / Cơ hữu khác / Thỉnh giảng / Chưa xác minh; bộ môn, chuyên môn, định mức. Bảng: tên + mã, khoa chủ quản, nhóm kỳ, số tiết phân công, định mức/giờ chuẩn dự kiến, chênh lệch, lịch hôm nay, hành động. Cột có quyền tùy vai trò; click hàng mở drawer tóm tắt với lịch tiếp theo và nút Xem hồ sơ. Không mặc định rank nhân sự. Nếu có trùng tên phải hiện mã và trạng thái định danh. Filter M1 chỉ lấy trạng thái verified.

### UI-03 Faculty 360° (FR-02/06/09/16/17)
![Tham chiếu hồ sơ](../images/03-faculty-profile.png)
Header nhỏ: initials/ảnh thật được phép, tên, mã, khoa, nhóm nhân sự, học kỳ. 4 KPI: tiết phân công, giờ chuẩn đã xác nhận, dự kiến/định mức, lớp học phần. 5 tab duy nhất:
1. Tổng quan: lịch hôm nay và buổi tiếp theo, tổng giờ, môn/lớp, trạng thái xác minh, tóm tắt khảo sát/đánh giá nếu được phép.
2. Lịch & Công tác: week calendar, agenda list, chuyển tuần/ngày, nguồn event, chi tiết phòng/ca/lớp; đăng ký lịch bận, xác nhận theo quyền.
3. Giờ giảng: bảng phân công và ledger, đơn vị rõ; quy đổi theo từng hoạt động; source row; bar chart theo tuần; export cá nhân.
4. Khảo sát: bộ lọc kỳ/lớp/GV, số mẫu hợp lệ, tỷ lệ phản hồi, horizontal bar tiêu chí thang 1–5 và phân bố; ẩn dữ liệu nhóm nhỏ, text feedback chỉ theo quyền.
5. Đánh giá & Nhận xét: trạng thái workflow, minh chứng, từng nhận xét có tác giả/vai trò/thời gian, revision; form nhận xét và kế hoạch cải thiện; không mặc định 5 sao hay xếp loại.

### UI-04 Lịch & Điều phối (FR-05/06/07/12/14)
![Tham chiếu lịch tuần](../images/04-weekly-planner.png)
![Tham chiếu ma trận nguồn lực](../images/08-resource-matrix.png)
View mặc định Resource Matrix: hàng = GV, cột = 7 ngày, mỗi ô chia Sáng/Chiều/Tối theo policy; sticky tên GV và tổng tiết tuần; không hiện giờ chính xác nếu thiếu period mapping. Có view day/week/month và theo phòng/lớp (theo quyền). Event block: mã môn, lớp, phòng, số tiết và trạng thái; icon cho lịch bận, họp, nghỉ, potential conflict. Drawer hiển thị provenance, diễn giải và nút đề xuất sửa/đổi lịch. Click khung ngày để xem những ai có lịch/busy/unknown/available-confirmed. Heatmap dùng số buổi hoặc số GV đồng thời, chú giải rõ. Bảng phân công là tab thứ hai trong trang lịch, không menu riêng:
![Tham chiếu phân công](../images/07-assignments.png)
Drawer phân công mới: chọn học phần/lớp/giai đoạn → chọn GV → preflight xung đột + định mức → xem diff → duyệt theo quyền. Không kéo-thả ghi trực tiếp vào lịch chính thức; chỉ tạo proposal.

### UI-05 Giờ giảng & Định mức (FR-08/09)
![Tham chiếu workload](../images/05-workload.png)
3–4 KPI có filter: dự kiến thiếu, đủ, vượt, chưa đủ dữ liệu. Bảng điều hành làm trung tâm: tên, nhóm, định mức điều chỉnh, tiết phân công, giờ chuẩn thực hiện, giờ dự kiến, chênh lệch, cảnh báo trần. Filter policy/nhóm; sắp xếp chênh lệch; click chi tiết nguồn. Biểu đồ horizontal stacked/bullet: đã xác nhận, còn theo kế hoạch, phần dự kiến vượt, target marker riêng từng GV; nếu thực hiện đã vượt, không vẽ đoạn âm. Đường lũy kế theo tuần có target tham chiếu tùy chọn, ghi rõ nếu phân bổ tuyến tính chỉ tham khảo. Không đồng nhất phần trăm giờ với xếp loại hiệu suất.

### UI-06 Khảo sát & Đánh giá (FR-15–18)
![Tham chiếu quality](../images/06-quality.png)
Tab Khảo sát: campaign list, số lớp/GV, tỷ lệ phản hồi, trạng thái mở/đóng; drilldown câu hỏi/tiêu chí, số mẫu, độ phủ; ẩn nhóm nhỏ. Tab Đánh giá: bảng người cần xử lý, trạng thái tự đánh giá / bộ môn / lãnh đạo / phê duyệt; mở drawer rộng hoặc trang hồ sơ theo quyền. Màn hình đánh giá chia 2 cột: trái minh chứng, giờ giảng, khảo sát; phải nhận xét, điểm mạnh, hạn chế, kế hoạch cải thiện, xếp loại theo policy đã duyệt. Nút lưu nháp / gửi / trả bổ sung / phê duyệt theo trạng thái; không dùng số sao tự chấm. Hiện revision và audit, không overwrite nhận xét đã chốt.

### UI-07 Báo cáo (FR-19/21)
![Tham chiếu báo cáo](../images/09-reports-alerts.png)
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
