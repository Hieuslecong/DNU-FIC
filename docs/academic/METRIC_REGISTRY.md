# Danh mục chỉ số học vụ

Định nghĩa gốc nằm ở `src/lib/academic.ts` (phép tổng hợp dòng/lớp) và `src/lib/academic-periods.ts` (tỷ lệ, coverage, delta và tính tương thích). Phạm vi dữ liệu ứng dụng hiện tại là summary `CNTT-K15-K20`, 67 lớp; không chứa mã cá nhân. Mỗi report ghim metric version lấy từ snapshot, template version và source hashes; không hard-code lại KPI vào scheduler.

| ID | Chỉ số | Đơn vị | Cách tổng hợp | Nguồn | Hạn chế |
|---|---|---|---|---|---|
| `total` | Sĩ số | hồ sơ | Tổng enrollment của lớp trong snapshot | QLSV · enrollment | Bao gồm hồ sơ đã tốt nghiệp/ngừng học theo nguồn. |
| `active` | Đang học | hồ sơ | Tổng status “Đang học” | QLSV · status_counts | Tồn lượng tại thời điểm chụp. |
| `leave` | Bảo lưu | hồ sơ | Tổng status “Bảo lưu” | QLSV · status_counts | Tồn lượng tại thời điểm chụp. |
| `withdrawn` | Thôi học | hồ sơ | Tổng status “Thôi học” | QLSV · status_counts | Không coi delta là số người thôi học trong kỳ. |
| `drop` | Bỏ học | hồ sơ | Tổng status “Bỏ học” | QLSV · status_counts | Tồn lượng tại thời điểm chụp. |
| `graduated` | Tốt nghiệp | hồ sơ | Tổng status “Tốt nghiệp” | QLSV · status_counts | Tồn lượng tại thời điểm chụp. |
| `other` | Khác | hồ sơ | Tổng status “Khác” | QLSV · status_counts | Tồn lượng tại thời điểm chụp. |
| `repeat` | Học lại | lượt | Tổng dòng Học lại | Nhập điểm · coverage.rows | Không phải người duy nhất; người có thể có nhiều lượt. |
| `resit` | Thi lại | lượt | Tổng dòng Thi lại | Nhập điểm · coverage.rows | Không phải người duy nhất; người có thể có nhiều lượt. |
| `debt` | Tín chỉ nợ tạm tính | tín chỉ | Tổng provisional debt theo quy tắc nguồn, cặp `Ma_sv + Ky_hieu` | Nhập điểm | Có thể hoàn thành sau thi lại; không phải kết luận tốt nghiệp. |
| `risk` | Vượt ngưỡng tạm tính | hồ sơ cảnh báo nguồn | Tổng `students_at_risk` theo lớp | Nhập điểm | Dùng số nguồn đã phân loại; không tự tái phân loại. |
| `missing` | Thiếu mã trong lịch sử | hồ sơ | Tổng số thiếu theo lớp | QLSV · history_missing_code_by_class | Có thể thiếu lịch sử quyết định. |
| `mismatch` | Lệch dữ liệu | lớp | Đếm lớp có số liên quan vượt sĩ số hoặc lớp rỗng nhưng có phát sinh | QLSV và Nhập điểm | Chỉ báo cần đối soát, không tự loại dòng. |
| `decisions` | Quyết định có kỳ hợp lệ | lượt | Tổng decision timeline theo lớp | QLSV · decision_timeline | Không bằng delta stock. |
| `activeRate` | Tỷ lệ đang học | % | `100 × Σactive / Σtotal` | QLSV | Weighted toàn phạm vi; tổng sĩ số 0 hoặc thiếu mẫu số → N/A. |
| `withdrawnRate` | Tỷ lệ thôi học | % | `100 × Σwithdrawn / Σtotal` | QLSV | Weighted toàn phạm vi; mẫu số 0/thiếu → N/A. |
| `graduatedRate` | Tỷ lệ tốt nghiệp | % | `100 × Σgraduated / Σtotal` | QLSV | Weighted toàn phạm vi; mẫu số 0/thiếu → N/A. |

Các giá trị tùy chọn chưa có trong nguồn được giữ `null`, không đổi thành 0. Hàm `sum()` có thể cộng các giá trị học vụ đã biết để phục vụ kiểm tra nội bộ; trước khi so sánh, `value()`/`comparison()` yêu cầu đủ dữ liệu của mọi dòng trong scope đối với metric tương ứng. Vì vậy tổng biết một phần không được coi là tổng đủ coverage.

## Công thức biến động

Ký hiệu A là mốc trước, B là mốc sau, mỗi giá trị chỉ dùng sau khi tương thích/coverage được xác nhận.

| Trường | Công thức | Trường hợp không có kết quả |
|---|---|---|
| Giá trị tồn lượng | Giá trị snapshot tại A/B | Không có snapshot/metric hoặc không đủ scope → N/A |
| `delta` | `B − A` | Missing hoặc mismatch scope/version/coverage → N/A |
| `relative` | `100 × (B − A) / A` | `A=0`, giá trị null/thiếu → N/A. UI có thể ghi “Mới xuất hiện” nếu A=0 và B>0; không biến tỷ lệ thành vô cực. |
| Rate | `100 × Σnumerator / Σtotal` tại từng mốc | `Σtotal=0`, null hoặc coverage thiếu → N/A |
| Chênh lệch điểm phần trăm | `rate(B) − rate(A)` | Hai rate không hợp lệ/không tương thích → N/A |
| Coverage | Lớp có dữ liệu metric / lớp trong điểm đang xét | Được hiển thị cả hai phía; không coi tỷ lệ coverage là delta kết quả. |

Tỷ lệ được tính lại từ tổng tử số/mẫu số của phạm vi đã lọc; không lấy trung bình cộng tỷ lệ lớp. Với biến động của rate, delta có đơn vị điểm phần trăm (đpt), không phải phần trăm tương đối. Chỉ tính relative khi mẫu số A khác 0.

## Điều kiện tương thích

Trước delta, ranking, đường biểu đồ hoặc export, code kiểm tra hai observation tồn tại, ID khác nhau, status `ok`/`unchanged`, phạm vi/scope version/mapping version/classCount/source coverage khi được cung cấp, schema version, metric version, membership và định danh lớp (ID/cohort/name), tập lớp sau filter và coverage của metric. Nếu optional metadata không có ở cả hai observation, việc so sánh trường tùy chọn đó không tự chứng minh tính tương thích; generator báo cáo còn đối chiếu scope dữ liệu summary, đủ 67 lớp, trạng thái ba nguồn và metric/schema version.

- Snapshot thiếu ở một tuần/tháng không được lấp từ kỳ trước hoặc sau.
- Cùng observation không tạo delta.
- Không xếp hạng metric có missing values/khác membership.
- `repeat`/`resit` là số lượt/dòng, không phải số người duy nhất.
- `debt`/`risk` giữ nhãn tạm tính.
- Snapshot là stock; `delta` không phải đếm sự kiện thực tế hoặc chuyển trạng thái.
- Không cộng snapshot hàng ngày thành tổng kỳ.

## Chỉ báo chất lượng bổ trợ

`invalidPeriods` lấy `decisions_without_valid_period` từ summary và dùng ghi chú chất lượng/báo cáo; đây không phải key trend trong `keys`. Tương tự `status_share` là cách diễn đạt tỷ trọng từ các count/rate, không phải key riêng hiện tại. Excel và UI dùng danh mục metric đã đăng ký; số liệu xuất không tính lại công thức Excel dựa trên bộ lọc người dùng.
