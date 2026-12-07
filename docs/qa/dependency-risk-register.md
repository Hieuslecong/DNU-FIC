# DNU-FIC V1.1.0-RC.3 — Dependency Risk Register (`DEPENDENCY_SECURITY_ACCEPTANCE`)

- **Baseline Audit Timestamp**: `2026-12-07`
- **Command Run**: `npm audit --omit=dev --json > docs/evidence/rc3/npm-audit-prod.json`
- **Evidence File**: [npm-audit-prod.json](file:///home/aiot-ws1/DNU-FIC/docs/evidence/rc3/npm-audit-prod.json)
- **Summary Counts**: **Critical = 0**, **High = 3**, **Moderate = 8**, **Low = 0**, **Info = 0** (Total = **11**).
- **Hardening Policy**: Zero blind `npm audit fix --force` mutations applied; V1.1 Lean stack versions (`next@15.5.29`, `exceljs@4.4.0`, `zod@3.24.3`) preserved cleanly without breaking major-version swaps.

## 1. Detailed Advisory Register (All 11 Packages)

| # | Package | Installed Version | Direct / Transitive | Severity | Advisory / IDs | Upstream Fix Requirement | Reachability in DNU-FIC & Compensating Controls | Decision (Pilot) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `postcss` | `8.4.31`, `8.5.34` | Transitive (`next`) | **HIGH** | `GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849` | `next@16.5.1` (`isSemVerMajor: true`) | Build-time CSS pipeline only (`next build`). App accepts no user-supplied CSS or external `.map` source comments at runtime. | **ACCEPT WITH MITIGATION** |
| 2 | `sharp` | `0.34.5` | Transitive (`next`) | **HIGH** | `GHSA-f88m-g3jw-g9cj` (libvips), `GHSA-rgj7-g3m4-5g8c` (libheif), `GHSA-wq5f-xc86-pv6w` (librsvg) | `>=0.35.5` (`fixAvailable: true`, major bump on pre-release/Next peer) | `next/image` remote domains and arbitrary public image uploads are not enabled; internal authenticated pilot users only. Upgrade `sharp` cleanly in post-pilot maintenance window. | **ACCEPT WITH MITIGATION** |
| 3 | `zod` | `3.24.3` | **Direct** | **HIGH** | `GHSA-mrhx-c7xc-m3w5` (OOM on oversized constrained collections, `<4.6.6`) | `zod@4.6.7` (`isSemVerMajor: true`) | All mutating APIs require authenticated RBAC session (`getAuthContext`), CSRF origin check, bounded JSON payloads, and rate-limited login. Upgrading Zod v3 → v4 is a breaking schema-API change outside RC.3 feature freeze. | **ACCEPT WITH MITIGATION** |
| 4 | `next` | `15.5.29` | **Direct** | **MODERATE** | Transitive via `postcss` | `next@16.5.1` (`isSemVerMajor: true`) | Build-time `postcss` exposure only (see #1). Preserving Next.js 15 baseline avoids breaking App Router / React 19 compatibility under feature freeze. | **ACCEPT WITH MITIGATION** |
| 5 | `exceljs` | `4.4.0` | **Direct** | **MODERATE** | Transitive via `archiver`, `uuid` | `npm` metadata points to `exceljs@3.4.0` (`isSemVerMajor: true`, downgrade) | Downgrading to 3.4.0 breaks OOXML parsing/export features. Access restricted to authenticated `TECH_ADMIN` / `FACULTY_LEAD` / `DEPT_HEAD` / `ACADEMIC_STAFF` with `.xlsx` MIME/header validation and strict single-sheet parser limits. | **ACCEPT WITH MITIGATION** |
| 6 | `archiver` | `5.3.2` | Transitive (`exceljs`) | **MODERATE** | Transitive via `archiver-utils`, `zip-stream` | Tied to `exceljs` (`isSemVerMajor`) | Used solely inside server-controlled `.xlsx` zip packaging/parsing; not exposed directly to untrusted archive extraction APIs. | **ACCEPT WITH MITIGATION** |
| 7 | `archiver-utils` | `2.1.0`, `3.0.4` | Transitive (`archiver`) | **MODERATE** | Transitive via `glob` | Tied to `exceljs` (`isSemVerMajor`) | Server-side ExcelJS packaging helper only; no arbitrary filesystem path or glob input from end users. | **ACCEPT WITH MITIGATION** |
| 8 | `glob` | `7.2.3` | Transitive (`archiver-utils`, `rimraf`) | **MODERATE** | `GHSA-c6wh-w8c3-cv3g` (`<=14.0.5`, brace ignore bypass) | Tied to `exceljs` (`isSemVerMajor`) | Application never passes user input or dynamic brace patterns to `glob`. | **ACCEPT (UNREACHABLE)** |
| 9 | `rimraf` | `2.7.1` | Transitive (`exceljs` tree) | **MODERATE** | Transitive via `glob` | Transitive | Not invoked by runtime Next.js API or service code paths. | **ACCEPT (UNREACHABLE)** |
| 10 | `uuid` | `8.3.2` | Transitive (`exceljs`) | **MODERATE** | `GHSA-w5hq-g745-h8pq` (`<11.1.1`, v3/v5/v6 buf bounds) | Tied to `exceljs` (`isSemVerMajor`) | Application code uses Node `crypto.randomUUID()` exclusively; `exceljs` only generates internal workbook GUIDs without attacker-controlled byte buffers. | **ACCEPT (UNREACHABLE)** |
| 11 | `zip-stream` | `4.1.1` | Transitive (`archiver`) | **MODERATE** | Transitive via `archiver-utils` | Tied to `exceljs` (`isSemVerMajor`) | Internal ExcelJS ZIP generation stream only. | **ACCEPT WITH MITIGATION** |

## 2. Gate Evaluation

- **`DEPENDENCY_SECURITY_ACCEPTANCE`**: **PASS (Pilot-Controlled Risk Posture)** — 0 Critical vulnerabilities; all 3 High and 8 Moderate advisories are inventoried with lockfile versions, reachability evidence, and active compensating controls without introducing breaking major-version churn during feature freeze.
- **Post-Pilot Action**: Plan a dedicated major-upgrade sprint (`next@16`, `zod@4`, `sharp>=0.35.5`, ExcelJS ZIP audit) prior to unrestricted campus-wide production launch.
