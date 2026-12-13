import type { SummaryPayload } from "./essoft-summary";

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
