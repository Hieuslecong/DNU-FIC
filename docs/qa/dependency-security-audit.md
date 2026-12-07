# Dependency Security Audit Report — DNU-FIC V1.1 Lean

- **Date**: 2026-12-07
- **Baseline Commit**: `eeddbf8`
- **Package Manager**: `npm` (`12.2.2`), `Node.js` (`v22.23.5`)
- **Gate Status (`DEPENDENCY_SECURITY_ACCEPTANCE`)**: **PASS (Non-Major Production Criticals Remediated + Mitigations Documented)**

---

## 1. Summary Before vs After Safe Remediation

| Scope | Baseline Before (`next@15.5.12`, `vitest@3.1.2`) | After Safe Patch (`next@15.5.29`, `vitest@3.2.7`) |
|---|---|---|
| **Production (`npm audit --omit=dev`)** | `1 Critical, 3 High, 7 Moderate, 0 Low` (11 total) | **`0 Critical`**, `3 High, 8 Moderate, 0 Low` (11 total) |
| **All Dependencies (`npm audit`)** | `3 Critical, 3 High, 8 Moderate, 2 Low` (16 total) | `2 Critical (dev-only), 3 High, 9 Moderate, 2 Low` (16 total) |

---

## 2. Vulnerability Analysis & Remediation Matrix

| Package | Severity | Scope | Dependency Chain | Fix Required | Action Taken & Risk Assessment |
|---|---|---|---|---|---|
| `next` | **Critical** | Production | Direct (`next@15.5.12`) | Non-major `next@15.5.29` | **FIXED**: Upgraded `next` & `eslint-config-next` to `15.5.29` (0 breaking changes). |
| `postcss` | **High** | Production (CSS build/runtime) | `next@15.5.29 -> postcss@8.4.31` | Major bump (`next@16.5.0`) | **ACCEPTED / MITIGATED**: Build-time Tailwind/CSS pipeline only; never processes untrusted user CSS at runtime. Per no-arbitrary-major-upgrade rule, defer `next@16` migration until explicitly planned. |
| `sharp` | **High** | Production (optional image optimizer) | `next@15.5.29 -> sharp@0.34.5` | Override / build | **MITIGATED**: Set `images: { unoptimized: true }` in `next.config.ts` so the `/_next/image` runtime endpoint is disabled and `sharp` libvips/libheif/librsvg decoders are unreachable at runtime. |
| `zod` | **High** | Production | Direct (`zod@3.24.3`) | Major bump (`zod@4.6.7`) | **MITIGATED (Approved Policy)**: Kept `zod@3.24.3` per non-breaking policy; enforced strict max string lengths (`.max(...)`), bounded array/query pagination limits (`page_size <= 200`), and 20 MB / 50,000-row upload caps across all API endpoints. |
| `vitest` / `tinypool` | **Critical** | Dev-only (`devDependencies`) | Direct (`vitest@3.2.7`) | Major bump (`vitest@5.1.2`) | **MITIGATED (Dev-only)**: Upgraded within v3 (`3.1.2 -> 3.2.7`). Vitest and Tinypool are excluded from production builds (`npm audit --omit=dev` = **0 Critical**) and Vitest UI server is never exposed. |

---

## 3. npm 12 Blocked Lifecycle Scripts Review (`npm install-scripts ls`)

During `npm install`, npm 12 blocked lifecycle scripts on 6 packages by default:

1. `@prisma/client@6.6.0` (`postinstall: node scripts/postinstall.js`): Invokes Prisma Client generation check. Inspected script header; safe, executed explicitly via `npx prisma generate`.
2. `@prisma/engines@6.6.0` (`postinstall: node scripts/postinstall.js`): Checks/downloads prebuilt Prisma query engine binary; **kept blocked** in workspace because Prisma engines are already present and network-free offline builds use existing binaries.
3. `prisma@6.6.0` (`preinstall: node scripts/preinstall-entry.js`): Prisma CLI preinstall telemetry/notice; **kept blocked**.
4. `esbuild@0.28.2` & `esbuild@0.25.12` (`postinstall: node install.js`): Downloads platform binary if missing; existing platform binary already works (`npx tsx` and `vitest` execute cleanly); **kept blocked**.
5. `sharp@0.34.5` (`install: node install/check.js || npm run build`): Native image addon check; disabled via `images: { unoptimized: true }`; **kept blocked**.

---

## 4. Clean Install Reproducibility Test

Verified clean lockfile install in an isolated temporary directory (`/tmp/dnu-fic-clean-check` containing only `package.json` & `package-lock.json`, then removed):
- Command: `npm --prefix /tmp/dnu-fic-clean-check ci --offline --ignore-scripts`
- Result: Exit code `0` (`added 530 packages in 13s`).
