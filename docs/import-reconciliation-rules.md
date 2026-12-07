# Quy tắc Đối chiếu, Phê duyệt & Rollback Nhập Excel — DNU-FIC V1.1 Lean

## 1. Quy trình 6 bước chuẩn (`UPLOAD → PARSE → VALIDATE → PREVIEW → APPROVE → APPLY`)

1. **UPLOAD & PREVIEW (`POST /api/v1/imports`)**:
   - Người dùng có quyền (`TECH_ADMIN`, `FACULTY_LEAD`, `ACADEMIC_STAFF`, `DEPT_HEAD` trong phạm vi cho phép) chọn **Học kỳ đích** và tải lên file `.xlsx`.
   - Hệ thống tính SHA-256 của file, parse đồng thời bằng `ExcelJS`, chạy đối chiếu so với trạng thái `TeachingAssignment` hiện hành trong học kỳ đích, và lưu vào `ImportBatch` (`status = PREVIEW_READY`, `previewVersion = 1`), `ImportRow[]`, `ImportReconciliationIssue[]`.
   - Ghi nhận `AuditLog` (`IMPORT_PREVIEW_CREATED`). Không có bản ghi `TeachingAssignment` nào bị thay đổi ở bước này.
2. **APPROVE & APPLY (`POST /api/v1/imports/[id]/approve`)**:
   - Yêu cầu gửi kèm `preview_version` khớp với bản xem trước đang mở.
   - Thực hiện khóa lạc quan nguyên tử (`updateMany` với `where: { id, status: "PREVIEW_READY", previewVersion }`): nếu `count === 0`, trả ngay **`409 Conflict`** (chống race condition khi bấm duyệt đồng thời hoặc duyệt bản preview cũ).
   - Bên trong một `prisma.$transaction` duy nhất: upsert `Course`, `AcademicClass`, `CourseSection`, `Room` và tạo/cập nhật `TeachingAssignment`, đồng thời ghi `ImportLineage` cho từng thực thể chịu tác động và cập nhật batch thành `APPLIED`.
   - Nếu có lỗi database giữa transaction, toàn bộ thay đổi bị rollback tự động ở tầng PostgreSQL và batch được đánh dấu `FAILED`.

---

## 2. Khóa nghiệp vụ (`businessKey`) & Phân biệt Multi-phase với Trùng lặp

1. **Thành phần tạo `businessKey`** (chuẩn hóa NFC, viết hoa mã):
   - `courseCode`
   - `sectionNameRaw` (hoặc `classRaw + groupRaw` nếu thiếu)
   - `lecturerIdentityKey` (`lecturerCodeRaw` nếu có, hoặc `NAME:<tên không dấu>|<khoa>` nếu thiếu mã)
   - `dayOfWeek` + `sessionOfDay`
   - `phaseType` (`THEORY` / `PRACTICE` / `COMBINED` / `UNSCHEDULED`)
   - `startDate` → `endDate` (khoảng ngày của pha học)
   - `roomCodeRaw`
   - *Tuyệt đối không đưa cột `TT` hay số dòng Excel vào `businessKey`.*
2. **Phân biệt Multi-phase hợp lệ vs Dòng trùng lặp (`DUPLICATE`)**:
   - **Multi-phase hợp lệ**: Một lớp học phần có nhiều dòng tương ứng các **giai đoạn khác nhau** (khác `startDate`/`endDate`, khác `phaseType` LT/TH, khác thứ/buổi hoặc khác phòng học) → sinh ra các `businessKey` **khác nhau** → giữ nguyên cả hai dòng như phân công độc lập (`NEW` / `UNCHANGED`).
   - **Trùng lặp trong cùng file (`DUPLICATE`)**: Hai dòng trong cùng file có **cùng `businessKey`** (trùng môn, lớp, giảng viên, pha, khoảng ngày, thứ, buổi, phòng). Dòng đầu tiên được xử lý bình thường; các dòng lặp sau bị gắn `classification = DUPLICATE`, đưa vào issue `DUPLICATE_ROW`, không tự cộng dồn tiết.

---

## 3. Tám (8) Trạng thái Phân loại Dòng (`ImportRow.classification`)

