# Quy tắc Chính sách Định mức & Quy đổi Giờ chuẩn (D05) — DNU-FIC V1.1 Lean

## 1. Kiến trúc Phiên bản Chính sách (`PolicyVersion`)
- Vòng đời trạng thái: `DRAFT` → `APPROVED` → `SUPERSEDED` / `ARCHIVED`.
- Chỉ chính sách ở trạng thái `APPROVED` (và trong dải `effectiveFrom..effectiveTo`, khớp `semesterId` hoặc `academicYearId`, khớp `employmentCategory` hoặc `ALL`, không đánh dấu `isSynthetic` khi chạy báo cáo chính thức) mới được dùng để tính giờ chuẩn chính thức.
- Chính sách `DRAFT` chỉ dùng trong **Preview Calculation** (`POST /api/v1/policies/[id]/preview`) để xem trước tác động trước khi phê duyệt.
- Không sửa hồi tố học kỳ đã chốt (`APPROVED` / `ARCHIVED`). Khi phê duyệt chính sách mới trùng phạm vi + nhóm nhân sự, hệ thống tự động chuyển chính sách `APPROVED` trước đó sang `SUPERSEDED` kèm `supersededById` và `AuditLog`.

## 2. Rule Schema Xác định (Zod Validated — Zero `eval()`)
Mỗi `configJson` phải tuân thủ `WorkloadPolicyConfigSchema`:
- `baseTargetHours`: Định mức gốc (giờ chuẩn, số thập phân chính xác >= 0). Không tự chia đôi định mức năm học cho hai học kỳ; nếu cấu hình `scopeType = "ACADEMIC_YEAR"`, phải khai báo rõ `yearTargetHours` hoặc `semesterShareRatio` tường minh.
- `maxPermittedHours`: Giới hạn giờ tối đa được phép (nullable).
- `theoryFactor` & `practiceFactor`: Hệ số quy đổi LT / TH (bắt buộc khai báo tường minh trong chính sách; tuyệt đối không mặc định bằng `1` khi thiếu chính sách).
- `classSizeTiers`: Mảng ngưỡng sĩ số `{ minStudents, maxStudents?, factor }` áp dụng theo sĩ số lớp học phần nếu được phê duyệt.
- `reductionRules`: Mảng quy tắc giảm trừ định mức `{ code, label, roleFilter?, reductionHours?, reductionPercent? }` (ví dụ kiêm nhiệm quản lý bộ môn / đề tài nghiên cứu).
- `roundingScale`: Số chữ số thập phân làm tròn (`2` mặc định, số học `Decimal` fixed-point `SCALE = 10000n`).
