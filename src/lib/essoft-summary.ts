import { z } from "zod";
import { createHash, timingSafeEqual } from "node:crypto";

const APPROVAL = "CNTT-K15-K20";
const statusNames = ["Đang học", "Bảo lưu", "Thôi học", "Bỏ học", "Tốt nghiệp", "Khác"] as const;
const count = z.number().int().min(0).max(100_000);
const percentage = z.number().min(0).max(100);
const label = z.string().trim().min(1).max(200);
const statusCounts = z.object({
  "Đang học": count,
  "Bảo lưu": count,
  "Thôi học": count,
  "Bỏ học": count,
  "Tốt nghiệp": count,
  "Khác": count,
}).strict();
const percentages = z.object({
  "Đang học": percentage,
  "Bảo lưu": percentage,
  "Thôi học": percentage,
  "Bỏ học": percentage,
  "Tốt nghiệp": percentage,
  "Khác": percentage,
}).strict();
const decision = z.object({
  year: z.string().trim().min(4).max(32),
  term: z.number().int().min(1).max(4),
  type: z.number().int().min(0).max(100),
  date: z.string().max(40),
  count,
  label,
}).strict();
const classRow = z.object({
  id_lop: z.number().int().positive().max(1_000_000),
  ten_lop: label,
  khoa_hoc: z.number().int().min(15).max(20),
  enrollment: count,
  status_counts: statusCounts,
  percentages,
  decision_timeline: z.array(decision).max(10_000),
}).strict();
const catalogRow = z.object({
  id: z.number().int().positive().max(1_000_000),
  name: label,
  cohort: z.number().int().min(15).max(20),
}).strict();
const globalDecision = z.object({
  type: z.number().int().min(0).max(100),
  label,
  count,
}).strict();
const timelinePeriod = z.object({
  year: z.string().trim().min(4).max(32),
  term: z.union([z.number().int().min(1).max(4), z.string().trim().min(1).max(32)]),
  decisions: z.array(globalDecision).max(100),
}).strict();
const retakeCourse = z.object({
  course: label,
  credits: z.number().min(0).max(100),
  type: z.enum(["Học lại", "Thi lại"]),
  student_count: count,
}).strict();
const teachingRow = z.object({
  faculty_id: z.union([z.number().int().safe(), z.string().trim().min(1).max(80)]),
  faculty: label,
  academic_year: z.string().trim().min(4).max(32),
  term: z.number().int().min(1).max(4),
  hours_scheduled: z.number().min(0).max(1_000_000),
  hours_approved: z.number().min(0).max(1_000_000),
}).strict();

const credits = z.number().min(0).max(10_000_000);
const classId = catalogRow.shape.id;
const curriculumCourse = z.object({
  stt: count,
  semester: count,
  code: label,
  name: label,
  credits: z.number().min(0).max(50),
  conditional: z.boolean(),
  term_code: z.string().max(40).optional(),
  prerequisite: z.string().max(200).optional(),
}).strict();
const curriculumProgram = z.object({
  class_id: classId,
  class_name: label,
  program_id: z.number().int().positive().optional(),
  major: z.string().max(200),
  major_code: z.string().max(40),
  cohort_label: z.string().max(80),
  declared_credits: z.number().min(0).max(500).nullable(),
  course_count: count,
  unique_course_codes: count,
  sum_regular_credits: z.number().min(0).max(500),
  sum_conditional_credits: z.number().min(0).max(500),
  courses: z.array(curriculumCourse).max(500),
}).strict();
const courseAnalytic = z.object({
  code: label,
  name: label,
  credits: z.number().min(0).max(50),
  semester: z.string().max(40),
  graded_students: count,
  failed_students: count,
  fail_rate: percentage.nullable(),
  retake_records: count,
  reexam_records: count,
  unique_affected_students: count,
}).strict();
const classAnalytic = z.object({
  class_id: classId,
  class_name: label,
  student_count_transcript: count,
  gpa_distribution: z.record(label, count),
  credit_distribution: z.record(label, count),
  course_analytics: z.array(courseAnalytic).max(500),
  curriculum_reconciliation: z.object({
    ctdt_unique_codes: count,
    transcript_unique_codes: count,
    ungraded_in_transcript_count: count,
    ungraded_in_transcript_codes: z.array(label).max(200),
    retake_codes_matched_ctdt: count,
    retake_codes_outside_ctdt: z.array(label).max(200),
    timetable_matched_ctdt_codes: z.array(label).max(500),
    note: label,
  }).strict(),
}).strict();
const coverage = z.object({
  id_lop: classId,
  years: z.array(z.string().regex(/^\d{4}-\d{4}$/)).max(30),
  rows: z.object({ "Học lại": count, "Thi lại": count }).strict(),
  affected: count,
  students_at_risk: count,
  provisional_debt_credits: credits,
  reason: z.literal("empty_roster_no_program").optional(),
}).strict();

