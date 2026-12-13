# Phân tích biến động học vụ V2.1.1

## Nguồn và giới hạn

Lịch sử lấy observation/snapshot tổng hợp đã lưu; generator không tải dữ liệu mới từ ESSoft. Các mốc gắn ID, thời điểm kết thúc tạo tổng hợp, thời điểm nhập, content hash, metric/schema version và nguồn có sẵn. `generated_at` là thời điểm tổng hợp; không đồng nghĩa thời điểm dữ liệu nghiệp vụ thay đổi. Thời gian hiển thị/chọn ngày theo `Asia/Ho_Chi_Minh`. Không suy danh tính sinh viên từ tổng hợp theo lớp.

Không kết luận xu hướng thật nếu không có tối thiểu hai observation độc lập, tương thích và đủ coverage. Snapshot giống nội dung có thể khác observation ID theo thời điểm, nhưng chỉ delta bằng 0 nếu hai mốc qua kiểm tra tương thích. Một bản snapshot không tạo được delta.

## Chọn kỳ và mốc

`src/lib/academic-periods.ts` chuẩn hóa ngày quan sát theo múi giờ `Asia/Ho_Chi_Minh`; tuần từ thứ Hai đến Chủ nhật, tháng theo tháng dương lịch. Ngày bắt đầu/kết thúc là ngày địa phương bao gồm cả hai đầu; không so timestamp với nửa đêm UTC làm rơi quan sát cuối ngày. Năm nhuận và chuyển năm xử lý bằng ngày lịch UTC sau khi date-only đã xác định. Bộ chọn giới hạn tối đa 93 kỳ một yêu cầu.

- Ngày/tuần/tháng: mỗi kỳ chọn observation mới nhất thực tế trong khoảng; kỳ hiện tại được đánh dấu đang mở.
- Khoảng tùy chọn: điểm A là observation đầu tiên trong ngày bắt đầu; B là observation cuối cùng trong ngày kết thúc. Cùng ngày/cùng observation không phải hai mốc độc lập.
- Hai snapshot: chọn A trước B theo thứ tự thời gian; bỏ trống A lấy mốc liền trước B, bỏ trống B lấy mốc mới nhất. ID ngoài catalog hoặc thứ tự ngược bị từ chối.
- Kỳ học kỳ/năm học: dùng calendar entry theo đúng cohort, kỳ và nguồn; mỗi kỳ có điểm quan sát đầu và cuối. Giao diện ghi ngày snapshot thực tế, lịch áp dụng, đầu/cuối lịch và số ngày lệch biên khi có dữ liệu.

### Preset so sánh

Các preset dựng hai cửa sổ liền nhau (kỳ hiện tại có thể chưa kết thúc), rồi chọn observation mới nhất có trong từng cửa sổ. Chúng không cam kết chọn cùng thứ/ngày giữa hai kỳ; xem timestamp dữ liệu thực tế trước khi diễn giải.

| Preset | Cửa sổ |
|---|---|
| `THIS_WEEK` | Tuần trước trọn vẹn và tuần hiện tại đến hôm nay. |
| `LAST_COMPLETE_WEEK` | Hai tuần trọn vẹn gần nhất, không gồm tuần hiện tại. |
| `THIS_MONTH` | Tháng dương lịch trước và tháng hiện tại đến hôm nay. |
| `LAST_COMPLETE_MONTH` | Hai tháng trọn vẹn gần nhất, không gồm tháng hiện tại. |
| `MONTH_TO_DATE` | Từ ngày đầu tháng đến hiện tại; kỳ dùng trong phân tích, không tạo thêm mốc giả. |
| `SEMESTER_TO_DATE` | Từ đầu đến hiện tại của calendar học kỳ đang chứa hôm nay, đúng cohort. |
| `PRIOR_SEMESTER` | Calendar học kỳ trước đã cấu hình cùng phạm vi. |

Preset học kỳ cần calendar hợp lệ; không có current/prior term thì server từ chối lựa chọn. Nếu snapshot thiếu trong một kỳ, điểm của kỳ đó là `N/A`/missing; không tự thay bằng kỳ cũ gần nhất và không nối đường qua khoảng thiếu. API giữ các kỳ rỗng để giao diện có thể hiển thị trạng thái thiếu.

## Thống kê và cách hiểu delta

Danh mục chỉ số và nguồn: `METRIC_REGISTRY.md`. Tỷ lệ toàn phạm vi tính từ tổng số đếm (weighted aggregate), không lấy trung bình tỷ lệ lớp. Delta là so sánh hai tồn lượng tại thời điểm chụp, không phải số sự kiện phát sinh trong khoảng.

