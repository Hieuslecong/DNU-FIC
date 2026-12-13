import type { ClassAnalytic, CourseAnalytic, CurriculumProgram, SummaryPayload } from "./essoft-summary";

type AcademicKey = "repeat" | "resit" | "risk" | "debt";
type CountKey = "total" | "active" | "leave" | "withdrawn" | "drop" | "graduated" | "other" | "missing" | "mismatch" | "decisions";
export type Row = { id: number; name: string; cohort: number } & Record<CountKey, number> & Record<AcademicKey, number | null>;

type Data = Record<string, unknown>;
function data(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function number(value: unknown, decimal = false): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 &&
    (decimal || Number.isSafeInteger(value)) ? value : null;
}

// A duplicate school class is ambiguous. Never silently double count or take the last row.
function index(source: unknown) {
  const map = new Map<number, Data | null>();
  if (Array.isArray(source)) {
    for (const item of source) {
      const record = data(item);
      const id = number(record.id_lop);
      if (id) map.set(id, map.has(id) ? null : record);
    }
  }
  return map;
}

export function invalidPeriods(payload: SummaryPayload) {
  return number(data(payload.extended_modules?.qlsinhvien).decisions_without_valid_period);
}

export function rows(payload: SummaryPayload): Row[] {
  const records = index(data(payload.extended_modules?.nhapdiem).coverage);
  const gaps = index(data(payload.extended_modules?.qlsinhvien).history_missing_code_by_class);
  return payload.classes.map(group => {
    const { id_lop: id, ten_lop: name, khoa_hoc: cohort, enrollment: total, status_counts: counts } = group;
    const source = records.get(id);
    const grades = source?.reason ? undefined : source;
    const repeat = number(data(grades?.rows)["Học lại"]);
    const resit = number(data(grades?.rows)["Thi lại"]);
    const risk = number(grades?.students_at_risk);
    const debt = number(grades?.provisional_debt_credits, true);
    const affected = number(grades?.affected);
    const mismatch = Number((affected ?? 0) > total || (risk ?? 0) > total ||
      (total === 0 && [repeat, resit, debt].some(value => (value ?? 0) > 0)));
    return {
      id, name, cohort, total, active: counts["Đang học"], leave: counts["Bảo lưu"],
      withdrawn: counts["Thôi học"], drop: counts["Bỏ học"], graduated: counts["Tốt nghiệp"],
      other: counts["Khác"], repeat, resit, debt, risk, mismatch,
      missing: number(gaps.get(id)?.count) ?? 0,
      decisions: group.decision_timeline.reduce((n, item) => n + item.count, 0),
    };
  });
}

export function sum(input: Row[]): Row {
  const result: Row = {
    id: 0, name: "Tổng", cohort: 0, total: 0, active: 0, leave: 0, withdrawn: 0, drop: 0,
    graduated: 0, other: 0, missing: 0, mismatch: 0, decisions: 0,
    repeat: null, resit: null, debt: null, risk: null,
  };
  for (const row of input) {
    for (const key of ["total", "active", "leave", "withdrawn", "drop", "graduated", "other", "missing", "mismatch", "decisions"] as const) {
      result[key] += row[key];
    }
    for (const key of ["repeat", "resit", "debt", "risk"] as const) {
      if (row[key] !== null) result[key] = (result[key] ?? 0) + row[key];
    }
  }
  return result;
}

function metric(key: AcademicKey | CountKey, label: string, unit: string, source: string, formula: string, limitation: string, verification: string) {
  return {
    key, id: key, label, unit, source, formula, limitation, verification,
    grain: "Lớp", numerator: formula, denominator: "Không áp dụng", filters: "Khóa, lớp và bộ lọc danh sách",
  };
}

const status = (key: CountKey, label: string) =>
  metric(key, label, "hồ sơ", "QLSV · status_counts", "Cộng hồ sơ có trạng thái “" + label + "”",
    "Trạng thái tại thời điểm chụp", "Đối chiếu tổng trạng thái với sĩ số");

