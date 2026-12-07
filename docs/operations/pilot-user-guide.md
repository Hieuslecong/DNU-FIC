# Hướng dẫn vận hành Pilot — DNU-FIC V1.1.0-RC.3 (Internal Pilot Guide)

**Phạm vi áp dụng**: Pilot nội bộ tại Khoa / Trường trên hạ tầng kiểm soát (`127.0.0.1` + reverse proxy TLS hoặc mạng VPN nội bộ).  
**Phân loại**: Pilot / Controlled Staging — **Chưa mở Public Production** (`D04`, `D05`, `D09`, `D10` vẫn ở trạng thái chờ phê duyệt chính thức).

---

## 1. Cấu trúc 6 Menu chính & Hồ sơ Giảng viên 360°

| # | Menu UI | Đường dẫn | Mục đích chính |
| :---: | :--- | :--- | :--- |
| 1 | **Tổng quan** | `/dashboard` | KPI tổng hợp kỳ/tuần, trạng thái chất lượng dữ liệu, cảnh báo xung đột & tiến độ |
| 2 | **Giảng viên** | `/faculty` | Danh bạ giảng viên (`VERIFIED`/`PROVISIONAL`), xuất CSV (ghi `AuditLog`), mở nhanh Faculty 360° (`/faculty/[id]`) 5 tab |
| 3 | **Lịch & Điều phối** | `/schedule` | Lịch tuần (Chế độ Thẻ / Bảng / In A4), phát hiện trùng phòng/trùng GV, Upload & Đối soát Excel TKB/K20, Điều phối phân công |
| 4 | **Giờ giảng & Định mức** | `/workload` | Thống kê tiết kế hoạch vs thực giảng, xác nhận giảng dạy, cấu hình/preview Policy (`D05`) |
| 5 | **Khảo sát & Đánh giá** | `/quality` | Khảo sát ẩn danh (`Min = 5` phản hồi trước khi công bố), Tự đánh giá & Phê duyệt đánh giá cuối kỳ |
| 6 | **Báo cáo** | `/reports` | Trung tâm 9 báo cáo chuẩn hóa (`Preview` & Export Excel/CSV kèm watermark/disclaimer) |
| — | **Cài đặt** | `/settings` | Quản trị học kỳ/tuần học, chính sách (`PolicyVersion`), nhật ký kiểm toán (`AuditLog`) & Chất lượng dữ liệu |

---

## 2. Phân quyền theo vai trò Pilot (RBAC)

| Vai trò (`RoleCode`) | Phạm vi mặc định | Quyền thao tác chính | Giới hạn bảo mật quan trọng |
| :--- | :--- | :--- | :--- |
| `TECH_ADMIN` | Toàn trường (`ALL`) | Quản trị hệ thống, học kỳ, audit log, chính sách | Không dùng cho tác vụ nhập điểm/chấm công thường nhật |
| `FACULTY_LEAD` | Toàn khoa / Toàn trường | Xem toàn bộ KPI, phê duyệt Import/Policy/Evaluation, xuất báo cáo | Chỉ thấy dữ liệu trong phạm vi khoa được gán (`DEPARTMENT`) hoặc `ALL` |
| `DEPT_HEAD` | Bộ môn / Khoa (`DEPARTMENT`) | Phê duyệt TKB, xác nhận tiết giảng, điều phối lịch, review đánh giá trong khoa | Bị chặn 403/404 nếu truy cập hoặc export khoa khác |
| `ACADEMIC_STAFF` | Khoa / Toàn trường | Upload TKB/K20, đối soát `UNRESOLVED_IDENTITY`, điều phối lịch | Bắt buộc Preview trước Apply; không tự hợp nhất giảng viên trùng tên |
| `QA_OFFICER` | Đảm bảo chất lượng | Quản lý form khảo sát, điều hành chiến dịch & kiểm duyệt ẩn danh (`MODERATION`) | Không xem được dữ liệu lương/cá nhân nhạy cảm (`AD–AF`); bị khóa dữ liệu dưới ngưỡng `N < 5` |
| `AUDITOR` | Kiểm toán (`ALL`) | Đọc toàn bộ `AuditLog`, báo cáo, dữ liệu chất lượng | Chế độ chỉ đọc — không được tạo/sửa dữ liệu nghiệp vụ hoặc xóa log |
| `LECTURER` | Cá nhân (`SELF`) | Xem lịch dạy, tự xác nhận tiết, tự đánh giá học kỳ, xem khảo sát đã công bố | Chỉ xem đúng hồ sơ của mình (bị chặn IDOR nếu đổi `lecturer_id`) |

---

## 3. Quy trình Cấp tài khoản Pilot An toàn (Không dùng mật khẩu Demo)