- Số lượng: `Δ = B − A`.
- Tương đối: `100 × (B − A) / A` chỉ khi A khác 0 và cả hai giá trị hợp lệ. Với A=0, giao diện có thể ghi “Mới xuất hiện” khi B>0, nhưng phần trăm tương đối là N/A; B=0/A=0 vẫn N/A.
- Tỷ lệ: active/withdrawn/graduated = `100 × tổng trạng thái / tổng sĩ số` ở từng mốc. Điểm phần trăm = tỷ lệ B − tỷ lệ A (giá trị phần trăm, không nhân 100 lần nữa).
- `NULL`, thiếu metric/coverage, kỳ không có observation hoặc không tương thích: giá trị/delta tương ứng `N/A`, không biến thành zero.

Trước delta/ranking, `comparison()` kiểm tra observation, status, scope/scope version/mapping version/class count/source coverage khi các metadata đó có mặt, schema/metric version, định danh/thành viên lớp, tập lớp được chọn và coverage từng metric. Nếu thiếu trường dữ liệu của một lớp trong phạm vi thì tổng/delta metric đó không được trình bày như một tổng đủ. Báo cáo định kỳ còn kiểm tra đủ 67 lớp và trạng thái ba nguồn `qlsinhvien`, `nhapdiem`, `klgd`.

Sĩ số/trạng thái là stock. Học lại/thi lại là lượt/dòng, không phải số người duy nhất. `debt`/`risk` là tạm tính. `decisions` đếm quyết định có kỳ hợp lệ, không giải thích được biến động ròng. Không cộng snapshot ngày thành tổng tháng, không kết luận chuyển trạng thái/danh tính từ delta tổng hợp.

## Lịch học kỳ và năm học

`ESSOFT_ACADEMIC_CALENDAR` là JSON phía server, entry gồm `year`, `code`, `name`, `start`, `end`, `cohort`, `verified`, `source`; ngày `YYYY-MM-DD`, cohort là K15–K20 hoặc `null` cho phạm vi toàn khoa. `code=YEAR` biểu thị năm học; code khác dùng kỳ học kỳ. Tối đa 200 entry; ngày phải hợp lệ, end không trước start. `verified=true` đòi hỏi source không rỗng (tối đa 200 ký tự). Cấu hình trùng kỳ hoặc khoảng chồng lấn trong cùng loại/phạm vi bị loại và tạo issue; phạm vi cohort và toàn khoa không được trộn ngầm khi chọn lịch.

Ứng dụng không tự tạo ngày chính thức. Hash lịch chuẩn hóa được lưu thành `calendarVersion` trên báo cáo cùng entry đã dùng, nên sửa cấu hình không làm đổi report cũ. Nếu chưa verified/có source hoặc cấu hình có issue, báo cáo học kỳ/năm học không đạt điều kiện `FINALIZED`; tuần/tháng vẫn có thể chạy. Khoảng tùy chọn gắn `UNVERIFIED`, không khẳng định là học kỳ chính thức. Tài liệu baseline V2.1 ghi chưa có lịch chính thức; kiểm tra lại cấu hình được duyệt trước khi vận hành.

## Kho báo cáo và tái lập

Kho báo cáo lưu ID snapshot/content hash, versions, scope, period, lịch, revision và notes. Mở chi tiết không tính lại từ dữ liệu hiện hành. **Tải Excel** lấy bytes gốc, kiểm lại checksum. **Xem biến động** dùng A/B snapshot đã ghim. Endpoint legacy `GET /api/v1/essoft/trends?report=UUID` replay workbook từ metadata legacy và các snapshot đã lưu; đó là tái sinh, không phải artifact gốc, và không cam kết ZIP trùng byte. Xem `REPORT_ARCHIVE.md` cho lifecycle và giới hạn reconcile.

## Giao diện

Bốn phân khu xu hướng/kho báo cáo nằm trong tab Biến động. Bộ lọc kỳ, cohort, metric và snapshot giữ state trong URL. Bảng biến động nhóm theo khoa/khóa/lớp; mở lớp để xem chi tiết, hiển thị timestamp thật, coverage và lý do chặn delta. Lưới archive hiển thị kỳ, ngày dữ liệu thực tế, số lớp/tổng hồ sơ, trạng thái, ngày tạo, revision; search/sort chỉ trên các trang đã tải. Empty state không bơm báo cáo mẫu.

Không tuyên bố xu hướng giả lập là chuỗi dữ liệu thật. Kế hoạch/đo benchmark fixture xem `ARCHIVE_BENCHMARK.md`; fixture không thay staging hay UAT.
