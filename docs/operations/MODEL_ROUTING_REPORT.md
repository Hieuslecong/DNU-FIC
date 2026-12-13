# Model Routing Report

Date: 2026-12-13  
OMX: 0.22.66  
Scope: project (`/home/aiot-ws1/DNU-FIC/.codex`)  

## Configuration

Leader settings in project `.codex/config.toml`:

```toml
model = "gpt-6.3-astra"
model_reasoning_effort = "low"
```

OMX role settings are in `.codex/.omx-config.json`. The active tier defaults are frontier → `gpt-6.3-astra`, standard → `gpt-6-luna`, spark → `gpt-6-luna`. The project model cache contains both requested IDs. `omx doctor` reports those tier values and confirms generated model fields for 18 installable native roles.

## Active native role matrix

| Installed role | Model | Reasoning | Task lane |
|---|---|---|---|
| analyst | `gpt-6.3-astra` | low | clarify and analyze |
| planner | `gpt-6.3-astra` | low | plan |
| architect | `gpt-6.3-astra` | low | architecture |
| critic | `gpt-6.3-astra` | low | challenge plans/designs |
| debugger | `gpt-6.3-astra` | low | diagnose and advise |
| code-reviewer | `gpt-6.3-astra` | low | code/security/quality review |
| verifier | `gpt-6.3-astra` | low | verify and accept |
| executor | `gpt-6-luna` | xhigh | implementation and fixes |
| team-executor | `gpt-6-luna` | xhigh | Team execution worker |
| explore | `gpt-6-luna` | xhigh | repository exploration |
| researcher | `gpt-6-luna` | xhigh | research |
| test-engineer | `gpt-6-luna` | xhigh | tests |
| code-simplifier | `gpt-6-luna` | xhigh | simplification |
| designer | `gpt-6-luna` | xhigh | design and UI work |
| writer | `gpt-6-luna` | xhigh | documentation |
| vision | `gpt-6-luna` | xhigh | visual inspection |
| dependency-expert | `gpt-6-luna` | xhigh | dependency research |
| git-master | `gpt-6-luna` | xhigh | bounded Git execution |

Aliases in the current OMX catalog use the canonical native role: review aliases use `code-reviewer`, and `quality-strategist` uses `verifier`. `security-reviewer` and `build-fixer` are deprecated and have no installed native TOML; `final-reviewer` is not in the registry. The leader handles final acceptance.

## Toolchain status

| Existing item | User scope | Project scope |
|---|---|---|
| UI/UX Pro Max 2.15.0 | present | copied into project skills |
| Impeccable 4.13.11 | present | copied into project skills |
| Hallmark 2.0.0 | present | copied into project skills |
| shadcn/ui skill c666d3c | present | copied into project skills |
| UI/UX Orchestrator 1.0.0 | present | copied into project skills |
| API Discovery Skill | present | copied into project skills |
| Chrome DevTools MCP 1.16.0 | enabled | enabled in project Codex MCP list |
| shadcn MCP 4.24.1 | enabled | enabled in project Codex MCP list |
| Playwright 1.65.2 | project dependency | unchanged |
| JSluice | `~/.local/bin/jsluice` | available through user PATH |
| Impeccable/Hallmark/etc. other skills | user skill root | not copied unless listed above |

Project `codex mcp list` reports the same four existing servers as user scope: Chrome DevTools, fast-anything, ILSpy MCP, and shadcn. The project config was populated selectively from existing non-secret declarations and enabled plugin assets. OMX MCP compatibility mode remains `none`.

## Verification evidence

- `omx version`: 0.22.66; Node.js 22.23.5.
- `omx doctor` in project scope: 17 checks passed, 1 informational session warning, and 2 sandbox execution failures. It confirms 30 project skills, 32 prompts, tier defaults, 18 native role files with matching generated models, user credential seeding without copying auth, and project MCP setup.
- `codex login status` in the approved host context: logged in using ChatGPT.
- User-scope and project-scope `codex mcp list`: both enumerate the same four existing MCP servers.
- Direct runtime model-call results are pending; until the fixture smoke records model and reasoning metadata, the model gates remain `CONFIG_VERIFIED`, not `FUNCTIONAL_PASS`.

## Acceptance gates

| Gate | Status | Evidence / gap |
|---|---|---|
| G01 Environment and PATH | PASS | launcher reports Node 22.23.5 and OMX 0.22.66 |
| G02 Backup and rollback | PASS | pre-hybrid snapshot in `.omx/backups/pre-hybrid-20261213/` |
| G03 OMX installation | PASS | CLI version/help and project doctor |
| G04 Astra Low direct execution | BLOCKED | runtime fixture call pending |
| G05 Luna XHigh direct execution | BLOCKED | runtime fixture call pending |
| G06 Leader effective routing | CONFIG_VERIFIED | project TOML parses with Astra/low |
| G07 Native agent model routing | CONFIG_VERIFIED | OMX doctor and resolver output match |
| G08 Native agent reasoning routing | CONFIG_VERIFIED | doctor confirms generated fields; runtime pending |
| G09 Team routing | CONFIG_VERIFIED | Team executor role config is Luna/xhigh; launch args are cleared by launcher |
| G10 Existing skills | PASS | six requested skill trees in project CODEX_HOME; OMX doctor counts 30 |
| G11 MCP compatibility | PASS | project and user list show same four servers |
| G12 Multi-agent end-to-end | BLOCKED | fixture execution pending |
| G13 Idempotency | PARTIAL | second setup refresh completed and reported all 18 native configs refreshed; final rerun pending |
| G14 Lightweight benchmark | BLOCKED | no fixture runtime timings yet |
| G15 Security/final acceptance | PARTIAL | no user config/auth copied, sandbox unchanged; runtime proof pending |

## Known environment limitation

Within this Codex sandbox, OMX doctor cannot spawn the Codex CLI or Node hook smoke process (`EPERM`). Codex login and MCP listing succeeded when invoked through the approved host command context. Do not treat the doctor spawn failure as evidence of a broken model/provider; runtime smoke results determine that separately.
