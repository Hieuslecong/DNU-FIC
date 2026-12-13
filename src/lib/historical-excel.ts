import {
  reference,
  comparison,
  keys,
  members,
  scoped,
  label,
  unit,
  rate,
  stamp,
  value,
  metric,
  modes,
  type Key,
  type Mode,
  type Point,
} from "./academic-periods";

/** Metadata is optional to keep the existing interactive and UUID export callers compatible. */
export type HistoricalReportMeta = {
  id: string;
  generated: string;
  reportType?: string;
  periodStart?: string;
  periodEnd?: string;
  scope?: string;
  scopeVersion?: string;
  scopeLabel?: string;
  cohort?: number | null;
  status?: string;
  metricVersion?: string;
  templateVersion?: string;
  revision?: number;
  supersedesReportId?: string | null;
  dataQualityNotes?: string[];
  calendarVersion?: string | null;
};

type Cell = number | string | null;
type Group = [title: string, columns: number];
const artifactType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const reportTypes: Record<string, string> = {
  WEEKLY: "Tuần",
  MONTHLY: "Tháng",
  SEMESTER: "Học kỳ",
  ACADEMIC_YEAR: "Năm học",
  CUSTOM: "Khoảng tùy chọn",
};
const statuses: Record<string, string> = {
  DRAFT: "Bản nháp",
  FINALIZED: "Đã chốt",
  INCOMPLETE: "Chưa đầy đủ",
  SUPERSEDED: "Đã có phiên bản thay thế",
};

function rateValue(value: number | null) {
  return value == null ? null : value / 100;
}

