# Quy tắc Xác nhận Thực hiện Giảng dạy (D06) — DNU-FIC V1.1 Lean

## 1. Danh tính Sự kiện Buổi học (`eventKey`) & Trạng thái
- Mỗi buổi khai triển từ Schedule Engine gắn khóa ổn định theo học kỳ:
  `eventKey = ${businessKey}|${sessionDate}|${sessionType}` (trong đó `sessionType` là `PLANNED` hoặc `MAKEUP`).
- Nhờ bám theo `businessKey` + ngày `YYYY-MM-DD`, danh tính buổi xác nhận được giữ nguyên khi **re-import** cùng file TKB hoặc khi chạy lại **schedule regeneration**.
- Sáu trạng thái hợp lệ: `PLANNED`, `PENDING_CONFIRMATION`, `CONFIRMED`, `CANCELLED`, `RESCHEDULED`, `DISPUTED`.

## 2. Chống cộng trùng & Bảo vệ Chính sách
1. **Không tự động xác nhận**: Buổi học đã qua ngày hiện tại (`Asia/Ho_Chi_Minh`) không bao giờ tự chuyển sang `CONFIRMED`. Khi chưa có bản ghi xác nhận, `confirmedPeriods = 0` (chưa xác nhận).
2. **Dạy bù (`MAKEUP`) liên kết buổi gốc (`RESCHEDULED`)**: Buổi gốc đã chuyển trạng thái `RESCHEDULED` (hoặc `CANCELLED`) có số tiết hiệu lực `= 0` trong thống kê thực hiện/dự kiến; chỉ buổi `MAKEUP` liên kết qua `linkedOriginalEventKey` được tính 1 lần.
3. **Vượt tiết kế hoạch**: Mọi thao tác xác nhận `actualPeriods > plannedPeriods` bắt buộc phải kèm lý do (`notes` >= 5 ký tự) và quyền phê duyệt cấp quản lý (`TECH_ADMIN`, `FACULTY_LEAD`, `DEPT_HEAD`) — vai trò `ACADEMIC_STAFF` hoặc thấp hơn bị từ chối (`403`).
4. **Lịch sử & Audit**: Mọi thay đổi lưu vết vào `revisionHistoryJson` + `revision` tăng dần + `AuditLog`.