export const metrics = [
  metric("total", "Sĩ số", "hồ sơ", "QLSV · enrollment", "Cộng hồ sơ các lớp", "Gồm cả hồ sơ đã tốt nghiệp hoặc ngừng học", "Đối chiếu summary.student_count"),
  status("active", "Đang học"), status("leave", "Bảo lưu"), status("withdrawn", "Thôi học"),
  status("drop", "Bỏ học"), status("graduated", "Tốt nghiệp"), status("other", "Khác"),
  ...(["repeat", "resit"] as const).map(key => {
    const label = key === "repeat" ? "Học lại" : "Thi lại";
    return metric(key, label, "lượt", "Nhập điểm · coverage.rows", "Cộng số dòng “" + label + "”",
      "Một sinh viên có thể có nhiều lượt", "Tổng hai loại khớp course_rows");
  }),
  metric("debt", "Tín chỉ nợ tạm tính", "tín chỉ", "Nhập điểm · provisional_debt_credits",
    "Cộng tín chỉ một lần cho mỗi cặp Ma_sv và Ky_hieu", "Có thể đã hoàn thành sau lần thi lại", "Đối chiếu tổng nguồn, không có mã cá nhân để kiểm tra lại"),
  metric("risk", "Vượt ngưỡng tạm tính", "sinh viên", "Nhập điểm · students_at_risk",
    "Cộng số sinh viên vượt ngưỡng cảnh báo của nguồn", "Chỉ báo tạm tính, không phải kết luận học vụ", "Đối chiếu risk_summary.students_at_risk"),
  metric("missing", "Thiếu mã sinh viên", "hồ sơ", "QLSV · history_missing_code_by_class",
    "Cộng số hồ sơ thiếu mã", "Thiếu lịch sử quyết định", "Đối chiếu danh sách lớp bị ảnh hưởng"),
  metric("mismatch", "Lệch dữ liệu", "lớp", "QLSV và Nhập điểm",
    "Đếm lớp có số sinh viên liên quan vượt sĩ số hoặc lớp trống có phát sinh", "Không tự loại bỏ phát sinh", "So sánh theo ID lớp"),
  metric("decisions", "Quyết định có kỳ", "lượt", "QLSV · decision_timeline",
    "Cộng số quyết định theo kỳ hợp lệ", "Không phản ánh biến động ròng sĩ số", "Đối chiếu tổng theo năm, kỳ, loại"),
];

export function curriculums(payload: SummaryPayload): CurriculumProgram[] {
  const raw = data(payload.extended_modules?.nhapdiem).curriculums;
  return Array.isArray(raw) ? raw as CurriculumProgram[] : [];
}

export function classAnalytics(payload: SummaryPayload): ClassAnalytic[] {
  const raw = data(payload.extended_modules?.nhapdiem).analytics;
  return Array.isArray(raw) ? raw as ClassAnalytic[] : [];
}

export type AggregatedAnalytics = {
  classCount: number;
  studentCountTranscript: number;
  gpaDistribution: Array<{ label: string; count: number }>;
  creditDistribution: Array<{ label: string; count: number }>;
  courses: Array<CourseAnalytic & { classCount: number }>;
  reconciliations: ClassAnalytic["curriculum_reconciliation"][];
};

const GPA_ORDER = ["3.60–4.00 (Xuất sắc)", "3.20–3.59 (Giỏi)", "2.50–3.19 (Khá)", "2.00–2.49 (Trung bình)", "<2.00 (Yếu/Kém)", "Chưa có GPA"];
const CREDIT_ORDER = ["120+ TC", "90–119 TC", "60–89 TC", "30–59 TC", "0–29 TC", "Chưa có TC TL"];

function sortDistribution(map: Map<string, number>, order: string[]) {
  return [...map.entries()]
    .sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a[0].localeCompare(b[0], "vi");
    })
    .map(([label, count]) => ({ label, count }));
}

