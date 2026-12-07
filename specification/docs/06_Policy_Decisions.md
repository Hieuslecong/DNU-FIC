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
