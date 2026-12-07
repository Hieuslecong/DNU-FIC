import ExcelJS from "exceljs";

export interface ExcelExportColumn {
  key: string;
  header: string;
  width?: number;
}

export interface ExcelExportMetadata {
  report_id: string;
  report_title: string;
  report_version: string;
  data_classification: string;
  generated_at: string;
  generated_by: string;
  semester_code: string;
  scope: string;
  source: string;
  disclaimer: string;
}

/**
 * Prevents spreadsheet formula injection (=, +, -, @, \t, \r) in exported cells.
 */
export function sanitizeExcelCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return value;
  const s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export async function buildUnifiedReportWorkbook(params: {
  metadata: ExcelExportMetadata;
  columns: ExcelExportColumn[];
  rows: Array<Record<string, unknown>>;
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "DNU-FIC V1.1 Lean";
  wb.created = new Date();

  const metaSheet = wb.addWorksheet("Metadata");
  metaSheet.columns = [
    { header: "Thuộc tính", key: "field", width: 28 },
    { header: "Giá trị", key: "value", width: 72 },
  ];
  metaSheet.addRows([
    { field: "Report ID", value: sanitizeExcelCell(params.metadata.report_id) },
    { field: "Tiêu đề báo cáo", value: sanitizeExcelCell(params.metadata.report_title) },
    { field: "Phiên bản mẫu", value: sanitizeExcelCell(params.metadata.report_version) },
    { field: "Phân loại dữ liệu", value: sanitizeExcelCell(params.metadata.data_classification) },
    { field: "Thời điểm xuất", value: sanitizeExcelCell(params.metadata.generated_at) },
    { field: "Người xuất", value: sanitizeExcelCell(params.metadata.generated_by) },
    { field: "Học kỳ", value: sanitizeExcelCell(params.metadata.semester_code) },
    { field: "Phạm vi dữ liệu", value: sanitizeExcelCell(params.metadata.scope) },
    { field: "Nguồn dữ liệu", value: sanitizeExcelCell(params.metadata.source) },
    { field: "Ghi chú nghiệp vụ", value: sanitizeExcelCell(params.metadata.disclaimer) },
    { field: "Số dòng xuất", value: params.rows.length },
  ]);
  metaSheet.getRow(1).font = { bold: true };

  const dataSheet = wb.addWorksheet("Report_Data");
  dataSheet.columns = params.columns.map((c) => ({
    header: sanitizeExcelCell(c.header) as string,
    key: c.key,
    width: c.width ?? 22,
  }));
  dataSheet.getRow(1).font = { bold: true };

  for (const row of params.rows) {
    const safeRow: Record<string, unknown> = {};
    for (const col of params.columns) {
      safeRow[col.key] = sanitizeExcelCell(row[col.key]);
    }
    dataSheet.addRow(safeRow);
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
