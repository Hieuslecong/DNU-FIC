# 04 — Đặc tả nhập Excel và kiểm chứng dữ liệu gốc
## 1. Source audit đã thực hiện
File: `TKB kỳ 2 2026-2027 (22-11) - Thêm lớp tín chỉ.xlsx` (tên gốc có Unicode tổ hợp). SHA-256: `1e2fb56a3abd99f9efcf4ca135125f079d471095b8004ba765501fe6df413cca`. Kiểm tra trực tiếp cấu trúc OOXML của workbook trong phiên tạo tài liệu, không chỉnh sửa file gốc; không sao chép CCCD, số bảo hiểm, số hợp đồng vào bộ đặc tả.

| Kiểm chứng | Kết quả |
|---|---|
| TKB | 3.878 dòng học phần từ dòng 4–3881; 47 cột A:AU |
| K20 | 47 dòng học phần từ dòng 3–49; dimension có thể kéo đến dòng 2790 do định dạng |
| TKB filter | Cột P = Công nghệ thông tin; Z = Lê Trung Hiếu; 3.865 dòng dữ liệu ẩn, 13 hiển thị |
| TKB dòng 1–2 | Hai tầng header; dòng 3 đánh số cột, không phải học phần |
| K20 dòng 1–2 | Hai tầng header; dữ liệu bắt đầu dòng 3 |
| Khoa quản lý học phần CNTT | 296 dòng TKB; không phải số GV thuộc khoa |
| Tên giảng viên không trống phân biệt | 271 trên sheet TKB; không phải số định danh nhân sự đã xác minh |
| Mã giảng viên trống | 2.130 dòng TKB; không phải tất cả đều lỗi |
| Lê Công Hiếu (tên chính xác) | 14 dòng, 135 tiết kế hoạch, 27 buổi khai triển, 6 lớp học phần, 3 mã môn; CH/TG = Cơ hữu, M1 chưa xác minh |

Sheet `K20` là nguồn phụ cần đối chiếu, không append vào TKB. Không coi tên học kỳ trong filename hoặc cột F là bằng chứng tuyệt đối về học kỳ quản trị; người nhập phải xác nhận. Số dòng chỉ là baseline kiểm thử cho file hash này, không hardcode để xử lý file mới.

## 2. Mapping đầy đủ 47 cột
| Cột | Header nguồn | Đích / xử lý |
|---|---|---|
| A | TT | source_sequence, không làm PK |
| B | KHÓA | cohort |
| C | LỚP | academic_class_code_raw, có thể nhiều lớp |
| D | SĨ SỐ | actual_enrollment nullable |
| E | SĨ SỐ DỰ KIẾN | planned_enrollment nullable |
| F | KỲ | curriculum_term_no raw, không phải semester_id |
| G | NGÀNH | program_raw |
| H | MÃ HỌC PHẦN | course_code |
| I | TÊN HỌC PHẦN | course_name |
| J | NHÓM | group_raw |
| K | TÊN LỚP HỌC PHẦN | section_name_raw, candidate source key scoped kỳ |
| L | TỔNG TC | credits |
| M | LÝ THUYẾT | course_theory_periods, không mặc định assigned LT |
| N | THỰC HÀNH | course_practice_periods, không mặc định assigned TH |
| O | TỔNG SỐ TIẾT | assigned_periods nguồn, validate theo lịch |
| P | KHOA QUẢN LÝ HỌC PHẦN | course_department_raw, khác khoa nhân sự |
| Q | LOẠI PHÒNG | room_type |
| R | GIẢNG ĐƯỜNG | building_raw |
| S | PHÒNG HỌC | room_raw |
| T | ĐỐI TƯỢNG GIẢNG DẠY | teaching_audience_raw |
| U | TIẾT | periods_per_session |
| V | BUỔI THỰC TẾ VÀ THỨ | session_weekday_raw để kiểm tra chéo |
| W | BUỔI THỰC TẾ | session |
| X | THỨ | weekday (2=Mon…7=Sat; CN theo mapping được duyệt) |
| Y | MÃ GIẢNG VIÊN | external_code string, giữ số 0 đầu |
| Z | TÊN GIẢNG VIÊN DỰ KIẾN | lecturer_name_raw, tentative identity |
| AA | HỌC HÀM/HỌC VỊ | degree_raw |
| AB | CHUYÊN MÔN TỐT NGHIỆP | specialization_raw |
| AC | CH/TG | source_employment_type, Cơ hữu/Thỉnh giảng/unknown |
| AD | SỐ HỢP ĐỒNG | bỏ khỏi domain/analytics; nếu cần lưu restricted theo policy |
| AE | SỐ BẢO HIỂM | bỏ khỏi domain/analytics |
| AF | CCCD | bỏ khỏi domain/analytics |
| AG | HÌNH THỨC THI | exam_type_raw |
| AH | THỜI GIAN THI | exam_time_raw, không suy ra lịch dạy |
| AI | HÌNH THỨC HỌC | activity_type_hint_raw |
| AJ | LT - Giai đoạn học | theory_phase_raw |
| AK | LT - Số tuần học | theory_week_count |
| AL | LT - Tuần đầu | theory_week_from |
| AM | LT - Tuần cuối | theory_week_to |
| AN | LT - Thời gian bắt đầu | theory_start_date |
| AO | LT - Thời gian kết thúc | theory_end_date |
| AP | TH - Giai đoạn học | practice_phase_raw |
| AQ | TH - Số tuần học | practice_week_count |
| AR | TH - Tuần đầu | practice_week_from |
| AS | TH - Tuần cuối | practice_week_to |
| AT | TH - Thời gian bắt đầu | practice_start_date |
| AU | TH - Thời gian kết thúc | practice_end_date |

