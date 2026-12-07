# Tài liệu Ánh xạ Dữ liệu Nhập Excel — DNU-FIC V1.1 Lean

## 1. Nguyên tắc đọc Workbook (Header-Driven, Zero Inference)

1. **Thư viện duy nhất**: `ExcelJS` chạy trực tiếp trong Next.js server-side service (`src/services/import/excel-parser.ts`). Không dùng FastAPI, Redis hay worker rời.
2. **Giới hạn an toàn upload**:
   - Dung lượng tối đa: `20 MB`.
   - Tổng số dòng dữ liệu đọc tối đa: `50,000` dòng mỗi batch.
   - Kiểm tra chữ ký file `.xlsx` (ZIP local header `PK\x03\x04`), MIME/đuôi file và cấu trúc sheet trước khi parse.
3. **Sheet nguồn & Sheet đối chiếu**:
   - **`TKB` (Nguồn chính — Bắt buộc)**: Bắt buộc phải có sheet tên `TKB`. Dữ liệu bắt đầu từ sau dòng header 2 tầng (dòng 1–2) và dòng đánh số cột (dòng 3).
   - **`K20` (Nguồn phụ — Chỉ đối chiếu)**: Nếu tồn tại sheet `K20`, parser đọc để so sánh với `TKB` và tạo `ImportReconciliationIssue` (`K20_ONLY`, `TKB_K20_DIFF`). Tuyệt đối **không tự động append** dòng của `K20` vào `TKB`.
4. **Không phụ thuộc vị trí cột cứng khi header sai lệch**:
   - Parser đọc 2 tầng header (dòng 1 + dòng 2, chuẩn hóa Unicode NFC, cắt khoảng trắng dư, xử lý ô merge theo giá trị ô master).
   - Bỏ qua dòng 3 nếu là dòng đánh số cột (`1, 2, 3...`).
   - Ánh xạ từng cột theo **tên header thực tế** (hỗ trợ các biến thể khoảng trắng / dấu câu nhẹ). Nếu thiếu bất kỳ cột bắt buộc nào trong schema, từ chối batch với lỗi `SCHEMA_MISMATCH`.
5. **Đọc đầy đủ dòng ẩn & AutoFilter**:
   - Phải đọc **toàn bộ** các dòng không trống nghiệp vụ trên `TKB`, bao gồm dòng bị ẩn (`row.hidden === true`) hoặc đang bị lọc bởi `AutoFilter`. Ghi nhận số lượng `hiddenRowCount` vào metadata batch.
6. **Xử lý ô công thức, ngày tháng, văn bản**:
   - **Công thức**: Luôn đọc **cached result** (`cell.result`), không thực thi formula engine tự chế. Nếu ô là công thức nhưng thiếu `result`, ghi nhận cảnh báo `FORMULA_NO_CACHE`.
   - **Ngày tháng**: Hỗ trợ `Date` object của Excel, Excel serial number (epoch 1900 có bù lỗi năm nhuận Excel), và chuỗi `dd/mm/yyyy` hoặc `yyyy-mm-dd`. Giá trị bất hợp lệ (ví dụ `@`, văn bản không phải ngày) được giữ nguyên dạng raw và gắn lỗi `INVALID_DATE` (không làm sập cả batch và không đoán ngày).
   - **Unicode & khoảng trắng**: Chuẩn hóa chuỗi sang `NFC`, trim đầu/cuối và gom khoảng trắng thừa. Tạo `searchName` không dấu chỉ để phục vụ tìm kiếm.

---

## 2. Quy tắc bảo mật & Chính sách dữ liệu (Policy & Privacy)

1. **Loại trừ hoàn toàn PII nhạy cảm (`AD–AF`)**:
   - Các cột `SỐ HỢP ĐỒNG` (`AD`), `SỐ BẢO HIỂM` (`AE`), `CCCD` (`AF`) bị **loại bỏ ngay tại tầng parser** và không bao giờ được ghi vào `normalizedJson`, `ImportRow`, `TeachingAssignment`, `AuditLog`, CSV export hay API response.
2. **Không suy diễn M1 (`D04`)**:
   - Giá trị cột `AC` (`CH/TG = Cơ hữu / Thỉnh giảng`) chỉ lưu vào `sourceEmploymentRaw`. Tuyệt đối **không** tự động chuyển `Cơ hữu` thành `M1 = VERIFIED_M1`; mọi giảng viên mới hoặc chưa đối chiếu giữ nguyên `m1Status = UNKNOWN`.
3. **Không quy đổi giờ chuẩn khi thiếu Policy (`D05`)**:
   - Chỉ lưu `plannedPeriods` (tiết kế hoạch nguồn) và `periodCount` (`TIẾT / buổi`). Không quy đổi sang giờ chuẩn hay giờ thực dạy (`confirmed` / `actual`) khi chưa có quy định D05 và xác nhận thực dạy D06.
4. **Định danh & Khóa chính**:
   - Không dùng cột `A (TT)` làm khóa chính.
   - Không dùng `TÊN GIẢNG VIÊN` làm định danh duy nhất (tránh gộp nhầm giảng viên trùng tên, khác mã hoặc `Lê Công Hiếu` vs `Lê Trung Hiếu`).

