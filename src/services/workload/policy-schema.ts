import { z } from "zod";

export const EMPLOYMENT_CATEGORIES = [
  "VERIFIED_M1",
  "OTHER_CORE",
  "OTHER_PERMANENT",
  "VISITING",
  "UNKNOWN",
] as const;

export const policyClassSizeTierSchema = z
  .object({
    min_students: z.number().int().min(0).max(5000),
    max_students: z.number().int().min(0).max(5000).nullable().optional(),
    factor: z.number().min(0.1).max(5),
  })
  .refine(
    (t) => t.max_students === null || t.max_students === undefined || t.max_students >= t.min_students,
    { message: "max_students phải >= min_students." }
  );

export const policyReductionRuleSchema = z
  .object({
    code: z.string().trim().min(1).max(48),
    label: z.string().trim().min(1).max(200),
    role_code: z.string().trim().max(48).nullable().optional(),
    reduction_hours: z.number().min(0).max(1000).nullable().optional(),
    reduction_percent: z.number().min(0).max(100).nullable().optional(),
  })
  .refine(
    (r) => (r.reduction_hours !== null && r.reduction_hours !== undefined) || (r.reduction_percent !== null && r.reduction_percent !== undefined),
    { message: "Quy tắc giảm trừ phải khai báo reduction_hours hoặc reduction_percent." }
  );

export const workloadPolicyConfigSchema = z
  .object({
    base_target_hours: z.number().min(0).max(2000).nullable().optional(),
    year_target_hours: z.number().min(0).max(4000).nullable().optional(),
    semester_share_ratio: z.number().min(0.05).max(1).nullable().optional(),
    max_permitted_hours: z.number().min(0).max(4000).nullable().optional(),
    theory_factor: z.number().min(0.05).max(5),
    practice_factor: z.number().min(0.05).max(5),
    class_size_tiers: z.array(policyClassSizeTierSchema).max(20).default([]),
    reduction_rules: z.array(policyReductionRuleSchema).max(30).default([]),
    rounding_scale: z.number().int().min(0).max(4).default(2),
  })
  .refine(
    (c) =>
      (c.base_target_hours !== null && c.base_target_hours !== undefined) ||
      (c.year_target_hours !== null &&
        c.year_target_hours !== undefined &&
        c.semester_share_ratio !== null &&
        c.semester_share_ratio !== undefined),
    {
      message:
        "Phải khai báo base_target_hours (học kỳ) hoặc đồng thời year_target_hours và semester_share_ratio (không tự chia đôi năm học).",
    }
  )
  .refine(
    (c) => {
      if (
        c.max_permitted_hours !== null &&
        c.max_permitted_hours !== undefined &&
        c.base_target_hours !== null &&
        c.base_target_hours !== undefined
      ) {
        return c.max_permitted_hours >= c.base_target_hours;
      }
      return true;
    },
    { message: "max_permitted_hours không được nhỏ hơn base_target_hours." }
  );

export type WorkloadPolicyConfig = z.infer<typeof workloadPolicyConfigSchema>;

export const createPolicySchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    scope_type: z.enum(["SEMESTER", "ACADEMIC_YEAR"]),
    semester_id: z.string().uuid().nullable().optional(),
    academic_year_id: z.string().uuid().nullable().optional(),
    employment_category: z.string().trim().min(2).max(48).default("VERIFIED_M1"),
    source_document: z.string().trim().min(2).max(255),
    effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effective_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    is_synthetic: z.boolean().default(false),
    config: workloadPolicyConfigSchema,
  })
  .refine(
    (p) => !p.effective_to || p.effective_from <= p.effective_to,
    { message: "effective_from phải nhỏ hơn hoặc bằng effective_to." }
  )
  .refine(
    (p) =>
      (p.scope_type === "SEMESTER" && Boolean(p.semester_id)) ||
      (p.scope_type === "ACADEMIC_YEAR" && Boolean(p.academic_year_id)),
    { message: "Chính sách SEMESTER cần semester_id; chính sách ACADEMIC_YEAR cần academic_year_id." }
  );

export function normalizeEmploymentCategory(raw: string | null | undefined): string {
  if (!raw) return "UNKNOWN";
  const u = raw.trim().toUpperCase();
  if (u === "OTHER_PERMANENT") return "OTHER_CORE";
  return u;
}

export function dateRangesOverlap(
  aStart: string | null,
  aEnd: string | null,
  bStart: string | null,
  bEnd: string | null
): boolean {
  const s1 = aStart ?? "1900-01-01";
  const e1 = aEnd ?? "2999-12-31";
  const s2 = bStart ?? "1900-01-01";
  const e2 = bEnd ?? "2999-12-31";
  return s1 <= e2 && s2 <= e1;
}