## 3. Pipeline import
1. Upload private; SHA-256, content-type, zip limits, antivirus nếu có; xác định sheet/header bằng mapping version, không giả định active sheet/visible rows. Đọc cell cached values (không chạy formula), cảnh báo formula missing cache. Xác nhận kỳ, phạm vi và mode FULL_SNAPSHOT hoặc PARTIAL_PATCH; mặc định PARTIAL_PATCH khi chưa biết completeness.
2. Parse toàn bộ hàng có dữ liệu, xác định header/row numbering dựa cấu trúc; bỏ dòng trống/format-only; ghi raw_count/header_count/ignored_count; provenance batch/sheet/row/hash; redacted payload loại AD–AF. Giữ file gốc hạn chế quyền và retention được duyệt hoặc xóa sau trích xuất nếu policy yêu cầu.
3. Normalize Unicode NFC, trim/space; lưu raw và normalized; tên tìm không dấu chỉ phục vụ search. Mã string, ngày date/Excel serial hoặc dd/mm/yyyy; reject ngày ambiguous; các trường số hữu hạn/không âm; số 0 có thể là placeholder theo mapping riêng (không biến toàn bộ 0 thành null). Không ghi tên, mã tự tạo thành định danh confirmed. Match mã nguồn trước; mã trống => unresolved hoặc đề xuất match thủ công theo tên + khoa; không auto merge trùng tên. Match phòng theo building+room; giữ alias raw.
4. Validate schema và semantics, đề xuất danh mục môn/lớp; khác tên cùng mã cần xác minh. Row fingerprint dựa các field nghiệp vụ canonical, loại thứ tự và PII. Xác định section candidate theo kỳ + course code + external section name/group; assignment key dựa source stable id nếu có, nếu không canonical candidate (section, lecturer external id, activity/phase, date, weekday/session, room) và diff có review khi key thay đổi. Không dùng duy nhất TT, không merge các dòng tuần xen kẽ. Identical rows được gắn duplicate candidate, không xóa ngầm; các row cùng kỳ/môn/lớp khác GV hoặc date giữ nguyên và so xung đột.
5. Expand lịch: xác định khoảng date theo mỗi phase hợp lệ, chọn ngày có weekday phù hợp trong [start,end] (inclusive), ánh xạ academic week bằng lịch đã duyệt. U là số tiết/buổi; giờ chính xác chỉ sinh khi có period mapping; nếu không dùng date+session. So sánh số occurrences và AK/AQ, tổng tiết với O; nếu cả LT/TH có dữ liệu mà cùng W/X/U nhưng không rõ split thì quarantine hoặc review, không tự nhân đôi O. Nếu không có ngày hoặc ca, lưu assignment planned nhưng unscheduled, không tạo event giả. Ngày nghỉ/bù chỉ áp dụng qua calendar exception được duyệt, giữ cả lịch nguồn và event sửa. Cancel/supersedes không tính trùng. Kiểm tra các overlap lecturer/room/class; team teaching hoặc nhóm lab có exception được duyệt.
6. Diff staging với phiên bản active: exact duplicate, added, modified, missing_candidate, unresolved, conflict. Nếu partial, missing không phải delete. Full snapshot cần xác minh coverage và phê duyệt explicit removals; bảo toàn confirmations/ledger, adjustments, manual edits, reviews. Hiện proposed removals và ảnh hưởng. Invalid row quarantine, cho phép commit phần hợp lệ khi người duyệt chấp thuận và không ảnh hưởng dữ liệu đã xác nhận; blocking batch errors thì không publish.
7. Approve atomically (version check, transaction), lưu lineage, outbox. Reimport same hash + mapping + scope + mode không tạo duplicate; nếu cần reprocess tạo revision rõ ràng. Worker rebuild projection và reconcile counts; lỗi projection hiển thị stale, retry; không báo import success nếu chưa commit, tách committed và projection_ready.
8. Rollback chỉ là phiên bản bù trừ sau review, giữ audit, không phá dữ liệu confirmation hoặc evaluation phát sinh. Export lỗi phải redact PII và formula escape.