// Explicit projection. Collector-side metadata such as menus, URLs and debug strings never reach storage.
const modules = z.object({
  qlsinhvien: z.object({
    status: z.literal("ok"),
    decisions_without_valid_period: count,
    history_missing_code_by_class: z.array(z.object({ id_lop: classId, count }).strict()).max(67),
  }),
  nhapdiem: z.object({
    status: z.literal("ok"),
    provisional_debt_credits: credits,
    course_rows: count,
    course_key_basis: z.literal("Ma_sv + Ky_hieu"),
    coverage: z.array(coverage).length(67),
    issues: z.array(z.never()).max(0).optional(),
    curriculums: z.array(curriculumProgram).max(200).optional(),
    analytics: z.array(classAnalytic).max(200).optional(),
  }),
  klgd: z.object({
    status: z.literal("ok"),
    records_total: count,
    source_records_total: count,
    records_total_consistent: z.boolean(),
    used_data_length: z.boolean(),
  }),
});

export type AcademicAnomaly = {
  code: "MISSING_STUDENT_CODE" | "INVALID_PERIOD" | "RETAKES_EXCEED_ROSTER" | "NO_PROGRAM" | "KLGD_ZERO_TOTAL";
  id_lop?: number;
  count: number;
};
export type CurriculumCourse = z.infer<typeof curriculumCourse>;
export type CurriculumProgram = z.infer<typeof curriculumProgram>;
export type CourseAnalytic = z.infer<typeof courseAnalytic>;
export type ClassAnalytic = z.infer<typeof classAnalytic>;

export const summaryPayloadSchema = z.object({
  meta: z.object({
    generated_at: z.string().datetime({ offset: true }),
    scope: z.literal("CNTT K15-K20"),
    catalog_class_count: z.literal(67),
    source_status: z.object({
      qlsinhvien: z.literal("ok"),
      nhapdiem: z.literal("ok"),
      klgd: z.literal("ok"),
    }).strict(),
    pii_policy: z.string().min(1).max(200),
  }).strict(),
  summary: z.object({
    student_count: count,
    status_counts: statusCounts,
    percentages,
    class_count: z.literal(67),
  }).strict(),
  class_catalog: z.array(catalogRow).length(67),
  classes: z.array(classRow).length(67),
  decision_timeline: z.array(timelinePeriod).max(500),
  target_validation: z.null(),
  courses_retake_top: z.array(retakeCourse).max(1000),
  risk_summary: z.object({
    student_count: count,
    students_at_risk: count,
    risk_rate: percentage,
  }).strict(),
  teaching_load: z.array(teachingRow).max(10_000),
  extended_modules: z.record(z.string(), z.unknown()),
}).strict();

export type SummaryPayload = z.infer<typeof summaryPayloadSchema>;

