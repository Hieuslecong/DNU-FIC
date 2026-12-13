# OMX Runtime Verification — aiot-ws1 · 13/12/2026

## Quyết định nghiệm thu có kiểm soát

**A — NATIVE_HYBRID_OPERATIONAL_READY: ĐẠT.** Cho phép vận hành native trong DNU-FIC. Hai direct smoke exit 0, leader Astra Low và bốn vai trò native có bằng chứng runtime, E2E 5/5. Không ghi nhận mất cấu hình thiết yếu: 18/18 agent khớp manifest, 30/30 skill được phát hiện, cấu hình MCP user khớp backup. Hai lượt gọi đã xác thực thành công; file xác thực phiên có quyền 0600 (chỉ kiểm tra metadata). Không thay đổi xác thực, sandbox hay routing trong đợt nghiệm thu này.

**B — OMX_FULLY_QUALIFIED: CHƯA ĐẠT.** Các gate bên dưới giữ cấp bằng chứng riêng. Chưa chạy 14 vai trò còn lại, chưa kiểm chứng đầy đủ các workflow UI, browser E2E, rollback và setup idempotency. Team không thuộc phạm vi native. Không cần hoàn tất B để làm việc ở cấp A.

### Phạm vi vận hành và điểm dừng

- **Astra Low** (`gpt-6.3-astra`, `low`): lập kế hoạch, kiến trúc, phân tích, phản biện, review và nghiệm thu.
- **Luna XHigh** (`gpt-6-luna`, `xhigh`): triển khai, nghiên cứu, khám phá repository, UI/UX, kiểm thử, tài liệu và sửa lỗi thường lệ.
- Dùng native, tối đa ba worker đồng thời; không tạo agent cho lệnh shell đơn giản. Không fallback, không đổi reasoning, không dùng Team Runtime. Cho phép công cụ trong phạm vi tác vụ đã duyệt; không cấp quyền production hay dữ liệu thật.
- **Đóng setup OMX.** Tái sử dụng bằng chứng bên dưới, không lặp smoke. Chỉ mở lại khi có lỗi thực tế. Bước tiếp theo là DNU-FIC Academic Intelligence V2.1.1 theo Master Prompt đã duyệt, tách khỏi đợt nghiệm thu này. `specification/MASTER_PROMPT.md` ghi Baseline v1.0; chưa xác nhận đó là bản V2.1.1, không tự thay thế.

## Vòng 1 — Cấu hình và định tuyến

OMX 0.22.66, Node 22.23.5, Codex CLI 0.177.3. Workspace: /home/aiot-ws1/DNU-FIC. CODEX_HOME hiệu lực: `.omx/runtime/codex-home/omx-1797123131440-hmpuhw` dưới workspace. Bằng chứng: `sessions/2026/12/13/rollout-*.jsonl` tại home này (giờ tên file UTC+7). Leader 07-52-24, thread 01a26ce2-fac6-7251-9d7f-3d70f1fb531c: turn_context Astra low, token_usage_record gpt-6.3-astra. Không dùng lời tự nhận hay models.default để kết luận.

- User ~/.codex/config.toml là Luna high, không phải cấu hình leader phiên OMX. Project .codex/config.toml và config.toml hiệu lực đều Astra low. Không thấy biến model/effort hoặc OMX_TEAM_WORKER_LAUNCH_ARGS ghi đè trong shell kiểm tra. Khởi chạy Codex trần ngoài dự án không tương đương.
- .codex/.omx-config.json: frontier Astra, standard/spark Luna; agentModels và agentReasoning cụ thể ưu tiên hơn tier. Native TOML đặt riêng từng trường, thiếu mới kế thừa. agents trong home hiệu lực trỏ đúng .codex/agents; 18/18 SHA-256 khớp .codex/.omx/native-agents.json. Đối chiếu tên, hai trường JSON, TOML và AGENTS.md. Ở vòng xác minh trước, chỉ sửa ô tài liệu leader high → low ở AGENTS.md:161; bảng tự sinh có thể tái tạo sai. Không sửa cấu hình chạy.
- FUNCTIONAL_PASS bên dưới chỉ dành cho vai trò có lượt chạy. Với thread fork, lọc theo thread_spawn.agent_role, turn_context của lượt con và record model riêng, không tính context Astra sao chép từ cha.

