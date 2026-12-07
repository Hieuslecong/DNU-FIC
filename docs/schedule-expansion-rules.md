# Quy tắc Khai triển Lịch giảng dạy — DNU-FIC V1.1 Lean

## 1. Xử lý Date-Only & Múi giờ `Asia/Ho_Chi_Minh`

1. Tất cả ngày lịch học (`start_date`, `end_date`, `original_date`, `new_date`) là **date-only (`YYYY-MM-DD`)** lưu bằng kiểu `DATE` trong PostgreSQL (`@db.Date`).
2. `toDateOnly()` trong `src/services/schedule/schedule-engine.ts` trích xuất trực tiếp `YYYY-MM-DD` từ trường `DATE` mà **không** chuyển sang timestamp theo local offset gây lệch +/- 1 ngày.
3. Khái niệm "Hôm nay" (`getTodayInHoChiMinh()`) luôn được tính theo `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" })`.

## 2. Quy tắc Khai triển (`TeachingAssignment → ScheduledSession`)

1. Chỉ khai triển các `TeachingAssignment` có `status = "ACTIVE"`.
2. Quy đổi thứ DNU: `2 = Thứ 2 … 7 = Thứ 7`, `8 (CN) = Chủ nhật`.
3. Xác định các ngày trong đoạn đóng `[startDate, endDate]` có thứ khớp `dayOfWeek`. Với phân công `COMBINED` có riêng dải ngày LT và TH, engine lấy hợp không trùng của hai dải ngày.
4. Ánh xạ từng ngày sang `AcademicWeek` tương ứng (`week.startDate <= date <= week.endDate`).
5. **Ngoại lệ lịch (`ScheduleException`)**:
   - `HOLIDAY` (`assignmentId = null`): chuyển các buổi đúng ngày nghỉ sang `status = "CANCELLED"`.
   - `CANCELLED`: chuyển buổi học của phân công đúng `originalDate` sang `CANCELLED`.
   - `RESCHEDULED`: đánh dấu ngày gốc là `RESCHEDULED` và sinh buổi `MAKEUP` mới tại `newDate / newSessionOfDay / newRoomId`.
   - `MAKEUP`: bổ sung buổi dạy bù mới tại `newDate`.
6. **Chính sách D02 & D06**:
   - Khi chưa có khung giờ tiết học chính thức (`D02`), độ chính xác giữ ở cấp **buổi** (`Sáng`, `Chiều`, `Tối`) kèm `periodCount`.
   - Tuyệt đối **không** tự chuyển buổi đã qua trong quá khứ thành trạng thái "Đã thực hiện" (`COMPLETED` / `CONFIRMED`) khi chưa có xác nhận nguồn (`D06`). Ô trống trong lịch tuần luôn hiển thị **"Chưa ghi nhận lịch"**, không bao giờ tự gán là "Rảnh".