const sensitiveKey = /(?:^|_)(?:ma_sv|masv|student_id|student_code|ho_ten|hoten|full_name|cccd|cmnd|sdt|phone|mobile|email|address|dia_chi|ngay_sinh|ngaysinh|birth_date|idcard|passport|dien_thoai|dienthoai)(?:$|_)/i;
const sensitiveValues = [
  /(?<![\w.+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?![\w.-])/i,
  /(?<!\d)(?:\+?84[\s.-]?|0)(?:\d[\s.-]?){8,10}(?!\d)/,
  /(?<!\d)\d{12}(?!\d)/,
  /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
];

function assertNoSensitive(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) assertNoSensitive(item);
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (sensitiveKey.test(key)) throw new Error("Sensitive field is not accepted");
      assertNoSensitive(child);
    }
    return;
  }
  if (typeof value === "string" && sensitiveValues.some(pattern => pattern.test(value))) {
    throw new Error("Sensitive value is not accepted");
  }
}

function sameNumber(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 0.011;
}

export function parseSummaryPayload(input: unknown) {
  const parsed = summaryPayloadSchema.safeParse(input);
  if (!parsed.success) throw new Error("Payload schema is invalid");
  const data = parsed.data;
  assertNoSensitive(data);

  if (data.meta.source_status.qlsinhvien !== "ok" ||
      data.meta.source_status.nhapdiem !== "ok" || data.meta.source_status.klgd !== "ok") {
    throw new Error("All source feeds must be complete before publishing");
  }

  const catalogById = new Map(data.class_catalog.map(row => [row.id, row]));
  if (catalogById.size !== 67) throw new Error("Class catalog contains duplicate ids");
  const classIds = new Set<number>();
  const observedTotals = Object.fromEntries(statusNames.map(name => [name, 0])) as Record<(typeof statusNames)[number], number>;
  let studentTotal = 0;
  const expectedTimeline = new Map<string, number>();

  for (const row of data.classes) {
    if (classIds.has(row.id_lop)) throw new Error("Class summary contains duplicate ids");
    classIds.add(row.id_lop);
    const catalog = catalogById.get(row.id_lop);
    if (!catalog || catalog.name !== row.ten_lop || catalog.cohort !== row.khoa_hoc) {
      throw new Error("Class summary does not match the catalog");
    }
    const classTotal = statusNames.reduce((sum, name) => sum + row.status_counts[name], 0);
    if (classTotal !== row.enrollment) throw new Error("Class status counts do not equal enrollment");
    studentTotal += row.enrollment;
    for (const name of statusNames) {
      observedTotals[name] += row.status_counts[name];
      const expectedPercent = row.enrollment ? 100 * row.status_counts[name] / row.enrollment : 0;
      if (!sameNumber(row.percentages[name], expectedPercent)) throw new Error("Class percentages do not reconcile");
    }
    for (const event of row.decision_timeline) {
      const key = JSON.stringify([event.year, String(event.term), event.type, event.label]);
      expectedTimeline.set(key, (expectedTimeline.get(key) ?? 0) + event.count);
    }
  }

  if (classIds.size !== 67 || studentTotal !== data.summary.student_count ||
      data.summary.class_count !== 67) throw new Error("Full class summary is incomplete");
  for (const name of statusNames) {
    if (observedTotals[name] !== data.summary.status_counts[name]) throw new Error("Overall status counts do not reconcile");
    const expectedPercent = studentTotal ? 100 * observedTotals[name] / studentTotal : 0;
    if (!sameNumber(data.summary.percentages[name], expectedPercent)) throw new Error("Overall percentages do not reconcile");
  }

  const receivedTimeline = new Map<string, number>();
  for (const period of data.decision_timeline) {
    for (const item of period.decisions) {
      const key = JSON.stringify([period.year, String(period.term), item.type, item.label]);
      receivedTimeline.set(key, (receivedTimeline.get(key) ?? 0) + item.count);
    }
  }
  if (expectedTimeline.size !== receivedTimeline.size ||
      [...expectedTimeline].some(([key, value]) => receivedTimeline.get(key) !== value)) {
    throw new Error("Decision timeline does not reconcile with class events");
  }

  const extended = modules.parse(data.extended_modules);
  const { qlsinhvien: ql, nhapdiem: nd, klgd } = extended;
  const anomalies: AcademicAnomaly[] = [];
  const sizes = new Map(data.classes.map(c => [c.id_lop, c.enrollment]));
  const seen = new Set<number>();
  for (const item of ql.history_missing_code_by_class) {
    if (seen.has(item.id_lop) || item.count > (sizes.get(item.id_lop) ?? -1)) {
      throw new Error("Invalid decision coverage");
    }
    seen.add(item.id_lop);
    anomalies.push({ code: "MISSING_STUDENT_CODE", ...item });
  }
  if (ql.decisions_without_valid_period) {
    anomalies.push({ code: "INVALID_PERIOD", count: ql.decisions_without_valid_period });
  }
  seen.clear();
  let courseRows = 0, risks = 0, debt = 0;
  for (const row of nd.coverage) {
    const id_lop = row.id_lop;
    const size = sizes.get(id_lop);
    const n = row.rows["Học lại"] + row.rows["Thi lại"];
    if (size === undefined || seen.has(id_lop) || row.students_at_risk > row.affected ||
        row.affected > n || (row.affected === 0 && (row.provisional_debt_credits || n)) ||
        (row.reason ? size || n : !row.years.length)) {
      throw new Error("Invalid class retake coverage");
    }
    if (row.reason) anomalies.push({ code: "NO_PROGRAM", id_lop, count: 1 });
    if (row.affected > size) anomalies.push({ code: "RETAKES_EXCEED_ROSTER", id_lop, count: row.affected });
    seen.add(id_lop);
    courseRows += n;
    risks += row.students_at_risk;
    debt += row.provisional_debt_credits;
  }
  const risk = data.risk_summary;
  if (risk.student_count !== studentTotal || risk.students_at_risk !== risks ||
      !sameNumber(risk.risk_rate, studentTotal ? 100 * risks / studentTotal : 0) ||
      !sameNumber(debt, nd.provisional_debt_credits) || courseRows !== nd.course_rows) {
    throw new Error("Retake and risk totals do not reconcile");
  }
  const rows = data.teaching_load.length;
  const fallback = klgd.source_records_total === 0 && rows > 0;
  if (klgd.records_total !== rows || (!fallback && klgd.source_records_total !== rows) ||
      klgd.used_data_length !== fallback || klgd.records_total_consistent === fallback) {
    throw new Error("Teaching load total does not reconcile");
  }
  if (fallback) anomalies.push({ code: "KLGD_ZERO_TOTAL", count: rows });
  return { ...data, extended_modules: extended, anomalies };
}