## 4. Error taxonomy
| Code | Mức | Hành động |
|---|---|---|
| INVALID_FILE / SCHEMA_MISMATCH | blocking | từ chối batch |
| SEMESTER_UNCONFIRMED | blocking | xác minh kỳ |
| IDENTITY_UNRESOLVED | row review | giữ chưa gán hoặc mapping thủ công |
| SECTION_AMBIGUOUS | row review | không merge tự động |
| DATE_INVALID / DATE_RANGE_INVALID | row review | không sinh lịch |
| WEEK_MISMATCH / PERIOD_MISMATCH | warning/review | giữ số nguồn, giải quyết trước xác nhận |
| SCHEDULE_UNSPECIFIED | warning | planned unscheduled, không suy đoán |
| MIXED_PHASE_AMBIGUOUS | review | không double count |
| ROOM_UNKNOWN / SESSION_UNKNOWN | warning | độ tin cậy giảm, potential conflict |
| DUPLICATE_CANDIDATE / AUX_SHEET_DIFF | review | đối chiếu, không append |
| CONFIRMED_DATA_OVERWRITE | blocking | yêu cầu proposal/reconciliation |
| POLICY_MISSING / M1_UNVERIFIED | domain warning | không đánh giá vượt/M1 |

## 5. Golden fixture đối chiếu (trên đúng source hash)
Dòng nguồn của Lê Công Hiếu: 532, 534, 536, 548, 550, 552, 554, 600, 602, 604, 610, 612, 614, 674. Các số dưới đây là tổng theo dữ liệu kế hoạch gốc, trước xử lý ngày nghỉ/bù/xung đột.
| Môn | Lớp | Phòng | Số buổi | Tiết |
|---|---|---|---:|---:|
| FIT4202 | CNTT 18-01 | P.306 lab CNTT-GD2 | 3 | 15 |
| FIT4202 | CNTT 18-02 | P.706-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-05 | P.703-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-06 | P.705-GD2 | 3 | 15 |
| FIT4112 | CNTT 18-12 | P.705-GD2 | 6 | 30 |
| FIT4203 | CNTT 18-02 | P.302 lab CNTT-GD2 | 9 | 45 |
| Tổng | 6 lớp học phần | | 27 | 135 |

Tuần 19 (07–13/12/2026): 08/12 sáng FIT4202, CNTT 18-01, 306 Lab; 08/12 chiều FIT4112, CNTT 18-12, 705; 09/12 chiều FIT4112, CNTT 18-06, 705; 10/12 chiều FIT4202, CNTT 18-02, 706. Tổng 4 buổi, 20 tiết. T18=15, T19=20, T20=10, T21=25, T22=15, T23=20, T24–29=5 mỗi tuần. Tổng 135 tiết. Các ngày như 01/01/2027 hoặc dịp nghỉ Tết vẫn chỉ là lịch nguồn; không tự công nhận thực hiện.

Test phải kiểm tra: 14 source assignments; 27 occurrence candidates; 135 tổng tiết; 3 course codes; 6 sections; 4 buổi/20 tiết tuần 19; phân loại Cơ hữu raw, M1 unknown; không có giờ chuẩn/định mức/actual nếu thiếu policy/confirmation. Tên Lê Trung Hiếu phải là người khác. Không công bố tên/chi tiết cá nhân trong fixture public; tạo fixture synthetic tương đương, chỉ dùng file thật ở môi trường được phép.

## 6. Quy tắc về các phát hiện trước đó
Các xung đột ca/phòng/lớp nghi ngờ đã nêu trong trao đổi trước chỉ là candidate; engine phải kiểm lại theo nguồn và khung giờ/policy đã duyệt, không hardcode kết luận hay xóa các dòng. Các số thống kê còn lại không được coi là benchmark đã kiểm chứng độc lập nếu không có script tính lại. Khi xuất báo cáo, ghi rõ scope khoa quản lý môn hay khoa nhân sự, số record hay số người duy nhất.