- `prisma/seed.ts` **bị khóa cứng (`SECURITY_BLOCK`)** khi `NODE_ENV=production` hoặc `ENVIRONMENT=production` nhằm ngăn tài khoản demo tồn tại trên môi trường thật.
- Để tạo tài khoản Pilot ban đầu trên môi trường Pilot sạch:
  1. Đảm bảo đã chạy migration `0001–0008` và [setup-db-roles.sql](file:///home/aiot-ws1/DNU-FIC/prisma/scripts/setup-db-roles.sql).
  2. Chạy script nội bộ tạo tài khoản bằng `hashPassword` (tối thiểu 12 ký tự, duy nhất cho từng cán bộ) kèm `isSynthetic: false` và gán đúng `Role` + `UserScope` (`ALL` hoặc `DEPARTMENT` hoặc `SELF` gắn `lecturerId`).
  3. Yêu cầu người dùng đổi mật khẩu sau lần đăng nhập đầu tiên và kiểm tra `AUTH_SECRET` (`>= 32` bytes), `TRUST_PROXY` (chỉ đặt `"true"` khi đứng sau Nginx/Caddy reverse proxy tin cậy).

---

## 4. Vận hành Quy trình Cốt lõi hàng tuần

### 4.1. Trước khi Upload / Cập nhật TKB (`IMPORT`)
1. **Sao lưu DB trước thay đổi**:
   ```bash
   docker exec dnu-fic-db pg_dump -U dnu_fic -d dnu_fic -Fc -Z 6 > backup_pre_tkb_$(date +%Y%m%d_%H%M).dump
   ```
2. Vào **Lịch & Điều phối → Upload Excel**, tải file `.xlsx` (hệ thống tự tách và **loại bỏ hoàn toàn** các cột PII `AD–AF` gồm số hợp đồng, BHXH, CCCD — không lưu vào DB hay log).
3. Kiểm tra màn hình **Preview**: xem kỹ `NEW`, `UPDATED`, `DUPLICATE` (dòng trùng khóa nghiệp vụ sẽ gộp idempotent), `CONFLICT`, và `UNRESOLVED_IDENTITY`.
4. Bấm **Phê duyệt & Áp dụng (`Approve`)**. Nếu phát hiện sai sót ngay sau khi apply, dùng chức năng **Rollback Import Batch** hoặc đối soát từng nhóm ở tab **Chất lượng dữ liệu**.

### 4.2. Xử lý Giảng viên chưa xác định danh tính (`UNRESOLVED_IDENTITY`)
- Các dòng TKB trống mã GV hoặc mã chưa có trong hồ sơ K20/hệ thống được giữ `lecturer_id = null`, **không bao giờ tự gộp theo tên** (tránh gộp nhầm người trùng tên).
- Các thực thể chưa khớp danh tính vẫn hiển thị đúng trên **Lịch tuần** và **Chất lượng dữ liệu**, nhưng **không bị đếm nhầm vào danh sách giảng viên chính thức / Verified M1**.

### 4.3. Lưu ý các Dữ liệu Chờ Phê duyệt Chính thức (`D04`, `D05`, `D09`, `D10`)
- **`D04` (Phân loại M1)**: Hiển thị **`UNKNOWN`** / `CHƯA XÁC MINH` cho tới khi cán bộ import hoặc cập nhật phân loại chính thức.
- **`D05` (Định mức chuẩn giờ)**: Chỉ số giờ chuẩn quy đổi giữ **`null` / `POLICY_NOT_CONFIGURED`** cho tới khi `PolicyVersion` được phê duyệt chính thức.
- **`D09` (Đồng bộ bên ngoài)**: Chỉ hiển thị chế độ nội bộ (`DISABLED_PENDING_D09` / `INTERNAL_ONLY_UNSYNCED`).
- **`D10` (Khung đánh giá chính thức)**: Chưa xuất hiện kết luận xếp loại cuối cùng chính thức (`DRAFT_PENDING_D10` / `POLICY_NOT_CONFIGURED`).

---

## 5. Xử lý sự cố & Rollback nhanh

- Kiểm tra nhanh sức khỏe dịch vụ: `GET http://127.0.0.1:3001/api/v1/health` (kỳ vọng `200 OK`, `database: "ok"`).
- Nếu phát hiện lỗi nghiêm trọng sau nâng cấp hoặc import nhầm không rollback được qua UI, thực hiện khôi phục theo [backup-restore.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/backup-restore.md) và [rollback-runbook.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/rollback-runbook.md).
- Ghi nhận phản hồi Pilot từ người dùng thật vào biểu mẫu [uat-checklist.md](file:///home/aiot-ws1/DNU-FIC/docs/operations/uat-checklist.md).
