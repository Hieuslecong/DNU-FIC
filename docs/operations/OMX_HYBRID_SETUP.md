# OMX Hybrid Setup

## Scope and files

OMX 0.22.66 is installed in the NVM-managed Node.js 22.23.5 global prefix. Setup is project-scoped at `/home/aiot-ws1/DNU-FIC`; the user Codex home remains `~/.codex` and its authentication file is not copied into the repository. OMX creates a temporary runtime home for a project launch and seeds credentials there from the normal user home.

The project owns its leader settings in `.codex/config.toml`, its OMX routing in `.codex/.omx-config.json`, its native role files in `.codex/agents/`, and the orchestration rules between the `OMX:HYBRID` markers in `AGENTS.md`. The launcher at `scripts/omx-hybrid` restores NVM, pins Node.js 22.23.5, clears any external `CODEX_HOME` and team launch arguments, and starts this project’s OMX CLI.

## Start

From any directory, run:

```bash
/home/aiot-ws1/DNU-FIC/scripts/omx-hybrid
```

For an explicit direct (non-tmux) launch:

```bash
/home/aiot-ws1/DNU-FIC/scripts/omx-hybrid --direct
```

## Routing contract

- Leader: `gpt-6.3-astra`, reasoning `low`.
- Planning, analysis, architecture, critique, debugging, code review, verification: Astra `low`.
- Execution, exploration, research, tests, design, documentation, and worker work: `gpt-6-luna`, reasoning `xhigh`.
- Tier defaults are set to Astra for frontier and Luna for standard and spark. Explicit per-role model and reasoning maps take precedence for installed native agents.
- Review aliases map to installed canonical roles: `quality-reviewer`, `style-reviewer`, and other review aliases resolve to `code-reviewer`; `quality-strategist` resolves to `verifier`.
- OMX’s current catalog marks `security-reviewer` and `build-fixer` deprecated and does not install native TOML for them. Use the installed canonical `code-reviewer` for security review and `executor` for build fixes. No native `final-reviewer` role exists; the leader performs final acceptance.
- Prefer native subagents. Team mode is available, but the default orchestration policy does not assume mixed-model Team routing. The launcher removes `OMX_TEAM_WORKER_LAUNCH_ARGS` so ambient model/reasoning flags cannot override configured roles.

## Compatibility

The user-scope Codex configuration remains intact. Project scope contains only the existing active MCP declarations and the two enabled plugin assets required by this project, plus the six listed existing skills. No auth file or user configuration snapshot is copied. OMX’s own setup MCP mode remains `none`; no compatibility MCP server is added.

## Verify

Run `scripts/verify-omx-hybrid.sh` for configuration checks and OMX doctor. Run the direct Astra/Luna smoke commands recorded in `MODEL_ROUTING_REPORT.md` only when model-call verification is needed. A valid TOML file or native agent header proves configuration; runtime JSON metadata is required to claim execution success.

## Backup and rollback

The pre-routing project setup snapshot is `.omx/backups/pre-hybrid-20261213/`. It contains the project `.codex` state, the initial OMX-generated `AGENTS.md`, `.gitignore`, and setup-scope marker before hybrid routing was applied.

To roll back only the hybrid routing while keeping OMX installed, restore `.codex/config.toml`, `.gitignore`, and `AGENTS.md` from that snapshot, remove `.codex/.omx-config.json`, remove the copied six skill directories and project-local plugin directories, and remove `scripts/omx-hybrid` and the two setup reports.

To remove the project OMX setup as well, first preserve any later edits, then restore the pre-setup tracked files from version control and remove only OMX-generated project paths: `.codex/agents`, `.codex/prompts`, `.codex/skills`, `.codex/plugins`, `.codex/hooks.json`, `.codex/config.toml`, `.omx/`, and the generated `AGENTS.md`/`.gitignore` changes. Do not run `omx uninstall` without reviewing its file list because it may target user scope when invoked outside the project.
