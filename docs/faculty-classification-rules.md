# Quy tắc Phân loại Giảng viên (D04) — DNU-FIC V1.1 Lean

## 1. Nhóm phân loại chuẩn & Phạm vi theo Học kỳ
- Nhóm chuẩn ban đầu: `VERIFIED_M1`, `OTHER_CORE` (tương thích `OTHER_PERMANENT`), `VISITING`, `UNKNOWN`, hỗ trợ cấu hình thêm nhóm trong bảng `employment_categories`.
- Mỗi bản ghi phân loại (`lecturer_semester_profiles`) gắn chặt theo `(lecturerId, semesterId)` kèm thời gian hiệu lực (`effectiveFrom`, `effectiveTo`), trạng thái xác minh (`UNVERIFIED`, `VERIFIED`, `APPROVED`), chứng cứ (`evidenceRef`), người xác minh (`verifiedBy`), người phê duyệt (`approvedBy`, `approvedAt`), ghi chú và lịch sử phiên bản (`version`, `AuditLog`).

## 2. Nguyên tắc bất biến
1. **Không suy diễn Cơ hữu = M1**: Cột nguồn `CH/TG = Cơ hữu` chỉ mang tính tham khảo (`sourceEmploymentRaw`). Thiếu hồ sơ đã xác minh thì mặc định là `UNKNOWN`.
2. **Bảo toàn học kỳ đã chốt**: Không cho phép ghi đè phân loại đối với học kỳ có trạng thái `APPROVED` hoặc `ARCHIVED` nếu không qua quy trình điều chỉnh/phê duyệt hợp lệ (trả `409 SEMESTER_LOCKED`).
3. **Import danh sách M1 từ Excel**: Khớp tuyệt đối theo `employeeCode` (mã nhân sự). Bản ghi trống mã hoặc không khớp bị bỏ qua/đưa vào danh sách chưa đối chiếu, tuyệt đối không auto-merge theo họ tên.
4. **Phân quyền**: Chỉ `TECH_ADMIN`, `FACULTY_LEAD`, `ACADEMIC_STAFF`, `DEPT_HEAD` trong phạm vi khoa được phép cập nhật hoặc import phân loại giảng viên.
