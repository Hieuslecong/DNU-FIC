# Quy tắc Phát hiện Xung đột Lịch — DNU-FIC V1.1 Lean

## 1. Phân loại Xung đột (`ConflictType`)

| Mã loại | Ý nghĩa | Điều kiện kích hoạt |
|---|---|---|
| `LECTURER_CONFLICT` | Trùng lịch giảng viên | Cùng giảng viên (`lecturerId` / `lecturerCodeRaw` / tên chuẩn hóa) có >=2 phân công khác nhau vào cùng `date` + `sessionOfDay` ở trạng thái `PLANNED`/`MAKEUP` |
| `ROOM_CONFLICT` | Trùng phòng học | Cùng mã phòng vật lý (loại trừ phòng trống / Online / Trực tuyến) có >=2 lớp học phần khác nhau vào cùng `date` + `sessionOfDay` |
| `CLASS_CONFLICT` | Trùng lịch lớp sinh viên | Cùng mã lớp hành chính (`classCode`) có >=2 mã học phần khác nhau vào cùng `date` + `sessionOfDay` |
| `INVALID_SCHEDULE_RULE` | Quy tắc lịch không hợp lệ | `startDate > endDate`, hoặc phân công có `plannedPeriods > 0` nhưng thiếu ngày/thứ/buổi |
| `DUPLICATE_CANDIDATE` | Nghi trùng / đồng giảng | >=2 bản ghi cùng khóa học phần, lớp học phần, thứ, buổi và khoảng ngày |

## 2. Phân biệt Chắc chắn vs Nghi ngờ (`DEFINITE_CONFLICT` vs `POTENTIAL_CONFLICT`)

Vì bảng mapping giờ tiết chuẩn (`D02`) và quy tắc ghép lớp / đồng giảng (`D07`) đang chờ phê duyệt chính thức:
- **`DEFINITE_CONFLICT` (ERROR)**:
  1. Dải ngày sai logic (`startDate > endDate`).
  2. Có `startPeriod` + `periodCount` giao nhau trực tiếp trên cùng ngày.
  3. Tổng số tiết xếp trong cùng một buổi (`Sáng` hoặc `Chiều`) của cùng giảng viên/lớp/phòng vật lý > 5 tiết (tổng tiết vượt quá sức chứa tối đa 5 tiết/buổi, chắc chắn chồng lấn bất kể tiết bắt đầu).
- **`POTENTIAL_CONFLICT` (WARNING)**:
  1. Hai buổi nằm cùng `Sáng`/`Chiều`/`Tối` nhưng thiếu `startPeriod` và tổng tiết <= 5 (có khả năng chia ca sáng đầu / cuối).
  2. Giảng viên chưa có mã nhân sự chuẩn (chỉ trùng tên tạm `lecturerNameRaw`).
  3. Hai lớp cùng mã học phần dùng chung một phòng (ứng viên ghép lớp theo `D07`).

**Nguyên tắc bảo toàn dữ liệu**: Engine phát hiện xung đột **chỉ hiển thị cảnh báo kèm `sourceSheet # sourceRow` và lý do**, tuyệt đối **không tự động xóa hoặc điều chỉnh** bản ghi phân công nguồn.
