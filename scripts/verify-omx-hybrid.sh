#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
export NVM_DIR
source "$NVM_DIR/nvm.sh"
nvm use --silent 22.23.5 >/dev/null
export PATH="$NVM_DIR/versions/node/v22.23.5/bin:$HOME/.local/bin:$PATH"

cd "$ROOT"
printf 'Node: %s\n' "$(node --version)"
printf 'npm: %s\n' "$(npm --version)"
omx version

python3 - "$ROOT" <<'PY'
import json
import sys
import tomllib
from pathlib import Path

root = Path(sys.argv[1])
codex = root / '.codex'
config = json.loads((codex / '.omx-config.json').read_text())
toml = tomllib.loads((codex / 'config.toml').read_text())
assert toml['model'] == 'gpt-6.3-astra', toml.get('model')
assert toml['model_reasoning_effort'] == 'low', toml.get('model_reasoning_effort')
assert config['env'] == {
    'OMX_DEFAULT_FRONTIER_MODEL': 'gpt-6.3-astra',
    'OMX_DEFAULT_STANDARD_MODEL': 'gpt-6-luna',
    'OMX_DEFAULT_SPARK_MODEL': 'gpt-6-luna',
}
expected = {
    'analyst': ('gpt-6.3-astra', 'low'), 'planner': ('gpt-6.3-astra', 'low'),
    'architect': ('gpt-6.3-astra', 'low'), 'critic': ('gpt-6.3-astra', 'low'),
    'debugger': ('gpt-6.3-astra', 'low'), 'code-reviewer': ('gpt-6.3-astra', 'low'),
    'verifier': ('gpt-6.3-astra', 'low'), 'executor': ('gpt-6-luna', 'xhigh'),
    'team-executor': ('gpt-6-luna', 'xhigh'), 'explore': ('gpt-6-luna', 'xhigh'),
    'researcher': ('gpt-6-luna', 'xhigh'), 'test-engineer': ('gpt-6-luna', 'xhigh'),
    'code-simplifier': ('gpt-6-luna', 'xhigh'), 'designer': ('gpt-6-luna', 'xhigh'),
    'writer': ('gpt-6-luna', 'xhigh'), 'vision': ('gpt-6-luna', 'xhigh'),
    'dependency-expert': ('gpt-6-luna', 'xhigh'), 'git-master': ('gpt-6-luna', 'xhigh'),
}
assert set(config['agentModels']) == set(expected), (set(config['agentModels']) ^ set(expected))
assert set(config['agentReasoning']) == set(expected)
for role, (model, effort) in expected.items():
    native = tomllib.loads((codex / 'agents' / f'{role}.toml').read_text())
    actual = (native['model'], native['model_reasoning_effort'])
    assert actual == (model, effort), (role, actual, (model, effort))
assert (root / 'AGENTS.md').read_text().count('<!-- OMX:HYBRID:START -->') == 1
assert (root / 'AGENTS.md').read_text().count('<!-- OMX:HYBRID:END -->') == 1
assert not (root / '.codex' / 'auth.json').exists(), 'project auth.json must not exist'
assert (root / '.omx' / 'backups' / 'pre-hybrid-20261213' / 'project-codex').is_dir()
print(f'Config verification: PASS ({len(expected)} native roles)')
PY

printf '\nOMX doctor (sandbox spawn failures may be environment-only):\n'
omx doctor || true
printf '\nUser-scope MCPs:\n'
unset CODEX_HOME
codex mcp list
printf '\nProject-scope MCPs:\n'
export CODEX_HOME="$ROOT/.codex"
codex mcp list
printf '\nAuthentication status:\n'
unset CODEX_HOME
codex login status