export type AcademicSnapshot = ReturnType<typeof parseSummaryPayload>;

// Keys in JSONB can change order on read. Preserve array order because rankings are significant.
export function snapshotHash(payload: AcademicSnapshot) {
  const canonical = JSON.stringify(payload, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
      : value);
  return createHash("sha256").update(canonical).digest("hex");
}

export function parseStoredSnapshot(input: unknown) {
  const stored = z.object({ anomalies: z.unknown() }).passthrough().parse(input);
  const candidate = { ...stored };
  delete candidate.anomalies;
  return parseSummaryPayload(candidate);
}

export function summaryIngestEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ESSOFT_SUMMARY_INGEST_APPROVED === APPROVAL &&
    typeof env.DNU_FIC_SYNC_TOKEN === "string" && env.DNU_FIC_SYNC_TOKEN.length >= 32;
}

export function summaryPublishEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ESSOFT_SUMMARY_WEB_APPROVED === APPROVAL;
}

export function matchesBearerToken(header: string | null, expected: string): boolean {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1], "utf8");
  const required = Buffer.from(expected, "utf8");
  return provided.length === required.length && timingSafeEqual(provided, required);
}

export const SUMMARY_APPROVAL = APPROVAL;
export const SUMMARY_SCOPE = "CNTT-K15-K20";
