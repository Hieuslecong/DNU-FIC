# Lịch thu thập học vụ đề xuất

**Chưa kích hoạt.** Hai tệp mẫu trong `ess-sync/sync_pipeline/systemd` đề xuất chạy 06:00 hằng ngày theo Asia/Ho_Chi_Minh. Timer có `Persistent=true`, nên systemd có thể khởi chạy một lượt sau khi bỏ lỡ thời điểm, nhưng không phát lại từng ngày bị lỡ. Tài khoản user cần có systemd user manager đang chạy. Mẫu giả định mã nguồn ở `%h/DNU-FIC/app/PM MOI/DIEM/ess-sync`. Chưa cài/bật unit, chưa đăng nhập, chưa thu thập mới, chưa gọi máy chủ DNU-FIC.

Service gọi một lần `scheduled_sync --collect $ESSOFT_SYNC_OPTIONS`. Khi biến không có, collector giữ chế độ validate/dry-run, không commit observation và không gọi catch-up báo cáo. Sau khi có phê duyệt riêng, có thể đặt `ESSOFT_SYNC_OPTIONS="--commit --reports"` trong `%h/.config/dnu-fic/academic-sync-options.env`. Đây là tuỳ chọn của máy thu thập; phía API vẫn phải tự giữ cờ `ESSOFT_SUMMARY_INGEST_APPROVED`. Không tạo tệp opt-in hoặc bật timer trong lần kiểm toán này.

## Điều kiện vận hành

Từ thư mục `app/PM MOI/DIEM/ess-sync`, các lệnh sau chỉ kiểm tra cục bộ.

```bash
.venv/bin/python -m sync_pipeline.scheduled_sync
.venv/bin/python -m unittest discover -s sync_pipeline/tests
systemd-analyze --user verify sync_pipeline/systemd/academic-sync.{service,timer}
systemd-analyze calendar '*-*-* 06:00:00 Asia/Ho_Chi_Minh'
```

Cần cấu hình `WEB_USERNAME`, `WEB_PASSWORD`, `DNU_FIC_SYNC_URL` HTTPS đúng đường dẫn `/api/v1/essoft/sync`, `DNU_FIC_SYNC_TOKEN` tối thiểu 32 ký tự trong .env riêng của máy thu thập. Bảo vệ tệp bằng quyền 0600. Kiểm tra thủ công tên miền đích trước khi cấp token. Phía API phải phê duyệt `ESSOFT_SUMMARY_INGEST_APPROVED` và dùng cùng token. Cờ hiển thị web độc lập. Không thay cờ từ máy thu thập.

- Chỉ sau phê duyệt thử nghiệm trực tuyến, chạy `.venv/bin/python -m sync_pipeline.scheduled_sync --collect` trên máy được phép. Dù không commit, lệnh này đăng nhập và gửi dữ liệu tổng hợp đến API để validate và dry-run. Cần trình duyệt và môi trường OIDC như lần chạy mẫu. Service theo lịch không có biến opt-in thì giữ đúng chế độ này.
- Trước khi duyệt giờ chạy, đo ít nhất một lượt đủ 67 lớp, thời lượng từng nguồn, tải cổng, thời gian hết phiên, giờ cao điểm và lỗi mạng. Giới hạn 3 giờ thu thập và 200 phút cho service là ngưỡng bảo vệ đề xuất. Chưa có benchmark trực tuyến để kết luận 06:00 phù hợp.
- Sau phê duyệt ghi riêng cho việc ghi observation và tạo báo cáo, đặt `ESSOFT_SYNC_OPTIONS="--commit --reports"` trong tệp tuỳ chọn người dùng mà service đọc. `$ESSOFT_SYNC_OPTIONS` được systemd mở rộng thành đối số chương trình, không qua shell. Cùng một lượt sẽ validate, dry-run, commit khi được phép, rồi kiểm tra báo cáo đến hạn. Nếu collector lỗi, `--reports` vẫn catch-up từ observations đã lưu và trạng thái collection vẫn lỗi/partial. Tệp không tồn tại giữ mặc định dry-run. Chỉ cài và bật timer khi được phê duyệt riêng. Không dùng `run_all.py --publish` để thay lịch vì lệnh cũ không có chuỗi kiểm tra này. Không chạy đồng thời lệnh cũ với lịch.
- Để dừng lịch đã triển khai, dùng `systemctl --user disable --now academic-sync.timer`. Kiểm tra service đang chạy trước khi dừng. Giữ nhật ký, đối chiếu runId và lịch sử trên API, đặc biệt khi phản hồi commit mất kết nối. Không tự động đẩy bản cũ lên máy chủ.

## Vòng 1 · Kiến trúc

Đọc đối chiếu route POST, `src/lib/essoft-history.ts` và bộ thu thập. Scheduler khóa độc quyền bằng flock cục bộ, tiến trình trùng trả 75. Khóa không bao phủ máy khác hoặc lệnh chạy tay cũ. API khóa giao dịch theo phạm vi khi ghi. Bộ thu thập gốc dùng `--full --confirm-full --allow-nhapdiem-oidc --resume` và thư mục tạm riêng. Mẫu ba lớp phải khớp trước khi chạy. QLSV cung cấp danh mục bắt buộc. Lỗi riêng ở Nhập điểm hoặc KLGD vẫn cho nguồn kia tiếp tục. Không ghép nguồn cũ vào lượt mới.