|Agent|Expected model|Configured model|Expected reasoning|Configured reasoning|Status|
|---|---|---|---|---|---|
|analyst|gpt-6.3-astra|gpt-6.3-astra|low|low|CONFIG_VERIFIED|
|architect|gpt-6.3-astra|gpt-6.3-astra|low|low|CONFIG_VERIFIED|
|code-reviewer|gpt-6.3-astra|gpt-6.3-astra|low|low|CONFIG_VERIFIED|
|code-simplifier|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|critic|gpt-6.3-astra|gpt-6.3-astra|low|low|FUNCTIONAL_PASS|
|debugger|gpt-6.3-astra|gpt-6.3-astra|low|low|CONFIG_VERIFIED|
|dependency-expert|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|designer|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|executor|gpt-6-luna|gpt-6-luna|xhigh|xhigh|FUNCTIONAL_PASS|
|explore|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|git-master|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|planner|gpt-6.3-astra|gpt-6.3-astra|low|low|FUNCTIONAL_PASS|
|researcher|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|team-executor|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|test-engineer|gpt-6-luna|gpt-6-luna|xhigh|xhigh|FUNCTIONAL_PASS|
|verifier|gpt-6.3-astra|gpt-6.3-astra|low|low|CONFIG_VERIFIED|
|vision|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|
|writer|gpt-6-luna|gpt-6-luna|xhigh|xhigh|CONFIG_VERIFIED|

### Direct smoke

Rollout user 06-21-44 và 06-21-52 có task_complete đúng chuỗi và đúng model/effort; không lưu đủ argv, exit shell hay chứng cứ nguồn SSH. Vì vậy chạy lại tại /tmp/fic-gate.m6BaUi, không yêu cầu dùng tool. Lệnh chung: `codex exec --skip-git-repo-check --sandbox read-only -m MODEL -c 'model_reasoning_effort="EFFORT"' -c 'mcp_servers={}' "No tools. Reply only MARKER"`. Không coi tham số MCP là bằng chứng vô hiệu hóa MCP.

|Rollout mới|MODEL / EFFORT (header + context; model đối chiếu usage)|MARKER thực nhận|Exit|
|---|---|---|---|
|07-53-58|gpt-6.3-astra / low|ASTRA-LOW-OK|0|
|07-54-06|gpt-6-luna / xhigh|LUNA-XHIGH-OK|0|

Lần đầu trong sandbox ngoài: Astra exit 1, workspace routing discovery failed, EROFS khi tạo PATH alias và ghi thread-store; không có đường dẫn chi tiết trong log, không có app-server EPERM hay bằng chứng provider từ chối. Chạy lại có phê duyệt mạng, sandbox con read-only ở cả hai header. Không fallback model.

### Team

Chọn native-only. tmux display-message gặp EPERM khi kết nối Unix socket /tmp/tmux-1000/default, socket thuộc user, cùng lệnh đọc được sau phê duyệt: omx-dnu-fic-master-1797123131440-hmpuhw:0.0. Đây là giới hạn kết nối trong sandbox, không phải lỗi chạy binary. Không tạo worker/pane, không có Team cần dọn. Không suy ra mixed-model hoạt động.

Đã gọi resolver thật dist/team/model-contract.js theo runtime.js:2749 với team-executor và inherited --model gpt-6.3-astra ở cả hai home dự án/runtime: trả `-c model_reasoning_effort="xhigh" --model gpt-6-luna`. Model env khác leader ưu tiên, sau đó role override/tier, rồi inherited; runtime dựng inheritedArgs chỉ từ model. Đây là dry-run, **chưa xác nhận worker Team chạy XHigh**.

## Vòng 2 — Chức năng và tương thích