export async function historyBook(
  points: Point[],
  k: Key,
  meta: HistoricalReportMeta,
  mode: Mode,
) {
  if (points.length === 0) throw new Error("Không có kỳ quan sát để xuất");
  if (!Number.isFinite(Date.parse(meta.generated)))
    throw new Error("Thời điểm tạo báo cáo không hợp lệ");

  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  book.creator = "DNU-FIC";
  book.created = new Date(meta.generated);
  book.modified = new Date(meta.generated);
  book.subject = "Báo cáo phân tích biến động đào tạo";
  book.title = `DNU-FIC · ${meta.id}`;
  book.description = "Báo cáo tổng hợp; không chứa dữ liệu định danh sinh viên.";

  const classes = members(points);
  // Never infer that a filtered export represents the whole faculty. The API
  // supplies this label from its validated report scope; legacy callers stay
  // explicitly generic unless scope is established.
  const reportScopeLabel = meta.scopeLabel ??
    (meta.cohort != null ? `Khóa K${meta.cohort}` : "Phạm vi báo cáo");
  const cohortRestricted = meta.cohort != null;
  const start = reference(points, mode) ?? { ...points.at(-1)!, rows: [], obs: null };
  const end = points.at(-1)!;
  const firstId = start.obs?.id ?? "N/A";
  const lastId = end.obs?.id ?? "N/A";
  const reportType = meta.reportType
    ? reportTypes[meta.reportType] ?? meta.reportType
    : modes[mode];
  const reportStatus = meta.status ? statuses[meta.status] ?? meta.status : "Chưa chốt";
  const templateVersion = meta.templateVersion ?? "2.1.1";
  const metricVersion = meta.metricVersion ?? start.obs?.version ?? end.obs?.version ?? "N/A";
  const notes = meta.dataQualityNotes ?? [];

  function makeSheet(
    name: string,
    headers: string[],
    groups: Group[],
    percentageColumns: number[] = [],
  ) {
    if (groups.reduce((count, [, width]) => count + width, 0) !== headers.length)
      throw new Error(`Nhóm cột không khớp tiêu đề: ${name}`);
    const sheet = book.addWorksheet(name, {
      views: [{ state: "frozen", xSplit: 1, ySplit: 6 }],
      pageSetup: {
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "1:6",
      },
    });
    sheet.properties.defaultRowHeight = 24;
    headers.forEach((header, index) => {
      sheet.getColumn(index + 1).width =
        index === 0 ? 30 : /Hash|ID bản chụp/i.test(header) ? 70 : 21;
    });

    function band(row: number, column: number, width: number, text: string, dark = false) {
      if (width > 1) sheet.mergeCells(row, column, row, column + width - 1);
      const cell = sheet.getCell(row, column);
      cell.value = text;
      cell.font = {
        name: "Calibri",
        size: row === 1 ? 16 : 10,
        bold: dark,
        color: { argb: dark ? "FFFFFFFF" : "FF183055" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: dark ? "FF233D8B" : "FFE6EDFA" },
      };
      cell.alignment = { vertical: "middle", indent: 1, wrapText: true };
      sheet.getRow(row).height = row === 1 ? 32 : 28;
    }
    band(1, 1, headers.length, `DNU-FIC  ·  ${name}`, true);
    band(
      2,
      1,
      headers.length,
      `Báo cáo ${reportType} · ${meta.id} · ${reportStatus} · tạo ${stamp(meta.generated)} (Asia/Ho_Chi_Minh) · phiên bản ${meta.revision ?? 1}`,
    );
    band(
      3,
      1,
      headers.length,
      `Kỳ ${(meta.periodStart ?? start.start) || "N/A"} – ${(meta.periodEnd ?? end.end) || "N/A"} · ${reportScopeLabel} · scope ID ${meta.scope ?? "N/A"} · scope version ${meta.scopeVersion ?? "N/A"} · metric ${metricVersion} · template ${templateVersion} · lịch ${meta.calendarVersion ?? "N/A"}`,
    );
    band(
      4,
      1,
      headers.length,
      `Snapshot A: ${firstId} (${stamp(start.obs?.at)}) · Snapshot B: ${lastId} (${stamp(end.obs?.at)}) · ${classes.length} lớp thuộc ${reportScopeLabel}. Delta là biến động ròng, không phải số sự kiện; không cộng tồn lượng qua kỳ. Số nợ/ngưỡng là tạm tính.`,
    );

    let column = 1;
    for (const [title, width] of groups) {
      band(5, column, width, title, true);
      column += width;
    }
    headers.forEach((header, index) => band(6, index + 1, 1, header));

    function add(values: Cell[], total = false) {
      const row = sheet.addRow(values);
      row.height = 28;
      row.eachCell((cell, columnIndex) => {
        cell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
        cell.font = {
          name: "Calibri",
          size: 10,
          bold: total,
          color: { argb: "FF182D51" },
        };
        if (total || row.number % 2 === 0) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: total ? "FFDAE6FA" : "FFF4F7FC" },
          };
        }
        if (typeof cell.value === "number") {
          cell.numFmt = percentageColumns.includes(columnIndex)
            ? "0.00%;[Red]-0.00%;–"
            : Number.isInteger(cell.value)
              ? "#,##0;[Red]-#,##0;–"
              : "#,##0.00;[Red]-#,##0.00;–";
        }
      });
      if (!total)
        sheet.autoFilter = {
          from: { row: 6, column: 1 },
          to: { row: row.number, column: headers.length },
        };
      return row;
    }
    return { add, sheet };
  }

  function compare(pointsToCompare: Point[], key: Key) {
    const last = pointsToCompare.at(-1)!;
    const first = reference(pointsToCompare, mode) ?? { ...last, rows: [], obs: null };
    return comparison(first, last, key);
  }
  function compareCells(pointsToCompare: Point[], key: Key): Cell[] {
    const result = compare(pointsToCompare, key);
    const convert = rate(key) ? rateValue : (value: number | null) => value;
    return [
      convert(result.previous),
      convert(result.current),
      convert(result.delta),
      result.relative == null ? null : result.relative / 100,
      result.coverage,
      result.reason || "Đủ dữ liệu",
    ];
  }

  // 1. Executive summary: all registered metrics, explicit N/A and weighted rates.
  const overview = makeSheet(
    "Tổng quan điều hành",
    ["Chỉ số", "Đơn vị", "A · Trước", "B · Hiện tại", "Delta B−A", "Delta tương đối", "Độ phủ", "Diễn giải / giới hạn"],
    [["Chỉ số", 2], ["Giá trị tồn lượng tại snapshot", 2], ["Biến động ròng", 2], ["Chất lượng", 2]],
    [6],
  );
  for (const key of keys) {
    const result = compare(points, key);
    const factor = rate(key) ? 100 : 1;
    overview.add([
      label(key),
      rate(key) ? "điểm %" : unit(key),
      result.previous == null ? null : result.previous / factor,
      result.current == null ? null : result.current / factor,
      result.delta == null ? null : result.delta / factor,
      result.relative == null ? null : result.relative / 100,
      result.coverage,
      result.reason || metric(key).limitation,
    ]);
  }

  // 2. Student structure: rates are recalculated from summed numerators and denominator.
  const structure = makeSheet(
    "Cơ cấu sinh viên",
    ["Phạm vi", "Trạng thái", "A · Hồ sơ", "B · Hồ sơ", "Delta hồ sơ", "Delta tương đối", "A · Tỷ trọng", "B · Tỷ trọng", "Chênh lệch điểm %"],
    [["Phạm vi và trạng thái", 2], ["Tồn lượng", 3], ["Tỷ trọng có trọng số", 4]],
    [6, 7, 8, 9],
  );
  const categories: { name: string; key: Key }[] = [
    { name: "Đang học", key: "active" },
    { name: "Bảo lưu", key: "leave" },
    { name: "Thôi học", key: "withdrawn" },
    { name: "Bỏ học", key: "drop" },
    { name: "Tốt nghiệp", key: "graduated" },
    { name: "Khác", key: "other" },
  ];
  const structureScopes: { name: string; filter: (row: Point["rows"][number]) => boolean }[] = [
    { name: reportScopeLabel, filter: () => true },
    ...(cohortRestricted ? [] : [...new Set(classes.map((row) => row.cohort))]
      .sort((left, right) => left - right)
      .map((cohort) => ({ name: `K${cohort}`, filter: (row: Point["rows"][number]) => row.cohort === cohort }))),
  ];
  for (const scope of structureScopes) {
    const subset = scoped(points, scope.filter);
    for (const category of categories) {
      const result = compare(subset, category.key);
      const denominatorA = value(reference(subset, mode)?.rows ?? [], "total");
      const denominatorB = value(subset.at(-1)!.rows, "total");
      const valid = !result.reason;
      const shareA = valid && denominatorA ? (result.previous! / denominatorA) : null;
      const shareB = valid && denominatorB ? (result.current! / denominatorB) : null;
      const countRelative = result.relative == null ? null : result.relative / 100;
      structure.add([
        scope.name,
        category.name,
        result.previous,
        result.current,
        result.delta,
        countRelative,
        shareA,
        shareB,
        shareA == null || shareB == null ? null : shareB - shareA,
      ], scope.name === reportScopeLabel);
    }
  }

  // 3. Cohort comparisons use the selected KPI and preserve missing cohort/class coverage.
  const cohortSheet = makeSheet(
    "Phân tích theo khóa",
    ["Phạm vi", "Chỉ số", "Đơn vị", "A · Trước", "B · Hiện tại", "Delta B−A", "Delta tương đối", "Độ phủ", "Trạng thái dữ liệu"],
    [["Khóa và chỉ số", 3], ["So sánh snapshot", 3], ["Chất lượng", 3]],
    [7],
  );
  for (const cohort of [...new Set(classes.map((row) => row.cohort))].sort((a, b) => a - b)) {
    const subset = scoped(points, (row) => row.cohort === cohort);
    cohortSheet.add([`K${cohort}`, label(k), unit(k), ...compareCells(subset, k)]);
  }
  cohortSheet.add([`${reportScopeLabel} · Tổng`, label(k), unit(k), ...compareCells(points, k)], true);

  // 4. Class analysis, with stable identity, compact rows and explicit provenance status.
  const classSheet = makeSheet(
    "Phân tích theo lớp",
    ["Lớp", "ID lớp", "Khóa", "Chỉ số", "Đơn vị", "A · Trước", "B · Hiện tại", "Delta B−A", "Delta tương đối", "Độ phủ", "Trạng thái dữ liệu"],
    [["Định danh", 3], ["Chỉ số", 2], ["So sánh snapshot", 3], ["Chất lượng", 3]],
    [9],
  );
  const classCohorts = [...new Set(classes.map((row) => row.cohort))].sort((a, b) => a - b);
  for (const cohort of classCohorts) {
    const cohortRows = classes.filter((row) => row.cohort === cohort);
    for (const row of cohortRows) {
      const subset = scoped(points, (item) => item.id === row.id);
      classSheet.add([row.name, row.id, row.cohort, label(k), unit(k), ...compareCells(subset, k)]);
    }
    classSheet.add(
      [`K${cohort} · Tổng phụ`, null, cohort, label(k), unit(k), ...compareCells(scoped(points, (row) => row.cohort === cohort), k)],
      true,
    );
  }
  classSheet.add([`${reportScopeLabel} · Tổng`, null, null, label(k), unit(k), ...compareCells(points, k)], true);

  // 5. Academic workload measures are sums of source records, not unique students.
  const academic = makeSheet(
    "Học vụ",
    ["Phạm vi", "Chỉ số", "Đơn vị", "A · Trước", "B · Hiện tại", "Delta B−A", "Delta tương đối", "Độ phủ", "Ghi chú / giới hạn"],
    [["Phạm vi và chỉ số", 3], ["So sánh snapshot", 3], ["Phương pháp", 3]],
    [7],
  );
  const academicKeys = ["repeat", "resit", "debt", "risk"] as const;
  for (const row of classes) {
    const subset = scoped(points, (item) => item.id === row.id);
    for (const key of academicKeys) {
      const caveat = key === "repeat" || key === "resit"
        ? "Số lượt/bản ghi, không phải sinh viên duy nhất."
        : key === "debt" || key === "risk"
          ? "Chỉ số tạm tính; cần đối chiếu nghiệp vụ."
          : metric(key).limitation;
      academic.add([row.name, label(key), unit(key), ...compareCells(subset, key).slice(0, 4), compare(subset, key).coverage, caveat]);
    }
  }
  for (const key of academicKeys) {
    const caveat = key === "repeat" || key === "resit"
      ? "Số lượt/bản ghi, không phải sinh viên duy nhất."
      : "Chỉ số tạm tính; không phải kết luận học vụ.";
    academic.add([`${reportScopeLabel} · Tổng`, label(key), unit(key), ...compareCells(points, key).slice(0, 4), compare(points, key).coverage, caveat], true);
  }

  // 6. Historical series keeps holes as N/A rows; it never connects/invents missing periods.
  const series = makeSheet(
    "Chuỗi thời gian",
    ["Kỳ", "Từ ngày", "Đến ngày", "Quan sát lúc (VN)", "Giá trị tại snapshot", "Công thức KPI", "Schema", "Snapshot ID", "Content hash", "Nhập lúc (VN)", "Nguồn cập nhật", "Trạng thái"],
    [["Thời gian", 4], ["Giá trị và phiên bản", 3], ["Dấu vết nguồn", 5]],
  );
  for (const point of points) {
    series.add([
      point.label,
      point.start,
      point.end,
      stamp(point.obs?.at),
      value(point.rows, k),
      point.obs?.version ?? null,
      point.obs?.schema ?? null,
      point.obs?.id ?? null,
      point.obs?.contentHash ?? null,
      stamp(point.obs?.imported),
      stamp(point.obs?.sourceUpdatedAt),
      point.obs?.status ?? (point.obs ? "ok" : "MISSING"),
    ]);
  }

  // 7. Quality and methodology are combined so the workbook has the required seven sheets.
  const quality = makeSheet(
    "Chất lượng & phương pháp",
    ["Nhóm", "Phạm vi", "Chỉ số / nguồn", "Giá trị / trạng thái", "Công thức / phiên bản", "Giới hạn / ghi chú"],
    [["Nhóm", 1], ["Phạm vi", 1], ["Chỉ số và bằng chứng", 2], ["Phương pháp", 2]],
  );
  quality.add(["Báo cáo", "Khoảng", "Kỳ dữ liệu", `${meta.periodStart ?? start.start} – ${meta.periodEnd ?? end.end}`, `Loại ${meta.reportType ?? mode}; trạng thái ${meta.status ?? "Chưa chốt"}`, `Phiên bản ${meta.revision ?? 1}${meta.supersedesReportId ? `; thay thế ${meta.supersedesReportId}` : ""}`]);
  quality.add(["Phạm vi", reportScopeLabel, "Số lớp trong snapshot hiện tại", end.rows.length, `ID ${meta.scope ?? "N/A"} · version ${meta.scopeVersion ?? "N/A"}`, "Không suy ra số cá nhân duy nhất từ số tổng hợp"]);
  quality.add(["Lịch", meta.calendarVersion ? "Đã gắn phiên bản" : "Chưa xác minh", "Calendar version", meta.calendarVersion ?? "N/A", "Version được dùng khi chốt", "Không tự tạo lịch học kỳ chính thức"]);
  quality.add(["Nguồn", "A", "Snapshot ID", firstId, start.obs?.version ?? "N/A", start.obs?.contentHash ?? "N/A"]);
  quality.add(["Nguồn", "B", "Snapshot ID", lastId, end.obs?.version ?? "N/A", end.obs?.contentHash ?? "N/A"]);
  for (const point of points) {
    if (!point.obs) quality.add(["Thiếu dữ liệu", point.label, "Snapshot", "MISSING / N/A", "Không tính delta", `Khoảng ${point.start} – ${point.end}; không nội suy`]);
    if (point.invalid != null && point.invalid > 0) quality.add(["Chất lượng", point.label, "Quyết định thiếu kỳ hợp lệ", point.invalid, "Giá trị nguồn", "Cần rà soát dữ liệu nguồn"]);
    for (const row of point.rows) {
      if (row.missing || row.mismatch || row.debt == null) {
        quality.add(["Chất lượng", `${row.name} · ${row.id}`, "Thiếu mã / lệch nguồn / học vụ", `${row.missing} / ${row.mismatch} / ${row.debt == null ? "N/A" : "Có"}`, "Theo snapshot", "Số tổng hợp; không chứa mã cá nhân"]);
      }
    }
  }
  for (const note of notes) quality.add(["Chất lượng", "Báo cáo", "Ghi chú kiểm định", note, "Nguồn metadata báo cáo", "Không tự thay đổi trạng thái chốt"]);
  for (const key of keys) {
    const definition = metric(key);
    quality.add(["Phương pháp", "KPI", label(key), unit(key), rate(key) ? "100 × tổng trạng thái / tổng hồ sơ" : definition.formula, definition.limitation]);
  }
  quality.add(["Phương pháp", "Delta", "Delta tuyệt đối", "B−A", "Tỷ lệ: chênh lệch điểm phần trăm", "Không diễn giải delta tồn lượng thành số sự kiện phát sinh"]);
  quality.add(["Phương pháp", "Delta", "Delta tương đối", "%", "100 × (B−A)/A", "N/A khi A bằng 0, NULL, thiếu hoặc không tương thích"]);
  quality.add(["Phương pháp", "Tỷ trọng", "Tỷ lệ toàn phạm vi", "%", "Tổng tử số / tổng mẫu số × 100", "Tính trên tổng có trọng số, không lấy trung bình tỷ lệ lớp"]);
  quality.add(["Phương pháp", "Học vụ", "Học lại / thi lại", "Lượt", "Số bản ghi nguồn", "Không phải số sinh viên duy nhất"]);
  quality.add(["Phương pháp", "Phiên bản", "Metric / template", `${metricVersion} / ${templateVersion}`, "Đóng băng theo báo cáo", "Xem artifact gốc để tái lập báo cáo đã chốt"]);

  return book;
}

export async function historicalExcel(
  points: Point[],
  key: Key,
  meta: HistoricalReportMeta,
  mode: Mode,
) {
  const book = await historyBook(points, key, meta, mode);
  const url = URL.createObjectURL(
    new Blob([await book.xlsx.writeBuffer()], { type: artifactType }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `DNU-FIC-${meta.reportType ?? mode}-${meta.id}.xlsx`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