| Trạng thái | Ý nghĩa | Khi Apply |
|---|---|---|
| `NEW` | Bản ghi hợp lệ mới hoàn toàn trong học kỳ đích | Tạo mới `TeachingAssignment` (`status = ACTIVE`) + ghi `ImportLineage(CREATED)` |
| `UPDATED` | Đã có `TeachingAssignment` cùng `businessKey` trong học kỳ nhưng khác thuộc tính (tiết, ngày, trạng thái...) | Cập nhật nếu `isManuallyEdited = false` + ghi `ImportLineage(UPDATED)` |
| `UNCHANGED` | Đã có bản ghi cùng `businessKey` với nội dung giống hệt (re-import idempotent) | Giữ nguyên không tạo bản sao |
| `DUPLICATE` | Trùng `businessKey` với một dòng xuất hiện trước đó trong **cùng file** | Bỏ qua khi apply (quarantine), giữ bản ghi đầu |
| `CONFLICT` | Dòng mới phát hiện trùng lịch giảng viên / phòng / lớp trong cùng học kỳ (cùng thứ, buổi, giao khoảng ngày, khác học phần) hoặc ngày không hợp lệ | Vẫn cho phép rà soát; cảnh báo rõ trong báo cáo và preview |
| `MISSING_REQUIRED_FIELD` | Thiếu trường bắt buộc (`MÃ HỌC PHẦN` hoặc `TÊN HỌC PHẦN` hoặc dữ liệu lịch lỗi nặng) | Không tạo `TeachingAssignment`, giữ trong danh sách lỗi |
| `UNRESOLVED_IDENTITY` | Trống `MÃ GIẢNG VIÊN` hoặc mã giảng viên chưa khớp danh mục đã xác minh | Tạo bản ghi ở trạng thái `lecturerId = null` (chưa gán nhân sự chính thức) kèm cảnh báo đối chiếu; tuyệt đối **không auto-merge theo tên** |
| `NOT_IN_NEW_FILE` | Bản ghi đang `ACTIVE` trong học kỳ nhưng không xuất hiện trong file mới | **Không tự động xóa**; chỉ đánh dấu cảnh báo để đối chiếu (hoặc đánh dấu `INACTIVE_NOT_IN_FILE` kèm `ImportLineage`) |

---

## 4. Chính sách Idempotency, Đối chiếu `K20` & Rollback bù trừ

1. **Idempotency khi import lại cùng file**:
   - Upload & apply lại cùng file (cùng `fileHash`) vào cùng học kỳ sẽ phân loại toàn bộ các dòng đã nhập thành `UNCHANGED` và tạo `0` bản ghi trùng lặp.
2. **Đối chiếu sheet `K20`**:
   - Khóa đối chiếu giữa `K20` và `TKB`: `(courseCode, sectionNameRaw, lecturerNameRaw/code)`.
   - Mọi bản ghi có ở `K20` mà thiếu ở `TKB` tạo `ImportReconciliationIssue(K20_ONLY)`.
   - Mọi bản ghi có ở cả hai sheet nhưng lệch số tiết, tên giảng viên hoặc phòng học tạo `ImportReconciliationIssue(TKB_K20_DIFF)`.
3. **Rollback có bù trừ (`POST /api/v1/imports/[id]/rollback`)**:
   - Chỉ áp dụng cho batch có trạng thái `APPLIED`.
   - Đọc `ImportLineage` của batch theo thứ tự ngược lại:
     - Với bản ghi `CREATED`: nếu `isManuallyEdited === false`, chuyển `status = ROLLED_BACK`. Nếu bản ghi đã bị chỉnh sửa thủ công sau import (`isManuallyEdited === true`), **bảo toàn** không xóa và ghi nhận số bản ghi được giữ nguyên vào kết quả rollback + `AuditLog`.
     - Với bản ghi `UPDATED`: nếu `isManuallyEdited === false`, khôi phục các trường từ `previousStateJson`.
   - Cập nhật batch `status = ROLLED_BACK`, `rolledBackAt = NOW()`, ghi `AuditLog(IMPORT_ROLLED_BACK)`.
