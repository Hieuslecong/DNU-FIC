# Đề xuất lưu trữ V2.1

Không có tác vụ dọn lịch sử tự động. Giữ toàn bộ quan sát, payload tổng hợp, tham chiếu báo cáo và nhật ký nhập trong thời gian phục vụ theo dõi đào tạo. Chưa có phê duyệt thời hạn xóa. Không xóa dữ liệu được báo cáo tham chiếu. Không ghi đè phiên bản công thức cũ nếu báo cáo còn sử dụng.

Tách tệp thô, cache, log kỹ thuật và bản sao lưu. Giới hạn cho tài khoản vận hành. Chỉ giữ tệp tạm đến hết thời gian xác minh và phục hồi đã được phê duyệt. Không sao chép thông tin xác thực vào báo cáo. Không lưu workbook mặc định. Nếu cần báo cáo bất biến từng byte, phải phê duyệt lưu tệp kèm checksum riêng.

Đo PostgreSQL 16 cục bộ trên một nội dung 67 lớp. pg_column_size cho JSONB là 19.619 byte và một dòng quan sát là 380 byte. Với một lần mỗi ngày, phép tính dung lượng tăng thêm cho 30 ngày khoảng 11.400 byte nếu luôn dùng lại dữ liệu, hoặc 599.970 byte nếu mỗi ngày có nội dung mới cùng kích thước. Tương ứng 365 ngày khoảng 138.700 và 7.299.635 byte. Đây là kịch bản, không phải mức tăng đã quan sát. Chưa tính chỉ mục, WAL, TOAST bổ sung, nhật ký, báo cáo, bản sao lưu và chi phí cập nhật bản hiện hành. Đo lại khi có lịch sử thật trước khi quyết định chính sách.