export function aggregateAnalytics(items: ClassAnalytic[]): AggregatedAnalytics {
  const gpa = new Map<string, number>();
  const credit = new Map<string, number>();
  const courseMap = new Map<string, CourseAnalytic & { classCount: number }>();
  let students = 0;

  for (const item of items) {
    students += item.student_count_transcript;
    for (const [k, v] of Object.entries(item.gpa_distribution)) {
      gpa.set(k, (gpa.get(k) ?? 0) + v);
    }
    for (const [k, v] of Object.entries(item.credit_distribution)) {
      credit.set(k, (credit.get(k) ?? 0) + v);
    }
    for (const c of item.course_analytics) {
      const prev = courseMap.get(c.code);
      if (!prev) {
        courseMap.set(c.code, { ...c, classCount: 1 });
      } else {
        const graded = prev.graded_students + c.graded_students;
        const failed = prev.failed_students + c.failed_students;
        prev.graded_students = graded;
        prev.failed_students = failed;
        prev.fail_rate = graded ? Math.round((10000 * failed) / graded) / 100 : null;
        prev.retake_records += c.retake_records;
        prev.reexam_records += c.reexam_records;
        prev.unique_affected_students += c.unique_affected_students;
        prev.classCount += 1;
      }
    }
  }

  const courses = [...courseMap.values()].sort(
    (a, b) => (b.retake_records + b.reexam_records) - (a.retake_records + a.reexam_records) ||
      b.failed_students - a.failed_students ||
      a.code.localeCompare(b.code),
  );

  return {
    classCount: items.length,
    studentCountTranscript: students,
    gpaDistribution: sortDistribution(gpa, GPA_ORDER),
    creditDistribution: sortDistribution(credit, CREDIT_ORDER),
    courses,
    reconciliations: items.map(i => i.curriculum_reconciliation),
  };
}

export type MonitoringIndicator = {
  target: string;
  cohort: number;
  issue: string;
  metric: string;
  source: string;
  observedAt: string;
  verificationStatus: "VERIFIED" | "PROVISIONAL";
  label: "Chỉ báo cần kiểm tra";
};

export function buildMonitoringIndicators(input: Row[], observedAt: string, analytics: ClassAnalytic[] = []): MonitoringIndicator[] {
  const indicators: MonitoringIndicator[] = [];
  const cohortById = new Map(input.map(r => [r.id, r.cohort]));
  for (const r of input) {
    if (r.mismatch > 0) {
      indicators.push({
        target: r.name,
        cohort: r.cohort,
        issue: "Sai lệch dữ liệu giữa QLSV và Nhập điểm",
        metric: `Tổng=${r.total}, Vượt ngưỡng=${r.risk ?? 0}`,
        source: "QLSV + Nhập điểm",
        observedAt,
        verificationStatus: "VERIFIED",
        label: "Chỉ báo cần kiểm tra",
      });
    }
    if (r.missing > 0) {
      indicators.push({
        target: r.name,
        cohort: r.cohort,
        issue: "Bản ghi thiếu định danh / mã quyết định",
        metric: `${r.missing} bản ghi`,
        source: "QLSV",
        observedAt,
        verificationStatus: "VERIFIED",
        label: "Chỉ báo cần kiểm tra",
      });
    }
    if (r.debt !== null && r.debt > 0) {
      indicators.push({
        target: r.name,
        cohort: r.cohort,
        issue: "Tín chỉ nợ tạm tính > 0",
        metric: `${r.debt} TC nợ`,
        source: "Nhập điểm",
        observedAt,
        verificationStatus: "PROVISIONAL",
        label: "Chỉ báo cần kiểm tra",
      });
    }
    if (r.total > 0 && r.active / r.total < 0.5) {
      indicators.push({
        target: r.name,
        cohort: r.cohort,
        issue: "Tỷ lệ hồ sơ đang học dưới 50%",
        metric: `${r.active}/${r.total} (${((r.active / r.total) * 100).toFixed(1)}%)`,
        source: "QLSV",
        observedAt,
        verificationStatus: "VERIFIED",
        label: "Chỉ báo cần kiểm tra",
      });
    }
  }
  for (const item of analytics) {
    const cohort = cohortById.get(item.class_id) ?? 0;
    for (const c of item.course_analytics) {
      if ((c.fail_rate ?? 0) >= 20 || c.retake_records >= 2 || c.reexam_records >= 2) {
        indicators.push({
          target: `${item.class_name} · ${c.code} (${c.name})`,
          cohort,
          issue: "Học phần có phát sinh chưa đạt / học lại / thi lại cần theo dõi",
          metric: `${c.failed_students}/${c.graded_students} chưa đạt (${c.fail_rate ?? 0}%) · ${c.retake_records} lượt HL · ${c.reexam_records} lượt TL · ${c.unique_affected_students} SV`,
          source: "Nhập điểm · Bảng điểm & Học lại",
          observedAt,
          verificationStatus: "PROVISIONAL",
          label: "Chỉ báo cần kiểm tra",
        });
      }
    }
    if (item.curriculum_reconciliation.retake_codes_outside_ctdt.length > 0) {
      indicators.push({
        target: item.class_name,
        cohort,
        issue: "Mã học phần học lại chưa khớp danh mục CTĐT",
        metric: item.curriculum_reconciliation.retake_codes_outside_ctdt.join(", "),
        source: "Nhập điểm · CTĐT vs Học lại",
        observedAt,
        verificationStatus: "VERIFIED",
        label: "Chỉ báo cần kiểm tra",
      });
    }
  }
  return indicators;
}