Fixture /tmp/fic-gate.m6BaUi, tuần tự một worker. Planner → Executor → Test Engineer → Critic → leader. stats.py trả count, sum, mean, minimum, maximum; rỗng (0,0,None,None,None). test_stats.py kiểm tra rỗng, đơn, âm/dương và trung bình phân số, lặp, không sửa đầu vào. Critic không có phát hiện. Leader chạy lại `cd /tmp/fic-gate.m6BaUi && python3 -B -m unittest -v`: 5/5, exit 0.

|Công cụ|Cài đặt / phát hiện / cấu hình|Runtime|
|---|---|---|
|Project skills|30 SKILL.md, 30 tên riêng, 30 mục project trong catalog, loại .system; có bản user trùng tên khác scope|Đọc code-review; chưa chạy toàn bộ workflow|
|UI/UX Pro Max, Impeccable, Hallmark, shadcn, UI/UX Orchestrator, API Discovery|Cả 6 có file và được khám phá|Chưa chạy workflow|
|shadcn MCP|TOML + CLI enabled + tool|get_project_registries trả danh sách registry|
|Chrome DevTools MCP|Plugin enabled + tool|list_pages trả about:blank|
|ilspy-mcp / fast-anything|CLI enabled, lần lượt TOML / plugin|Không gọi|
|Playwright|node_modules/.bin/playwright|--version 1.65.2, chưa chạy browser|
|JSluice|~/.local/bin/jsluice|--help trả usage, không quét dữ liệu|

### MCP — baseline đã hiệu chỉnh

|Đơn vị|Bằng chứng và phạm vi|
|---|---|
|Server đăng ký trực tiếp|2: `ilspy-mcp`, `shadcn`. Map trong backup user, user hiện tại và home runtime khớp nhau.|
|Bảng cấu hình công cụ|17 bảng con của `ilspy-mcp` trong TOML user. Tổng 19 header = 2 bảng server + 17 bảng công cụ. Project còn có cấu hình cho `shadcn.tools.get_project_registries`.|
|Server enabled qua CLI|4 theo `codex mcp list --json`: 2 trực tiếp và 2 từ plugin (`chrome-devtools`, `fast-anything`).|
|Công cụ được phát hiện|Catalog phiên nghiệm thu: 7 tên dưới `mcp__shadcn__`, 37 dưới `mcp__chrome_devtools__`. Chỉ đếm hai namespace ưu tiên, không phải số server hay số lệnh đã chạy.|
|Handshake runtime|2/2 ưu tiên đạt qua lệnh đọc: `shadcn.get_project_registries` và `chrome-devtools.list_pages`. Chưa gọi hai server còn lại.|

Không có mục tiêu bổ sung server. Không ghi dữ liệu qua MCP. G11 giữ PARTIAL cho phạm vi toàn bộ inventory, không phải do thiếu server so với cách đếm cũ.

### Cách dùng khi triển khai DNU-FIC

Đã đối chiếu discovery và hướng dẫn trong `.codex/skills/<tên>/SKILL.md` của năm skill UI. Đây là kiểm tra cách gọi, không phải chạy workflow.

|Công cụ|Cách dùng|
|---|---|
|UI/UX Orchestrator|`$ui-ux-orchestrator` kèm phạm vi; chọn nhánh nhỏ nhất theo `references/routing.md`.|
|UI/UX Pro Max|`$ui-ux-pro-max` khi cần cấu trúc thông tin, luồng hoặc token; tra cứu bằng `python3 .codex/skills/ui-ux-pro-max/scripts/search.py "<keywords>" --design-system`.|
|Hallmark|`$hallmark <mô tả>` cho trang mới; với thiết kế có sẵn chỉ dùng khi được yêu cầu đích danh.|
|Impeccable|`$impeccable audit <phạm vi>` để rà soát accessibility, responsive và hiệu năng.|
|shadcn/ui Skill|Nạp theo ngữ cảnh component, không gọi như lệnh người dùng (`user-invocable: false`). Ưu tiên component sẵn có.|
|shadcn MCP / Chrome DevTools MCP|Dùng các lệnh đọc đã xác nhận ở trên khi cần registry hoặc kiểm tra trang thử nghiệm.|
|Playwright|`npm run test:e2e -- <spec>` theo package.json; chỉ chạy với môi trường kiểm thử đã xác nhận, không chạy trong lần nghiệm thu này.|