## Vòng 4 · Toàn vẹn dữ liệu

- Checkpoint QLSV trong `sync_pipeline/.cache/scheduled/full.json` dùng lại khi cùng ngày máy, phiên bản, danh mục và thứ tự, tối đa ba giờ từ lúc bắt đầu. Ghi nhận thời điểm bắt đầu ban đầu khi resume. Xóa checkpoint sau dry-run hoặc commit thành công. Phiên chạy theo lịch cho phép sĩ số lớp 1248 thay đổi theo thực tế. Đối chiếu cố định 15 sinh viên vẫn áp dụng cho lệnh thủ công cũ.
- Kiểm tra schema, chính sách dữ liệu cá nhân, 67 mã lớp duy nhất, tập lớp trùng khớp ở danh mục, QLSV và Nhập điểm, tổng lượt học lại và thi lại, tổng sĩ số và trạng thái. Gọi validate rồi dry-run, so hash và chặn stale trước commit. Chỉ thay `output/latest.json` nguyên tử khi commit được xác nhận. API kiểm tra runId, thời điểm, trạng thái trùng và dữ liệu cũ trong giao dịch.
- Chỉ chế độ commit gửi metadata lỗi qua mode attempt khi qua preflight. Khi thất bại không thay bản tốt gần nhất. Đối chiếu nhật ký nếu lỗi sao chép cục bộ sau commit hoặc nếu không báo được lỗi đến API. Sau rà soát, route đã chặn thời gian nguồn và thời gian kết thúc thử đồng bộ vượt quá 5 phút trong tương lai.

## Vòng 7 · Bảo mật và hiệu năng

Không in phản hồi thô, URL, token hoặc tài khoản. Nhật ký `sync_pipeline/.cache/scheduled/audit.jsonl` chỉ ghi metadata vận hành, mã lỗi chuẩn hóa và thời lượng. Request đọc được thử lại tối đa hai lần khi lỗi mạng tạm thời với độ trễ tăng gấp đôi từ tối thiểu 0,6 giây. Không lặp đăng nhập khi gặp 401/403 hoặc chuyển hướng bất thường. Kiểm tra quyền và SSO trước lượt kế tiếp. Đích đồng bộ không theo redirect, timeout kết nối/đọc 5/45 giây, retry sau 1 và 2 giây cho timeout, lỗi kết nối và 502/503/504. API giới hạn thân request 10 MiB, yêu cầu bearer và cờ phê duyệt. Theo dõi số lượng metadata trong listObservations vì hiện đọc toàn bộ mốc.

## Bằng chứng ngoại tuyến

- `systemd-analyze verify sync_pipeline/systemd/academic-sync.service sync_pipeline/systemd/academic-sync.timer` trả 0. Có cảnh báo quyền đọc một số unit toàn hệ thống không liên quan và cảnh báo legacy `/var/run/anydesk.pid`; hai unit của collector không có lỗi cú pháp. `systemd-analyze calendar '*-*-* 06:00:00 Asia/Ho_Chi_Minh'` xác nhận mốc 06:00 +07.
- `.venv/bin/python -B -m unittest discover -s sync_pipeline/tests -v` — **36/36 PASS** trong nhóm kiểm thử `sync_pipeline`. Riêng scheduler là **18/18 PASS** (tập con của 36), gồm mock/temp directory cho HTTP, collection, lock, catch-up khi collection lỗi, commit và commit + reports trong cùng lượt. Một nhóm kiểm thử khác, `.venv/bin/python -B -m unittest test_cntt_summary test_verify_http -v`, đạt **10/10 PASS**. Tổng bằng chứng là hai nhóm riêng **36 + 10 = 46**; không cộng 18 lần nữa. Chưa chạy credential hay gọi endpoint thật.
- Local `sync_pipeline/output/latest.json` chụp 12/12/2026 có 67/67 lớp, 2.996 enrollment khớp tổng trạng thái, 1.847 lượt học lại, 530 lượt thi lại, 6.261 tín chỉ nợ tạm tính và 291 cảnh báo nguồn. Payload còn có một lớp sĩ số 0 với hoạt động học vụ, và KLGD báo `source_records_total=0` trong khi trả 45 dòng, trong đó một dòng CNTT. Không xóa hoặc diễn giải các sai lệch này thành số liệu chính thức. `three_portal_sample.json` chỉ có 3 lớp (160 hồ sơ), không thay snapshot 67 lớp.
- **BLOCKED** với preflight thật vì không có URL/token được xác minh và chưa có quyền chạy nguồn. Chưa kiểm chứng timer cài/bật, đồng bộ thật, quyền ghi staging, thời lượng thực tế hoặc lỗi mạng đầu-cuối.
