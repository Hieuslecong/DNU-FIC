# Kiểm tra chất lượng dữ liệu học vụ CNTT

Nguồn kiểm tra là `app/PM MOI/DIEM/ess-sync/sync_pipeline/output/latest.json` chụp lúc 22 giờ 47 phút 56 giây ngày 12/12/2026 tại Việt Nam. Các con số dưới đây chỉ áp dụng cho bản chụp này. Không dùng báo cáo để quyết định học vụ cá nhân.

## Kiểm tra phạm vi và tính nhất quán

| Nội dung | Kết quả | Diễn giải |
|---|---|---|
| Khóa 15 đến 20 | Đạt | Số lớp lần lượt là 5, 7, 16, 18, 14 và 7. Danh mục, danh sách lớp và độ phủ Nhập điểm đều có 67 ID riêng biệt. Có 67 tên lớp khác nhau. |
| Trạng thái | Đạt về số học | 1.994 đang học + 128 bảo lưu + 534 thôi học + 0 bỏ học + 339 tốt nghiệp + 1 khác = 2.996 hồ sơ. Cần xác minh trạng thái khác của CNTT 19 - 08. |
| Lịch sử quyết định | Thiếu một phần | 1.097 lượt có kỳ ở 17 mốc thời gian, khớp tổng theo lớp. Có 2 quyết định không có kỳ hợp lệ. Còn 14 hồ sơ tại 9 lớp thiếu mã để tra lịch sử. Giữ các hồ sơ trong sĩ số, không suy diễn số quyết định còn thiếu. |
| Nhập điểm | Đạt về số học | 1.847 lượt học lại + 530 lượt thi lại = 2.377 dòng. Tổng các lớp có số liệu là 6.261 tín chỉ tạm tính và 291 sinh viên vượt ngưỡng, khớp nguồn. Không cộng bảng 20 môn hàng đầu để tính tổng khoa. |
| Khối lượng giảng dạy | Độ phủ hạn chế | Nguồn báo tổng 0 nhưng trả 45 dòng của nhiều khoa. Chỉ một dòng khoa CNTT ở học kỳ 3 năm học 2024–2025. Không dùng tổng 45 dòng làm số riêng của CNTT. |

## Sai lệch cần xử lý

- **Ưu tiên cao.** KHMT 20 - 01 có 0 hồ sơ QLSV. Nhập điểm có 6 sinh viên liên quan, 9 lượt học lại, 9 lượt thi lại, 53 tín chỉ tạm tính và 3 người vượt ngưỡng. Giữ các phát sinh kèm cờ lệch nguồn. Cần xác minh thời điểm chụp, mã lớp và lịch sử chuyển lớp trước khi tính tỷ lệ.
- **Độ phủ.** CNTT 19 - 11 và CNTT 19 - 12 thiếu chương trình đào tạo, danh sách trống. Nguồn đánh dấu `empty_roster_no_program`. Để trống dữ liệu học vụ cho hai lớp. Ba lớp chuyên ngành khóa 18 khác có sĩ số 0 và kết quả tra cứu 0 nên giữ số 0.
- **Khử trùng.** Mã sinh viên và ký hiệu học phần là khóa tính tín chỉ tại nguồn. Kiểm tra lại ID lớp và đối chiếu tổng độc lập thành công. Dữ liệu tổng hợp không cho phép xác minh lại từng cặp, phát hiện trùng người giữa các lớp hay xác nhận một học phần đã trả nợ. Các lượt học lại và thi lại không tương đương số sinh viên riêng biệt.
- **Mẫu số.** 291 trên 2.996 chỉ là phép chia giữa số đếm nguồn và toàn bộ hồ sơ, gồm cả hồ sơ đã tốt nghiệp và ngừng học. Không công bố tỷ lệ nguy cơ chính thức. Chưa đủ dữ liệu xác định bao nhiêu người vượt ngưỡng đang học.

## Bằng chứng

Đã tạo tệp Excel bằng ExcelJS từ 67 lớp, đọc XML của 6 trang và xác nhận tổng số, bộ lọc, cố định tại B7 và 8 thanh dữ liệu. Kiểm thử `tests/academic.test.ts` đọc lại tệp qua ExcelJS với tập con, kiểm tra tỷ lệ có trọng số, ô trống, số 0, lớp trùng và sai lệch nguồn. Chưa kiểm tra giao diện Excel Desktop.
