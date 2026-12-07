# DNU-FIC — Management Workspace
**Bộ đặc tả triển khai v1.0 | 07/12/2026 | Khoa CNTT – Đại học Đại Nam**

Mục tiêu: xây dựng ứng dụng quản trị giảng viên theo học kỳ, tra cứu nhanh, lịch tuần, kiểm tra xung đột, quản lý định mức và đánh giá có kiểm soát. Bộ tài liệu này là baseline yêu cầu, không phải phần mềm đã được phát triển hoặc phê duyệt nghiệp vụ.

## Bắt đầu
1. Đọc `docs/01_SRS.md` để chốt phạm vi và luồng quản trị.
2. Mở `UI_Gallery.html` bằng trình duyệt (sau khi giải nén); đọc `docs/02_UI_UX.md` để hiểu bố cục đích.
3. Đọc `docs/03_Architecture_Data_API.md` và `docs/04_Excel_Import.md` trước khi viết mã.
4. Dùng `MASTER_PROMPT.md` làm prompt cho coding agent (Antigravity/Codex/Claude Code hoặc tương đương). Cho agent truy cập thư mục này và **file TKB gốc qua đường dẫn cục bộ được cấp quyền**.
5. Thực hiện các giai đoạn và nghiệm thu theo `docs/05_Implementation_QA.md`; dùng `docs/06_Policy_Decisions.md` để phê duyệt dữ liệu còn thiếu.

## Thứ tự ưu tiên khi tài liệu mâu thuẫn
Quy chế và dữ liệu đã được phê duyệt > SRS và quyết định đã chốt > đặc tả kỹ thuật > đặc tả UI > ảnh minh họa. Master prompt điều phối quá trình, không thay thế các yêu cầu nghiệp vụ.

## Cấu trúc
- `MASTER_PROMPT.md`: prompt điều phối toàn dự án, có stage gates, review, regression và release.
- `docs/01_SRS.md`: phạm vi, vai trò, yêu cầu chức năng, luồng và tiêu chí.
- `docs/02_UI_UX.md`: 6 menu, 5 tab, thiết kế dashboard và thao tác.
- `docs/03_Architecture_Data_API.md`: kiến trúc, mô hình dữ liệu, API, realtime, bảo mật.
- `docs/04_Excel_Import.md`: kiểm chứng workbook, mapping 47 cột, quy tắc import, fixture.
- `docs/05_Implementation_QA.md`: backlog, test matrix, nghiệm thu và vận hành.
- `docs/06_Policy_Decisions.md`: các quyết định cần lãnh đạo xác nhận và release blockers.
- `images/`: 10 mockup PNG đã tạo; `UI_Gallery.html`: gallery offline.

**Không đóng gói file Excel gốc** vì workbook có các cột CCCD, số hợp đồng, số bảo hiểm. Không commit dữ liệu thật hoặc ảnh mẫu có thông tin cá nhân vào repo public. Ảnh demo là tham chiếu thị giác, dữ liệu và nhân vật minh họa không có giá trị xác nhận; một số ngày, menu, logo, số liệu và trạng thái trên ảnh không đồng nhất với đặc tả, không dùng làm fixture nghiệp vụ.
