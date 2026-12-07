# Stage 5 — Configurable Evaluation Scoring & Rating Policy (`D09`, `D10`)

## 1. Non-Fabrication Principle
- DNU-FIC V1.1 Lean **does not hardcode institutional weights, survey thresholds, or HR rating tiers** before official university approval (`D09`, `D10`).
- No AI/LLM calls are used to generate or infer HR conclusions about faculty members.

## 2. Policy Versioning & Official Guard
- `EvaluationCriteriaVersion` supports configurable criterion groups (`criteria[]` with max score / optional approved weight), `rating_tiers[]`, `isOfficial`, and lifecycle states (`DRAFT` → `APPROVED` → `ARCHIVED`).
- If an `EvaluationCycle` has no `criteriaVersion`, or the linked `EvaluationCriteriaVersion` is not `APPROVED`, or `isOfficial === false` for non-synthetic faculty:
  - Self-assessment text, verified teaching metrics, evidence, and leadership reviews CAN still be saved and reviewed.
  - Automatic semester classification MUST return `rating_status = "POLICY_NOT_CONFIGURED"` and `computed_rating_label = null`.
- Survey averages (`LIKERT_5`) are strictly informational analytics (`avg`, `distribution`, `validResponseCount`, `responseRate`) and are NEVER used alone to rank faculty or produce HR conclusions.
