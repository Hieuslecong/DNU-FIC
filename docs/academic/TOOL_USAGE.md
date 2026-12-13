# Công cụ và quyết định

Môi trường aiot-ws1, Linux x86_64, Node 22.23.5. Thư mục bằng chứng nằm tại ~/academic-qa. Phiên bản kỹ năng đối chiếu với ~/.local/share/codex-ui-ux/manifests/versions.json và thư mục ~/.agents/skills. Không nâng cấp thư viện ứng dụng.

| Công cụ | Lần dùng thực tế | Kết quả và hành động |
|---|---|---|
| ui-ux-orchestrator 1.0.0 | Đọc SKILL.md và references về luồng, phân tuyến, ưu tiên | Điều phối thủ công theo phạm vi toàn trang. Chia phần dữ liệu, lưu trữ, giao diện và QA. Không có dịch vụ điều phối. |
| UI/UX Pro Max 2.15.0 | scripts/search.py với ba truy vấn và --design-system -p DNU-FIC | concept0.txt đến concept2.txt. So sánh tại DESIGN_CONTRACT.md. Bỏ khối giới thiệu quảng bá. |
| Hallmark 2.0.0 | Phản biện theo hướng dẫn và chạy node scripts/sloplint.mjs trên TSX và CSS với --scope app | lint-design cảnh báo nền trắng, mã màu và thiếu dấu tác giả. Giữ nền trắng theo hợp đồng và không gắn dấu tác giả. Chưa đạt toàn bộ quy tắc tĩnh. |
| shadcn c666d3c | shadcn info --json và kiểm tra src/components/ui | Không có components.json. Tái sử dụng Button, Sheet, Skeleton và bảng HTML ngữ nghĩa. |
| shadcn MCP 4.24.1 | Gọi stdio, get_project_registries, search_items_in_registries, view_items_in_registries, get_item_examples_from_registries | shadcn.log ghi 18 kết quả cho table, 2 ví dụ và phụ thuộc cn. Không chép block. |
| Impeccable 4.13.11 | scripts/impeccable context và detect trên mã rồi URL loopback | initial-chrome.log phát hiện chữ gợi ý 3,2 trên 1. Đổi sang #475569 trên nền trắng. Khi quét lại không còn cảnh báo này. |
| Playwright 1.65.2, Chrome 158 | driver.mjs, review.mjs và axe | Xem VISUAL_QA_REPORT.md. Sửa bố cục bộ lọc 390 px. |
| Chrome DevTools MCP 1.16.0 | chrome.py qua stdio, new_page, evaluate_script, list_console_messages, list_network_requests, take_screenshot | Bổ sung tên trường sau cảnh báo trình duyệt. chrome-final.log cho 6 dòng khóa, không còn thông báo console. Ảnh qua phản hồi MCP tại chrome.png. |

Các phép đo giao diện dùng dữ liệu tổng hợp qua phản hồi thay thế trên loopback. Các bài thử lưu trữ dùng PostgreSQL thật tạm thời. Không gửi dữ liệu học vụ cho registry.
