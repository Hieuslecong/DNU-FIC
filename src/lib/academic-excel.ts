import type { CellValue, Workbook } from "exceljs";
import {
  aggregateAnalytics,
  buildMonitoringIndicators,
  buildStatisticalSummary,
  classAnalytics,
  curriculums,
  invalidPeriods,
  metrics,
  sum,
  type Row,
} from "./academic";
import type { StudentAcademicDetail } from "./essoft";
import type { SummaryPayload } from "./essoft-summary";

export type AcademicExcelExtras = {
  includeMonitoring?: boolean;
  students?: StudentAcademicDetail[];
};

const int = "#,##0";
const ratio = "0.00%";
type Column = [label: string, width: number, format?: string, bar?: boolean];
type Group = [label: string, size: number];
const styles = { navy: "FF142F48", teal: "FF006663", pale: "FFDBF2EE", white: "FFFFFFFF" };

export async function academicWorkbook(
  payload: SummaryPayload,
  filtered: Row[],
  filters: string,
  hash?: string,
  extras?: AcademicExcelExtras,
): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  book.creator = "DNU-FIC";
  const stamp = new Date(payload.meta.generated_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  const exported = new Date().toLocaleString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"});
  const summary = sum(filtered);

  function table(title: string, columns: Column[], groups: Group[], note: string) {
    const sheet = book.addWorksheet(title, {
      views: [{ state: "frozen", xSplit: 1, ySplit: 6, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToHeight: 0, fitToWidth: 1, printTitlesRow: "1:6" },
    });
    const width = columns.length;
    columns.forEach(([, size, format], index) => {
      const column = sheet.getColumn(index + 1);
      column.width = size;
      if (format) column.numFmt = format;
    });

    function band(y: number, start: number, end: number, text: string, bg: string, fg: string) {
      if (start < end) sheet.mergeCells(y, start, y, end);
      const cell = sheet.getCell(y, start);
      cell.value = text;
      cell.font = { name: "Calibri", size: y === 1 ? 16 : 11, color: { argb: fg }, bold: y === 1 || y >= 5 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
      sheet.getRow(y).height = y === 1 || y === 4 ? 36 : 27;
    }
    band(1, 1, width, "DNU-FIC   /   HỌC VỤ     •     " + title, styles.navy, styles.white);
    band(2, 1, width, "Nguồn ESSoft · QLSV và Nhập điểm   |   " + stamp + " (GMT+7)   |   " + payload.meta.scope + (hash ? " · " + hash.slice(0, 16) : ""), styles.pale, styles.navy);
    band(3, 1, width, "Bộ lọc • " + (filters || "Tất cả") + "  ·  " + filtered.length + " lớp · Xuất lúc " + exported + " (GMT+7)", styles.white, styles.navy);
    band(4, 1, width, note, "FFFFF4DE", "FF694108");
    let first = 1;
    groups.forEach(([label, size], i) => {
      band(5, first, first + size - 1, label, i % 2 ? styles.teal : styles.navy, styles.white);
      first += size;
    });
    columns.forEach(([label], i) => band(6, i + 1, i + 1, label, styles.teal, styles.white));
    sheet.getRow(6).height = 44;
    let last = 6;
    function add(values: CellValue[], total = false, height = 26) {
      const row = sheet.addRow(values);
      row.height = height;
      if (!total) last = row.number;
      row.eachCell({ includeEmpty: true }, (cell, i) => {
        cell.font = { name: "Calibri", size: 11, bold: total, color: { argb: styles.navy } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: total ? styles.pale : row.number % 2 ? styles.white : "FFF0F5FA" } };
        cell.alignment = { vertical: "middle", wrapText: true, horizontal: typeof cell.value === "number" ? "right" : "left", indent: 1 };
        cell.numFmt = columns[i - 1][2] || "General";
      });
    }
    function finish() {
      sheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: last, column: width } };
      columns.forEach(([, , , bar], index) => {
        if (!bar || last < 7) return;
        const letter = sheet.getColumn(index + 1).letter;
        const rule = { type: "dataBar" as const, priority: index + 1, gradient: true,
          color: { argb: "FF87D4C9" }, cfvo: [{ type: "num" as const, value: 0 }, { type: "max" as const }] };
        sheet.addConditionalFormatting({ ref: letter + "7:" + letter + last, rules: [rule] });
      });
    }
    return { add, finish };
  }

  const overview = table("Tổng quan", [
    ["Chỉ số", 34], ["Giá trị", 16], ["Đơn vị", 16], ["Tỷ trọng", 18, ratio, true], ["Lưu ý", 64],
  ], [["Phạm vi lựa chọn", 1], ["Kết quả", 3], ["Diễn giải", 1]],
  "Tỷ trọng trạng thái tính trên tổng hồ sơ đã lọc. Ô trống là chưa có dữ liệu hoặc không áp dụng. Chỉ cộng lớp có số liệu.");
  for (const metric of metrics) {
    const value = summary[metric.key];
    const share = metric.unit === "hồ sơ" && metric.key !== "missing" && summary.total && value !== null ? value / summary.total : null;
    overview.add([metric.label, value, metric.unit, share, metric.limitation], false, 35);
  }
  overview.finish();

  const statusCols: Column[] = [
    ["Sĩ số", 14, int, true], ["Đang học", 15, int], ["Tỷ lệ đang học", 16, ratio, true],
    ["Bảo lưu", 14, int], ["Thôi học", 14, int], ["Bỏ học", 14, int], ["Tốt nghiệp", 16, int], ["Khác", 12, int],
  ];
  const statusValues = (r: Row) => [r.total, r.active, r.total ? r.active / r.total : null, r.leave, r.withdrawn, r.drop, r.graduated, r.other];
  const note = "Tỷ lệ đang học = đang học / sĩ số. Tổng tỷ lệ tính lại theo số hồ sơ. Sĩ số gồm cả hồ sơ đã tốt nghiệp.";
  const cohorts = table("Theo khóa", [["Khóa học", 23], ["Số lớp", 13, int], ...statusCols], [["Khóa", 2], ["Hồ sơ và trạng thái", 8]], note);
  for (const cohort of [...new Set(filtered.map(item => item.cohort))].sort((a, b) => a - b)) {
    const scoped = filtered.filter(item => item.cohort === cohort);
    cohorts.add(["Khóa " + cohort, scoped.length, ...statusValues(sum(scoped))]);
  }
  cohorts.add(["Tổng", filtered.length, ...statusValues(summary)], true);
  cohorts.finish();

  const ids: Column[] = [["Lớp", 30], ["Khóa", 12, int], ["ID lớp", 12, int]];
  const identity = (r: Row) => [r.name, r.cohort || null, r.id || null];
  const classes = table("Theo lớp", [...ids, ...statusCols, ["Quyết định có kỳ", 18, int]], [["Danh mục", 3], ["Hồ sơ và trạng thái", 8], ["Lịch sử", 1]], note);
  const academic = table("Học vụ", [...ids, ["Học lại (lượt)", 18, int, true], ["Thi lại (lượt)", 18, int, true],
    ["TC nợ tạm tính", 19, "#,##0.00", true], ["Vượt ngưỡng tạm tính", 19, int], ["Đối soát", 38]],
    [["Danh mục", 3], ["Lượt phát sinh", 2], ["Cảnh báo tạm tính", 2], ["Độ phủ", 1]],
    "TC = tín chỉ. Dữ liệu tạm tính, chưa xác nhận bằng bảng điểm cuối cùng. Ô trống là chưa có số liệu. Không công bố tỷ lệ nguy cơ chính thức.");
  const invalid = invalidPeriods(payload);
  const quality = table("Chất lượng dữ liệu", [...ids, ["Thiếu mã SV", 17, int], ["Lệch nguồn", 16, int], ["Điểm cần đối chiếu", 65]],
    [["Danh mục", 3], ["Độ phủ", 2], ["Kiểm tra", 1]],
    "Toàn bộ nguồn có " + (invalid ?? "chưa rõ số") + " quyết định thiếu kỳ hợp lệ, chưa thể gán theo lớp. Lệch nguồn = 1 khi số liệu vượt sĩ số hoặc lớp trống có phát sinh.");
  for (const r of [...filtered, summary]) {
    const total = r === summary;
    const reasons = [
      r.missing && "Thiếu mã để tra lịch sử",
      r.mismatch && "Phát sinh học vụ vượt phạm vi hồ sơ",
      !r.total && "Sĩ số bằng 0",
      [r.repeat, r.resit, r.risk, r.debt].includes(null) && "Thiếu dữ liệu Nhập điểm",
    ].filter(Boolean).join(" · ");
    classes.add([...identity(r), ...statusValues(r), r.decisions], total);
    academic.add([...identity(r), r.repeat, r.resit, r.debt, r.risk, total ? "Tổng số liệu đã có" : reasons], total, reasons ? 60 : 26);
    quality.add([...identity(r), r.missing, r.mismatch, total ? "Tổng hồ sơ thiếu mã và số lớp lệch nguồn" : reasons], total, reasons ? 46 : 26);
  }
  classes.finish();
  academic.finish();
  quality.finish();

  const registry = table("Định nghĩa chỉ số", [
    ["Mã", 18], ["Chỉ số", 28], ["Cấp", 12], ["Đơn vị", 16], ["Công thức", 46], ["Tử số", 46], ["Mẫu số", 16],
    ["Nguồn", 36], ["Bộ lọc", 25], ["Đối chiếu", 40], ["Giới hạn", 46],
  ], [["Chỉ số", 4], ["Cách tính", 3], ["Nguồn và kiểm chứng", 4]],
  "Các chỉ số cộng theo lớp sau lọc. Tỷ lệ trạng thái dùng số hồ sơ tương ứng chia sĩ số. Mẫu số bằng 0 thì để trống.");
  for (const m of metrics) {
    registry.add([m.id, m.label, m.grain, m.unit, m.formula, m.numerator, m.denominator, m.source, m.filters, m.verification, m.limitation], false, 65);
  }
  registry.finish();

  const selectedIds = new Set(filtered.map(r => r.id));
  const scopedAnalytics = classAnalytics(payload).filter(a => selectedIds.has(a.class_id));
  const scopedCurriculums = curriculums(payload).filter(c => selectedIds.has(c.class_id));

  if (extras?.includeMonitoring || scopedAnalytics.length > 0) {
    const indicators = buildMonitoringIndicators(filtered, stamp, scopedAnalytics);
    const summaryLines = buildStatisticalSummary(filtered, stamp, scopedAnalytics);
    const monitoringSheet = table("Chỉ báo kiểm tra", [
      ["Loại", 22], ["Đối tượng", 32], ["Khóa", 10, int], ["Vấn đề / Nhận định", 46],
      ["Chỉ số", 36], ["Nguồn", 24], ["Xác minh", 16],
    ], [["Phân loại", 3], ["Nội dung kiểm tra", 4]],
    "Đây là chỉ báo cần kiểm tra và tóm tắt thống kê xác định, không phải cảnh báo học vụ chính thức hoặc mô hình dự báo (ML_NOT_READY).");
    for (const line of summaryLines) {
      monitoringSheet.add(["Tóm tắt thống kê", "Phạm vi đang lọc", null, line, "", "Tổng hợp V2.4", "VERIFIED"], false, 34);
    }
    for (const ind of indicators) {
      monitoringSheet.add([ind.label, ind.target, ind.cohort || null, ind.issue, ind.metric, ind.source, ind.verificationStatus], false, 34);
    }
    monitoringSheet.finish();
  }

  if (scopedAnalytics.length > 0) {
    const agg = aggregateAnalytics(scopedAnalytics);
    const courseSheet = table("Phân tích học phần", [
      ["Mã HP", 14], ["Tên học phần", 36], ["Tín chỉ", 10, int], ["Kỳ", 8],
      ["Đã có điểm", 14, int], ["Chưa đạt", 12, int], ["Tỷ lệ chưa đạt", 16, ratio],
      ["Lượt học lại", 14, int], ["Lượt thi lại", 14, int], ["SV duy nhất", 14, int],
    ], [["Học phần", 4], ["Kết quả bảng điểm", 3], ["Học lại & thi lại", 3]],
    "Phân biệt lượt học lại, lượt thi lại và số sinh viên duy nhất bị ảnh hưởng trong phạm vi lớp đã đồng bộ bảng điểm.");
    for (const c of agg.courses) {
      courseSheet.add([
        c.code, c.name, c.credits, c.semester || "—",
        c.graded_students, c.failed_students, c.fail_rate != null ? c.fail_rate / 100 : null,
        c.retake_records, c.reexam_records, c.unique_affected_students,
      ], false, 28);
    }
    courseSheet.finish();
  }

  if (scopedCurriculums.length > 0) {
    const ctdtSheet = table("CTĐT", [
      ["Lớp", 22], ["Mã ngành", 14], ["HK", 8, int], ["Mã MH", 16], ["Tên học phần", 40],
      ["Tín chỉ", 10, int], ["Điều kiện (#)", 14], ["T/Hiện", 12], ["Tiên quyết", 24],
    ], [["Chương trình", 2], ["Chi tiết học phần CTĐT", 7]],
    "Các học phần có dấu # là học phần điều kiện/không tính vào tổng 148 tín chỉ tích lũy chuẩn. Tổng tín chỉ CTĐT chưa đủ căn cứ xác nhận tốt nghiệp nếu chưa kiểm chứng quy chế.");
    for (const prog of scopedCurriculums) {
      for (const course of prog.courses) {
        ctdtSheet.add([
          prog.class_name, prog.major_code, course.semester, course.code, course.name,
          course.credits, course.conditional ? "Có (#)" : "Không", course.term_code || "", course.prerequisite || "",
        ], false, 26);
      }
    }
    ctdtSheet.finish();
  }

  if (extras?.students && extras.students.length > 0) {
    const studentSheet = table("Sinh viên", [
      ["Mã SV", 16], ["Họ và tên", 28], ["Lớp", 20], ["Trạng thái", 18],
      ["TBCHT H4", 12, "0.00"], ["TBCTL H4", 12, "0.00"], ["TC TL", 12, int],
      ["TC HT", 12, int], ["HP nợ", 10, int], ["Lượt HL", 10, int], ["Lượt TL", 10, int],
    ], [["Định danh được cấp quyền", 4], ["Kết quả học tập", 7]],
    "Xuất trong phạm vi quyền xử lý dữ liệu cá nhân đã phê duyệt. Chi tiết quyết định học vụ toàn hệ thống tạm đóng khi chưa xác minh bộ lọc Khoa CNTT.");
    for (const st of extras.students) {
      studentSheet.add([
        st.code, st.name, st.className ?? "—", st.status ?? "Chưa khả dụng",
        st.gpaSemester4 ?? null, st.gpaCumulative4 ?? null, st.creditsAccumulated ?? null,
        st.creditsCompleted ?? null, st.failedCoursesCount ?? null, st.retakeCount ?? null, st.reexamCount ?? null,
      ], false, 26);
    }
    studentSheet.finish();
  }

  return book;
}

export async function exportExcel(
  payload: SummaryPayload,
  filtered: Row[],
  filters: string,
  hash?: string,
  extras?: AcademicExcelExtras,
): Promise<void> {
  const book = await academicWorkbook(payload, filtered, filters, hash, extras);
  const bytes = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "DNU-FIC-hoc-vu-" + payload.meta.generated_at.slice(0, 10) + ".xlsx";
  document.body.appendChild(link);
  try { link.click(); } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