## Vòng 3 — An toàn, tài nguyên và nghiệm thu

Benchmark một lượt, thời gian giữa bản ghi đầu/cuối từng rollout. Đếm response có token_usage_record, không đếm retry mạng. Token là usage.total_tokens gồm input cache, không phải chi phí.

|Vai trò|Rollout|Giây|Responses|Token|
|---|---|---:|---:|---:|
|Planner|07-54-28|6.341|1|40 404|
|Executor|07-54-40|17.269|3|126 180|
|Test Engineer|07-55-51|21.349|3|128 273|
|Critic|07-56-18|9.450|2|89 043|
|Tổng 4 agent| |54.409|9|383 900|

Wall clock 126.449 s (epoch 1797123263.358 → 1797123389.808, gồm điều phối, chờ MCP và leader chạy test). Không tách được token/call riêng của leader khỏi audit cùng turn; không có peak RAM toàn cây. Không kết luận tiết kiệm.

Không setup, nâng cấp, tắt sandbox, đọc dữ liệu sinh viên, truy cập production hay sửa mã nghiệp vụ. Kiểm tra tĩnh: không lặp marker START, 9 hook project khác nhau, không trùng bộ event/matcher/command với user; TOML parse hợp lệ, không lặp khóa server, 30 tên skill project và 18 agent riêng. Không kiểm chứng số lần hook kích hoạt. Không chạy setup trong bản sao vì không đảm bảo cách ly hook và đường dẫn tuyệt đối.

|Gate|Trạng thái|Căn cứ / giới hạn|
|---|---|---|
|G01|CONFIG_VERIFIED|Giữ baseline; shell công cụ thiếu NVM bin trong PATH|
|G02|PARTIAL|Backup user có config.toml và hooks.json; project trống, chưa thử restore|
|G03|CONFIG_VERIFIED|Giữ baseline; omx version đúng, không audit lại|
|G04|FUNCTIONAL_PASS|Astra direct exit 0|
|G05|FUNCTIONAL_PASS|Luna direct exit 0|
|G06|FUNCTIONAL_PASS|Leader runtime Astra low|
|G07|CONFIG_VERIFIED|18 model đúng, 4 chạy|
|G08|CONFIG_VERIFIED|18 effort đúng, 4 chạy|
|G09|NOT_APPLICABLE|Native-only, resolver không thay thế launch|
|G10|PARTIAL|30/30 phát hiện, chưa chạy workflow ưu tiên|
|G11|PARTIAL|2/2 ưu tiên đạt; chưa kiểm tra ilspy-mcp và fast-anything|
|G12|FUNCTIONAL_PASS|Đủ chuỗi native, 5/5|
|G13|NOT_TESTED|Không chạy setup lặp; chỉ kiểm tra tĩnh|
|G14|FUNCTIONAL_PASS|Một lượt, giới hạn telemetry nêu trên|
|G15|PARTIAL|Đạt cấp A; chưa đủ bằng chứng cho cấp B|

### Khởi động và rollback

Từ shell SSH mới, không lồng phiên hiện tại:

```bash
cd /home/aiot-ws1/DNU-FIC
export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"
omx --model gpt-6.3-astra -c 'model_reasoning_effort="low"'
```

Đây là lệnh đề xuất, chưa mở phiên mới. Kiểm tra turn_context trước khi dùng. Không cần rollback runtime. Để hoàn tác tài liệu chỉ đổi ô leader low về high nếu cần khôi phục nguyên trạng. Backup /home/aiot-ws1/.backup/omx-hybrid-20261213-062213 giữ nguyên. Nếu cần phục hồi user, đóng riêng phiên liên quan, lưu bản hiện tại vào nơi mới quyền riêng, so sánh từng file user/{config.toml,hooks.json} với ~/.codex, chỉ chép file đã duyệt về đúng đích rồi kiểm tra quyền và routing. Không chép cả thư mục, không dùng project trống để phục hồi .codex, không reset Git.