export function buildStatisticalSummary(input: Row[], observedAt: string, analytics: ClassAnalytic[] = []): string[] {
  if (input.length === 0) return [];
  const totals = sum(input);
  const lines: string[] = [
    `Phạm vi ${input.length} lớp (${observedAt}): ${totals.total} hồ sơ, ${totals.active} đang học.`,
  ];
  const byCohortRepeat = new Map<number, number>();
  for (const r of input) {
    if (r.repeat !== null) {
      byCohortRepeat.set(r.cohort, (byCohortRepeat.get(r.cohort) ?? 0) + r.repeat);
    }
  }
  if (byCohortRepeat.size > 0) {
    const [topCohort, topRepeat] = Array.from(byCohortRepeat.entries()).sort((a, b) => b[1] - a[1])[0];
    lines.push(`Khóa có nhiều bản ghi học lại nhất trong phạm vi quan sát: K${topCohort} (${topRepeat} lượt).`);
  }
  if ((totals.debt ?? 0) > 0) {
    lines.push(`Tổng tín chỉ nợ tạm tính: ${totals.debt} (chỉ số tạm tính, không phải kết luận học vụ).`);
  }
  if (totals.mismatch > 0 || totals.missing > 0) {
    lines.push(`Cần đối soát chất lượng dữ liệu: ${totals.mismatch} lớp sai lệch nguồn, ${totals.missing} bản ghi thiếu định danh.`);
  }
  if (analytics.length > 0) {
    const agg = aggregateAnalytics(analytics);
    const topGpa = [...agg.gpaDistribution].sort((a, b) => b.count - a.count)[0];
    if (topGpa) {
      lines.push(`Phân bố GPA cắt ngang (${agg.studentCountTranscript} SV có bảng điểm ở ${agg.classCount} lớp): nhóm phổ biến nhất là ${topGpa.label} (${topGpa.count} SV).`);
    }
    const topCourse = agg.courses.find(c => c.failed_students > 0 || c.retake_records > 0);
    if (topCourse) {
      lines.push(`Học phần nổi bật trong phạm vi đã đồng bộ bảng điểm: ${topCourse.code} (${topCourse.name}) — ${topCourse.failed_students}/${topCourse.graded_students} SV chưa đạt, ${topCourse.retake_records} lượt học lại, ${topCourse.reexam_records} lượt thi lại.`);
    }
    lines.push("Lưu ý: Phân tích GPA/tín chỉ chỉ phản ánh cắt ngang tại thời điểm đồng bộ và chưa tự động xác nhận đủ điều kiện tốt nghiệp (ML_NOT_READY).");
  }
  return lines;
}