---

## 3. Bảng ánh xạ 47 cột chuẩn (A → AU)

| Cột | Header nguồn chuẩn hóa | Trường đích nội bộ / Xử lý | Bắt buộc / Ghi chú |
|---|---|---|---|
| A | `TT` | `sourceSequence` | Metadata thứ tự nguồn, **không** dùng làm PK hoặc business key |
| B | `KHÓA` | `cohort` | Lưu `AcademicClass.cohort` |
| C | `LỚP` | `classRaw` | Tên/mã lớp hành chính; chuẩn hóa danh sách lớp |
| D | `SĨ SỐ` | `actualEnrollment` | Số nguyên không âm (nullable) |
| E | `SĨ SỐ DỰ KIẾN` | `plannedEnrollment` | Số nguyên không âm (nullable) |
| F | `KỲ` | `curriculumTermNo` | **Không** dùng thay cho `semesterId` đích do người dùng chọn |
| G | `NGÀNH` | `programRaw` | Ngành đào tạo nguồn |
| H | `MÃ HỌC PHẦN` | `courseCode` | Bắt buộc (khi dòng có dữ liệu học phần); tra cứu/tạo `Course` |
| I | `TÊN HỌC PHẦN` | `courseName` | Bắt buộc; cảnh báo nếu khác tên cùng mã |
| J | `NHÓM` | `groupRaw` | Nhóm lớp / nhóm thực hành |
| K | `TÊN LỚP HỌC PHẦN` | `sectionNameRaw` | Thành phần chính tạo `CourseSection.code` theo kỳ |
| L | `TỔNG TC` | `credits` | Số tín chỉ (nullable) |
| M | `LÝ THUYẾT` | `courseTheoryPeriods` | Tiết định mức học phần (metadata) |
| N | `THỰC HÀNH` | `coursePracticePeriods` | Tiết thực hành định mức học phần (metadata) |
| O | `TỔNG SỐ TIẾT` | `plannedPeriods` | Tiết kế hoạch phân công của dòng |
| P | `KHOA QUẢN LÝ HỌC PHẦN` | `departmentNameRaw` | Khoa quản lý môn (khác khoa nhân sự) |
| Q | `LOẠI PHÒNG` | `roomTypeRaw` | Lý thuyết / Lab / Trực tuyến... |
| R | `GIẢNG ĐƯỜNG` | `buildingRaw` | Tòa nhà / cơ sở |
| S | `PHÒNG HỌC` | `roomCodeRaw` | Kết hợp `buildingRaw` + `roomCodeRaw` thành `Room` |
| T | `ĐỐI TƯỢNG GIẢNG DẠY` | `teachingAudienceRaw` | Metadata đối tượng |
| U | `TIẾT` | `periodCount` | Số tiết / buổi |
| V | `BUỔI THỰC TẾ VÀ THỨ` | `sessionWeekdayRaw` | Lưu để kiểm tra chéo với cột `W` và `X` |
| W | `BUỔI THỰC TẾ` | `sessionOfDay` | `Sáng` / `Chiều` / `Tối` / raw |
| X | `THỨ` | `dayOfWeek` | `2..7` hoặc `CN` (`8`) |
| Y | `MÃ GIẢNG VIÊN` | `lecturerCodeRaw` | **Giữ nguyên chuỗi & số 0 đầu**; trống → cần xử lý danh tính |
| Z | `TÊN GIẢNG VIÊN DỰ KIẾN` | `lecturerNameRaw` | Định danh tạm để đối chiếu; **không** auto-merge theo tên |
| AA | `HỌC HÀM/HỌC VỊ` | `degreeRaw` | Metadata học vị nguồn |
| AB | `CHUYÊN MÔN TỐT NGHIỆP` | `specializationRaw` | Metadata chuyên môn nguồn |
| AC | `CH/TG` | `sourceEmploymentRaw` | Lưu nguyên gốc, **không** suy ra `M1` |
| AD | `SỐ HỢP ĐỒNG` | **BỎ QUA (PII REDACTED)** | Không đọc, không lưu, không log |
| AE | `SỐ BẢO HIỂM` | **BỎ QUA (PII REDACTED)** | Không đọc, không lưu, không log |
| AF | `CCCD` | **BỎ QUA (PII REDACTED)** | Không đọc, không lưu, không log |
| AG | `HÌNH THỨC THI` | `examTypeRaw` | Metadata hình thức thi |
| AH | `THỜI GIAN THI` | `examTimeRaw` | Metadata thời gian thi |
| AI | `HÌNH THỨC HỌC` | `learningModeRaw` | Offline / Online / Kết hợp |
| AJ–AO | `LT - Giai đoạn học` → `LT - Thời gian kết thúc` | `theorySchedule` | Giai đoạn, số tuần, tuần đầu/cuối, ngày bắt đầu/kết thúc LT |
| AP–AU | `TH - Giai đoạn học` → `TH - Thời gian kết thúc` | `practiceSchedule` | Giai đoạn, số tuần, tuần đầu/cuối, ngày bắt đầu/kết thúc TH |
