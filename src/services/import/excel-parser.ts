import crypto from "crypto";
import ExcelJS from "exceljs";

export const PARSER_VERSION = "v1.1-exceljs-1";
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_DATA_ROWS = 50_000;

export class ImportValidationError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: string, message: string, statusCode = 422, details?: unknown) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export type CanonicalField =
  | "sourceSequence"
  | "cohort"
  | "classRaw"
  | "actualEnrollment"
  | "plannedEnrollment"
  | "curriculumTermNo"
  | "programRaw"
  | "courseCode"
  | "courseName"
  | "groupRaw"
  | "sectionNameRaw"
  | "credits"
  | "courseTheoryPeriods"
  | "coursePracticePeriods"
  | "plannedPeriods"
  | "departmentNameRaw"
  | "roomTypeRaw"
  | "buildingRaw"
  | "roomCodeRaw"
  | "teachingAudienceRaw"
  | "periodCount"
  | "sessionWeekdayRaw"
  | "sessionOfDay"
  | "dayOfWeek"
  | "lecturerCodeRaw"
  | "lecturerNameRaw"
  | "degreeRaw"
  | "specializationRaw"
  | "sourceEmploymentRaw"
  | "examTypeRaw"
  | "examTimeRaw"
  | "learningModeRaw"
  | "theoryPhaseRaw"
  | "theoryWeekCount"
  | "theoryWeekFrom"
  | "theoryWeekTo"
  | "theoryStartDate"
  | "theoryEndDate"
  | "practicePhaseRaw"
  | "practiceWeekCount"
  | "practiceWeekFrom"
  | "practiceWeekTo"
  | "practiceStartDate"
  | "practiceEndDate"
  | "__PII_SKIP__";

export interface RowIssue {
  code: string;
  severity: "ERROR" | "WARNING" | "INFO";
  message: string;
  field?: string;
}

export interface ParsedScheduleBlock {
  phaseRaw: string | null;
  weekCount: number | null;
  weekFrom: number | null;
  weekTo: number | null;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null;   // YYYY-MM-DD
  startDateRaw: string | null;
  endDateRaw: string | null;
}

export interface ParsedImportRow {
  sourceSheet: "TKB" | "K20";
  sourceRow: number;
  isHidden: boolean;
  sourceSequence: string | null;
  cohort: string | null;
  classRaw: string | null;
  actualEnrollment: number | null;
  plannedEnrollment: number | null;
  curriculumTermNo: string | null;
  programRaw: string | null;
  courseCode: string | null;
  courseName: string | null;
  groupRaw: string | null;
  sectionNameRaw: string | null;
  credits: number | null;
  courseTheoryPeriods: number | null;
  coursePracticePeriods: number | null;
  plannedPeriods: number | null;
  departmentNameRaw: string | null;
  roomTypeRaw: string | null;
  buildingRaw: string | null;
  roomCodeRaw: string | null;
  teachingAudienceRaw: string | null;
  periodCount: number | null;
  sessionWeekdayRaw: string | null;
  sessionOfDay: string | null;
  dayOfWeek: number | null;
  dayOfWeekRaw: string | null;
  lecturerCodeRaw: string | null;
  lecturerNameRaw: string | null;
  degreeRaw: string | null;
  specializationRaw: string | null;
  sourceEmploymentRaw: string | null;
  examTypeRaw: string | null;
  examTimeRaw: string | null;
  learningModeRaw: string | null;
  theory: ParsedScheduleBlock;
  practice: ParsedScheduleBlock;
  phaseType: "THEORY" | "PRACTICE" | "COMBINED" | "UNSCHEDULED";
  startDate: string | null;
  endDate: string | null;
  businessKey: string;
  reconciliationCourseKey: string;
  issues: RowIssue[];
}

export interface SheetParseSummary {
  sheetName: "TKB" | "K20";
  totalGridRows: number;
  headerRowsCount: number;
  skippedNumberingRow: boolean;
  ignoredBlankRows: number;
  parsedRowCount: number;
  hiddenRowCount: number;
  hasAutoFilter: boolean;
  mappedColumnsCount: number;
}

export interface ParsedWorkbookResult {
  fileHash: string;
  fileSizeBytes: number;
  parserVersion: string;
  tkbRows: ParsedImportRow[];
  k20Rows: ParsedImportRow[];
  tkbSummary: SheetParseSummary;
  k20Summary: SheetParseSummary | null;
}

function normalizeHeaderToken(input: string): string {
  return input
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*/g, " - ")
    .trim()
    .toUpperCase();
}

export function normalizeCellString(input: string): string {
  return input.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function normalizeKeyPart(input: string | null | undefined): string {
  if (!input) return "";
  return input.normalize("NFC").replace(/\s+/g, " ").trim().toUpperCase();
}

export function normalizeNameKey(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

const HEADER_ALIAS_MAP = new Map<string, CanonicalField>([
  ["TT", "sourceSequence"],
  ["KHÓA", "cohort"],
  ["KHOA", "cohort"],
  ["LỚP", "classRaw"],
  ["SĨ SỐ", "actualEnrollment"],
  ["SĨ SỐ DỰ KIẾN", "plannedEnrollment"],
  ["KỲ", "curriculumTermNo"],
  ["NGÀNH", "programRaw"],
  ["MÃ HỌC PHẦN", "courseCode"],
  ["TÊN HỌC PHẦN", "courseName"],
  ["NHÓM", "groupRaw"],
  ["TÊN LỚP HỌC PHẦN", "sectionNameRaw"],
  ["TỔNG TC", "credits"],
  ["LÝ THUYẾT", "courseTheoryPeriods"],
  ["THỰC HÀNH", "coursePracticePeriods"],
  ["TỔNG SỐ TIẾT", "plannedPeriods"],
  ["KHOA QUẢN LÝ HỌC PHẦN", "departmentNameRaw"],
  ["LOẠI PHÒNG", "roomTypeRaw"],
  ["GIẢNG ĐƯỜNG", "buildingRaw"],
  ["PHÒNG HỌC", "roomCodeRaw"],
  ["ĐỐI TƯỢNG GIẢNG DẠY", "teachingAudienceRaw"],
  ["TIẾT", "periodCount"],
  ["BUỔI THỰC TẾ VÀ THỨ", "sessionWeekdayRaw"],
  ["BUỔI THỰC TẾ", "sessionOfDay"],
  ["THỨ", "dayOfWeek"],
  ["MÃ GIẢNG VIÊN", "lecturerCodeRaw"],
  ["TÊN GIẢNG VIÊN DỰ KIẾN", "lecturerNameRaw"],
  ["HỌC HÀM/HỌC VỊ", "degreeRaw"],
  ["CHUYÊN MÔN TỐT NGHIỆP", "specializationRaw"],
  ["CH/TG", "sourceEmploymentRaw"],
  // Explicit PII exclusion (columns AD-AF)
  ["SỐ HỢP ĐỒNG", "__PII_SKIP__"],
  ["SỐ BẢO HIỂM", "__PII_SKIP__"],
  ["CCCD", "__PII_SKIP__"],
  ["CMND", "__PII_SKIP__"],
  ["HÌNH THỨC THI", "examTypeRaw"],
  ["THỜI GIAN THI", "examTimeRaw"],
  ["HÌNH THỨC HỌC", "learningModeRaw"],
  // LT schedule block (two-row merged or prefixed)
  ["LÝ THUYẾT - GIAI ĐOẠN HỌC", "theoryPhaseRaw"],
  ["LT - GIAI ĐOẠN HỌC", "theoryPhaseRaw"],
  ["LÝ THUYẾT - SỐ TUẦN HỌC", "theoryWeekCount"],
  ["LT - SỐ TUẦN HỌC", "theoryWeekCount"],
  ["LÝ THUYẾT - TUẦN ĐẦU", "theoryWeekFrom"],
  ["LT - TUẦN ĐẦU", "theoryWeekFrom"],
  ["LÝ THUYẾT - TUẦN CUỐI", "theoryWeekTo"],
  ["LT - TUẦN CUỐI", "theoryWeekTo"],
  ["LÝ THUYẾT - THỜI GIAN BẮT ĐẦU", "theoryStartDate"],
  ["LT - THỜI GIAN BẮT ĐẦU", "theoryStartDate"],
  ["LÝ THUYẾT - THỜI GIAN KẾT THÚC", "theoryEndDate"],
  ["LT - THỜI GIAN KẾT THÚC", "theoryEndDate"],
  // TH schedule block
  ["THỰC HÀNH - GIAI ĐOẠN HỌC", "practicePhaseRaw"],
  ["TH - GIAI ĐOẠN HỌC", "practicePhaseRaw"],
  ["THỰC HÀNH - SỐ TUẦN HỌC", "practiceWeekCount"],
  ["TH - SỐ TUẦN HỌC", "practiceWeekCount"],
  ["THỰC HÀNH - TUẦN ĐẦU", "practiceWeekFrom"],
  ["TH - TUẦN ĐẦU", "practiceWeekFrom"],
  ["THỰC HÀNH - TUẦN CUỐI", "practiceWeekTo"],
  ["TH - TUẦN CUỐI", "practiceWeekTo"],
  ["THỰC HÀNH - THỜI GIAN BẮT ĐẦU", "practiceStartDate"],
  ["TH - THỜI GIAN BẮT ĐẦU", "practiceStartDate"],
  ["THỰC HÀNH - THỜI GIAN KẾT THÚC", "practiceEndDate"],
  ["TH - THỜI GIAN KẾT THÚC", "practiceEndDate"],
]);

const REQUIRED_TKB_FIELDS: CanonicalField[] = [
  "courseCode",
  "courseName",
  "sectionNameRaw",
  "plannedPeriods",
  "departmentNameRaw",
  "lecturerNameRaw",
];

interface ExtractedCell {
  raw: ExcelJS.CellValue;
  text: string | null;
  formulaMissingCache: boolean;
  formulaError: string | null;
}

function unwrapRichTextOrHyperlink(val: unknown): unknown {
  if (val && typeof val === "object") {
    if ("richText" in val && Array.isArray((val as { richText: { text: string }[] }).richText)) {
      return (val as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
    }
    if ("text" in val && typeof (val as { text: unknown }).text === "string") {
      return (val as { text: string }).text;
    }
  }
  return val;
}

function extractCell(cell: ExcelJS.Cell): ExtractedCell {
  const val = cell.value;
  if (val === null || val === undefined) {
    return { raw: null, text: null, formulaMissingCache: false, formulaError: null };
  }

  if (typeof val === "object" && !(val instanceof Date)) {
    if ("formula" in val || "sharedFormula" in val) {
      const fVal = val as ExcelJS.CellFormulaValue;
      if (fVal.result === undefined || fVal.result === null || fVal.result === "") {
        return {
          raw: null,
          text: null,
          formulaMissingCache: fVal.result === undefined,
          formulaError: null,
        };
      }
      if (typeof fVal.result === "object" && "error" in (fVal.result as object)) {
        const err = String((fVal.result as { error: string }).error);
        return { raw: null, text: null, formulaMissingCache: false, formulaError: err };
      }
      const unwrapped = unwrapRichTextOrHyperlink(fVal.result);
      const text =
        unwrapped instanceof Date
          ? formatUtcDate(unwrapped)
          : normalizeCellString(String(unwrapped));
      return {
        raw: unwrapped as ExcelJS.CellValue,
        text: text || null,
        formulaMissingCache: false,
        formulaError: null,
      };
    }
    if ("error" in val) {
      return {
        raw: null,
        text: null,
        formulaMissingCache: false,
        formulaError: String((val as { error: string }).error),
      };
    }
  }

  const unwrapped = unwrapRichTextOrHyperlink(val);
  if (unwrapped instanceof Date) {
    const iso = formatUtcDate(unwrapped);
    return { raw: unwrapped, text: iso, formulaMissingCache: false, formulaError: null };
  }
  const text = normalizeCellString(String(unwrapped));
  return { raw: unwrapped as ExcelJS.CellValue, text: text || null, formulaMissingCache: false, formulaError: null };
}

function formatUtcDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function parseDateValue(cell: ExtractedCell): { iso: string | null; raw: string | null; invalid: boolean } {
  if (cell.raw === null || cell.raw === undefined) {
    return { iso: null, raw: null, invalid: false };
  }
  if (cell.raw instanceof Date) {
    const y = cell.raw.getUTCFullYear();
    const m = cell.raw.getUTCMonth() + 1;
    const d = cell.raw.getUTCDate();
    if (!isValidCalendarDate(y, m, d)) {
      return { iso: null, raw: cell.text, invalid: true };
    }
    return { iso: formatUtcDate(cell.raw), raw: cell.text, invalid: false };
  }
  if (typeof cell.raw === "number") {
    if (!Number.isFinite(cell.raw) || cell.raw < 20000 || cell.raw > 80000) {
      return { iso: null, raw: String(cell.raw), invalid: true };
    }
    const utcMs = Math.round((cell.raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    return { iso: formatUtcDate(dt), raw: String(cell.raw), invalid: false };
  }
  const txt = cell.text;
  if (!txt) return { iso: null, raw: null, invalid: false };

  // Serial numeric stored as text
  if (/^\d{5}$/.test(txt)) {
    const serial = Number(txt);
    if (serial >= 20000 && serial <= 80000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      return { iso: formatUtcDate(new Date(utcMs)), raw: txt, invalid: false };
    }
  }

  // DD/MM/YYYY or D/M/YYYY
  const dmy = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { iso: null, raw: txt, invalid: true };
    }
    return {
      iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      raw: txt,
      invalid: false,
    };
  }

  // YYYY-MM-DD
  const ymd = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { iso: null, raw: txt, invalid: true };
    }
    return {
      iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      raw: txt,
      invalid: false,
    };
  }

  return { iso: null, raw: txt, invalid: true };
}

function parseFiniteNumber(cell: ExtractedCell): { value: number | null; invalid: boolean } {
  if (cell.raw === null || cell.raw === undefined || cell.text === null) {
    return { value: null, invalid: false };
  }
  if (typeof cell.raw === "number") {
    return Number.isFinite(cell.raw) && cell.raw >= 0
      ? { value: cell.raw, invalid: false }
      : { value: null, invalid: true };
  }
  const normalized = cell.text.replace(",", ".");
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) {
    return { value: null, invalid: true };
  }
  return { value: n, invalid: false };
}

function parseDayOfWeek(raw: string | null): number | null {
  if (!raw) return null;
  const norm = normalizeKeyPart(raw);
  if (norm === "CN" || norm === "CHỦ NHẬT" || norm === "CHU NHAT" || norm === "8") return 8;
  const n = Number(norm);
  if (Number.isInteger(n) && n >= 2 && n <= 7) return n;
  return null;
}

function normalizeSessionOfDay(raw: string | null): string | null {
  if (!raw) return null;
  const upper = normalizeKeyPart(raw);
  if (upper.includes("SÁNG") || upper === "SANG") return "Sáng";
  if (upper.includes("CHIỀU") || upper === "CHIEU") return "Chiều";
  if (upper.includes("TỐI") || upper === "TOI") return "Tối";
  return raw;
}

function resolveColumnMap(ws: ExcelJS.Worksheet): Map<number, CanonicalField> {
  const maxCols = Math.max(ws.columnCount, ws.getRow(1).cellCount, ws.getRow(2).cellCount);
  const map = new Map<number, CanonicalField>();
  const r1 = ws.getRow(1);
  const r2 = ws.getRow(2);

  for (let col = 1; col <= maxCols; col++) {
    const c1 = extractCell(r1.getCell(col)).text;
    const c2 = extractCell(r2.getCell(col)).text;
    if (!c1 && !c2) continue;

    const n1 = c1 ? normalizeHeaderToken(c1) : "";
    const n2 = c2 ? normalizeHeaderToken(c2) : "";

    let field: CanonicalField | undefined;
    if (n1 && n2 && n1 !== n2) {
      field = HEADER_ALIAS_MAP.get(`${n1} - ${n2}`) ?? HEADER_ALIAS_MAP.get(n2) ?? HEADER_ALIAS_MAP.get(n1);
    } else {
      field = HEADER_ALIAS_MAP.get(n2 || n1);
    }

    if (field) {
      map.set(col, field);
    }
  }
  return map;
}

function isNumberingRow(row: ExcelJS.Row, colMap: Map<number, CanonicalField>): boolean {
  let hits = 0;
  let checked = 0;
  for (const [colIdx, field] of colMap.entries()) {
    if (field === "__PII_SKIP__") continue;
    if (field === "sourceSequence" || field === "cohort" || field === "classRaw") {
      checked++;
      const cell = extractCell(row.getCell(colIdx));
      if (cell.text === String(colIdx)) hits++;
    }
  }
  return checked >= 3 && hits === checked;
}

function buildBusinessKey(row: Omit<ParsedImportRow, "businessKey" | "reconciliationCourseKey">): string {
  const course = normalizeKeyPart(row.courseCode) || "NO_COURSE";
  const section = normalizeKeyPart(row.sectionNameRaw) || `${normalizeKeyPart(row.classRaw)}#${normalizeKeyPart(row.groupRaw)}`;
  const lecturerPart = row.lecturerCodeRaw
    ? `CODE:${normalizeKeyPart(row.lecturerCodeRaw)}`
    : `NAME:${normalizeNameKey(row.lecturerNameRaw) || "UNASSIGNED"}`;
  const day = row.dayOfWeek !== null ? `D${row.dayOfWeek}` : `DR:${normalizeKeyPart(row.dayOfWeekRaw) || "NONE"}`;
  const session = normalizeKeyPart(row.sessionOfDay) || "NOSESS";
  const period = row.periodCount !== null ? `P${row.periodCount}` : "PNONE";
  const room = normalizeKeyPart(row.roomCodeRaw) || "NOROOM";
  const range = `${row.startDate ?? row.theory.startDateRaw ?? row.practice.startDateRaw ?? "NOSTART"}..${
    row.endDate ?? row.theory.endDateRaw ?? row.practice.endDateRaw ?? "NOEND"
  }`;

  return [course, section, lecturerPart, row.phaseType, day, session, period, room, range].join("|");
}

function parseWorksheet(
  ws: ExcelJS.Worksheet,
  sheetName: "TKB" | "K20"
): { rows: ParsedImportRow[]; summary: SheetParseSummary } {
  const colMap = resolveColumnMap(ws);

  if (sheetName === "TKB") {
    const presentFields = new Set(colMap.values());
    const missingHeaders = REQUIRED_TKB_FIELDS.filter((f) => !presentFields.has(f));
    if (missingHeaders.length > 0) {
      throw new ImportValidationError(
        "SCHEMA_MISMATCH",
        `Sheet TKB thiếu các cột bắt buộc theo header chuẩn: ${missingHeaders.join(", ")}`,
        422,
        { missing_headers: missingHeaders }
      );
    }
  }

  const startDataRow = ws.rowCount >= 3 && isNumberingRow(ws.getRow(3), colMap) ? 4 : 3;
  const skippedNumberingRow = startDataRow === 4;

  const parsedRows: ParsedImportRow[] = [];
  let ignoredBlankRows = 0;
  let hiddenRowCount = 0;

  for (let rowNum = startDataRow; rowNum <= ws.rowCount; rowNum++) {
    const row = ws.getRow(rowNum);
    const values: Partial<Record<CanonicalField, ExtractedCell>> = {};

    for (const [colIdx, field] of colMap.entries()) {
      // Strictly never read or allocate PII columns AD-AF
      if (field === "__PII_SKIP__") continue;
      values[field] = extractCell(row.getCell(colIdx));
    }

    const hasBusinessContent =
      Boolean(values.courseCode?.text) ||
      Boolean(values.courseName?.text) ||
      Boolean(values.sectionNameRaw?.text) ||
      Boolean(values.lecturerNameRaw?.text) ||
      Boolean(values.lecturerCodeRaw?.text) ||
      Boolean(values.classRaw?.text) ||
      Boolean(values.plannedPeriods?.text);

    if (!hasBusinessContent) {
      ignoredBlankRows++;
      continue;
    }

    if (parsedRows.length >= MAX_DATA_ROWS) {
      throw new ImportValidationError(
        "ROW_LIMIT_EXCEEDED",
        `Số dòng vượt quá giới hạn cho phép (${MAX_DATA_ROWS} dòng).`,
        422
      );
    }

    const isHidden = Boolean(row.hidden);
    if (isHidden) hiddenRowCount++;

    const issues: RowIssue[] = [];
    for (const [field, cell] of Object.entries(values)) {
      if (!cell) continue;
      if (cell.formulaMissingCache) {
        issues.push({
          code: "FORMULA_NO_CACHE",
          severity: "WARNING",
          field,
          message: `Ô công thức tại cột ${field} không có giá trị cache (cached result).`,
        });
      }
      if (cell.formulaError) {
        issues.push({
          code: "FORMULA_ERROR",
          severity: "ERROR",
          field,
          message: `Ô công thức tại cột ${field} chứa lỗi Excel: ${cell.formulaError}.`,
        });
      }
    }

    const numField = (field: CanonicalField, label: string): number | null => {
      const c = values[field];
      if (!c) return null;
      const parsed = parseFiniteNumber(c);
      if (parsed.invalid) {
        issues.push({
          code: "INVALID_NUMBER",
          severity: "WARNING",
          field,
          message: `Giá trị số không hợp lệ tại ${label}: "${c.text ?? ""}".`,
        });
      }
      return parsed.value;
    };

    const dateField = (field: CanonicalField, label: string) => {
      const c = values[field];
      if (!c) return { iso: null, raw: null, invalid: false };
      const parsed = parseDateValue(c);
      if (parsed.invalid) {
        issues.push({
          code: "INVALID_DATE",
          severity: "ERROR",
          field,
          message: `Ngày không hợp lệ tại ${label}: "${parsed.raw ?? ""}".`,
        });
      }
      return parsed;
    };

    const tStart = dateField("theoryStartDate", "LT - Thời gian bắt đầu");
    const tEnd = dateField("theoryEndDate", "LT - Thời gian kết thúc");
    const pStart = dateField("practiceStartDate", "TH - Thời gian bắt đầu");
    const pEnd = dateField("practiceEndDate", "TH - Thời gian kết thúc");

    if (tStart.iso && tEnd.iso && tStart.iso > tEnd.iso) {
      issues.push({
        code: "DATE_RANGE_INVALID",
        severity: "ERROR",
        field: "theoryStartDate",
        message: `Khoảng thời gian LT không hợp lệ: ${tStart.iso} > ${tEnd.iso}.`,
      });
    }
    if (pStart.iso && pEnd.iso && pStart.iso > pEnd.iso) {
      issues.push({
        code: "DATE_RANGE_INVALID",
        severity: "ERROR",
        field: "practiceStartDate",
        message: `Khoảng thời gian TH không hợp lệ: ${pStart.iso} > ${pEnd.iso}.`,
      });
    }

    const theory: ParsedScheduleBlock = {
      phaseRaw: values.theoryPhaseRaw?.text ?? null,
      weekCount: numField("theoryWeekCount", "LT - Số tuần học"),
      weekFrom: numField("theoryWeekFrom", "LT - Tuần đầu"),
      weekTo: numField("theoryWeekTo", "LT - Tuần cuối"),
      startDate: tStart.iso,
      endDate: tEnd.iso,
      startDateRaw: tStart.raw,
      endDateRaw: tEnd.raw,
    };

    const practice: ParsedScheduleBlock = {
      phaseRaw: values.practicePhaseRaw?.text ?? null,
      weekCount: numField("practiceWeekCount", "TH - Số tuần học"),
      weekFrom: numField("practiceWeekFrom", "TH - Tuần đầu"),
      weekTo: numField("practiceWeekTo", "TH - Tuần cuối"),
      startDate: pStart.iso,
      endDate: pEnd.iso,
      startDateRaw: pStart.raw,
      endDateRaw: pEnd.raw,
    };

    const hasTheoryDates = Boolean(theory.startDate || theory.endDate || theory.startDateRaw || theory.endDateRaw);
    const hasPracticeDates = Boolean(
      practice.startDate || practice.endDate || practice.startDateRaw || practice.endDateRaw
    );

    let phaseType: ParsedImportRow["phaseType"] = "UNSCHEDULED";
    let startDate: string | null = null;
    let endDate: string | null = null;

    if (hasTheoryDates && hasPracticeDates) {
      phaseType = "COMBINED";
      const starts = [theory.startDate, practice.startDate].filter((d): d is string => Boolean(d)).sort();
      const ends = [theory.endDate, practice.endDate].filter((d): d is string => Boolean(d)).sort();
      startDate = starts[0] ?? null;
      endDate = ends[ends.length - 1] ?? null;
    } else if (hasTheoryDates) {
      phaseType = "THEORY";
      startDate = theory.startDate;
      endDate = theory.endDate;
    } else if (hasPracticeDates) {
      phaseType = "PRACTICE";
      startDate = practice.startDate;
      endDate = practice.endDate;
    }

    const dayOfWeekRaw = values.dayOfWeek?.text ?? null;
    const dayOfWeek = parseDayOfWeek(dayOfWeekRaw);
    const sessionOfDay = normalizeSessionOfDay(values.sessionOfDay?.text ?? null);
    const lecturerCodeRaw = values.lecturerCodeRaw?.text ?? null;
    const lecturerNameRaw = values.lecturerNameRaw?.text ?? null;

    // Normalize numeric code preserving exact text representation if present
    const normalizedLecturerCode = lecturerCodeRaw ? lecturerCodeRaw.trim() : null;

    const baseRow: Omit<ParsedImportRow, "businessKey" | "reconciliationCourseKey"> = {
      sourceSheet: sheetName,
      sourceRow: rowNum,
      isHidden,
      sourceSequence: values.sourceSequence?.text ?? null,
      cohort: values.cohort?.text ?? null,
      classRaw: values.classRaw?.text ?? null,
      actualEnrollment: numField("actualEnrollment", "SĨ SỐ"),
      plannedEnrollment: numField("plannedEnrollment", "SĨ SỐ DỰ KIẾN"),
      curriculumTermNo: values.curriculumTermNo?.text ?? null,
      programRaw: values.programRaw?.text ?? null,
      courseCode: values.courseCode?.text ?? null,
      courseName: values.courseName?.text ?? null,
      groupRaw: values.groupRaw?.text ?? null,
      sectionNameRaw: values.sectionNameRaw?.text ?? null,
      credits: numField("credits", "TỔNG TC"),
      courseTheoryPeriods: numField("courseTheoryPeriods", "LÝ THUYẾT"),
      coursePracticePeriods: numField("coursePracticePeriods", "THỰC HÀNH"),
      plannedPeriods: numField("plannedPeriods", "TỔNG SỐ TIẾT"),
      departmentNameRaw: values.departmentNameRaw?.text ?? null,
      roomTypeRaw: values.roomTypeRaw?.text ?? null,
      buildingRaw: values.buildingRaw?.text ?? null,
      roomCodeRaw: values.roomCodeRaw?.text ?? null,
      teachingAudienceRaw: values.teachingAudienceRaw?.text ?? null,
      periodCount: numField("periodCount", "TIẾT"),
      sessionWeekdayRaw: values.sessionWeekdayRaw?.text ?? null,
      sessionOfDay,
      dayOfWeek,
      dayOfWeekRaw,
      lecturerCodeRaw: normalizedLecturerCode,
      lecturerNameRaw,
      degreeRaw: values.degreeRaw?.text ?? null,
      specializationRaw: values.specializationRaw?.text ?? null,
      sourceEmploymentRaw: values.sourceEmploymentRaw?.text ?? null,
      examTypeRaw: values.examTypeRaw?.text ?? null,
      examTimeRaw: values.examTimeRaw?.text ?? null,
      learningModeRaw: values.learningModeRaw?.text ?? null,
      theory,
      practice,
      phaseType,
      startDate,
      endDate,
      issues,
    };

    const businessKey = buildBusinessKey(baseRow);
    const reconciliationCourseKey = [
      normalizeKeyPart(baseRow.courseCode),
      normalizeKeyPart(baseRow.sectionNameRaw) || normalizeKeyPart(baseRow.classRaw),
    ].join("|");

    parsedRows.push({
      ...baseRow,
      businessKey,
      reconciliationCourseKey,
    });
  }

  return {
    rows: parsedRows,
    summary: {
      sheetName,
      totalGridRows: ws.rowCount,
      headerRowsCount: 2,
      skippedNumberingRow,
      ignoredBlankRows,
      parsedRowCount: parsedRows.length,
      hiddenRowCount,
      hasAutoFilter: Boolean(ws.autoFilter),
      mappedColumnsCount: colMap.size,
    },
  };
}

export async function parseTkbWorkbook(buffer: Buffer): Promise<ParsedWorkbookResult> {
  if (!buffer || buffer.length === 0) {
    throw new ImportValidationError("INVALID_FILE", "File upload rỗng.", 400);
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new ImportValidationError(
      "FILE_TOO_LARGE",
      `Dung lượng file vượt quá giới hạn ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
      413
    );
  }
  // Verify ZIP signature PK\x03\x04
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new ImportValidationError(
      "INVALID_FILE",
      "Định dạng file không phải OOXML (.xlsx) hợp lệ.",
      422
    );
  }

  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
  } catch (err) {
    throw new ImportValidationError(
      "INVALID_FILE",
      "Không thể giải nén hoặc đọc cấu trúc workbook Excel.",
      422,
      { error: err instanceof Error ? err.message : String(err) }
    );
  }

  const tkbSheet = workbook.getWorksheet("TKB");
  if (!tkbSheet) {
    throw new ImportValidationError(
      "SCHEMA_MISMATCH",
      "Workbook không chứa sheet bắt buộc 'TKB'.",
      422,
      { available_sheets: workbook.worksheets.map((s) => s.name) }
    );
  }

  const tkbParsed = parseWorksheet(tkbSheet, "TKB");
  const k20Sheet = workbook.getWorksheet("K20");
  const k20Parsed = k20Sheet ? parseWorksheet(k20Sheet, "K20") : null;

  return {
    fileHash,
    fileSizeBytes: buffer.length,
    parserVersion: PARSER_VERSION,
    tkbRows: tkbParsed.rows,
    k20Rows: k20Parsed?.rows ?? [],
    tkbSummary: tkbParsed.summary,
    k20Summary: k20Parsed?.summary ?? null,
  };
}

/**
 * Helper to count theoretical scheduled sessions in [startDate, endDate] matching weekday (2..7, 8=CN).
 * Returns candidate dates (`YYYY-MM-DD`) without marking them as confirmed/actual (D01/D06).
 */
export function expandCandidateSessionDates(
  startDateIso: string | null,
  endDateIso: string | null,
  dayOfWeek: number | null
): string[] {
  if (!startDateIso || !endDateIso || !dayOfWeek) return [];
  if (startDateIso > endDateIso) return [];
  // Convert DNU weekday (2=Mon..7=Sat, 8=Sun) -> JS UTCDay (0=Sun, 1=Mon..6=Sat)
  const targetJsDay = dayOfWeek === 8 ? 0 : dayOfWeek - 1;
  if (targetJsDay < 0 || targetJsDay > 6) return [];

  const cur = new Date(`${startDateIso}T00:00:00Z`);
  const end = new Date(`${endDateIso}T00:00:00Z`);
  const out: string[] = [];

  while (cur <= end && out.length < 366) {
    if (cur.getUTCDay() === targetJsDay) {
      out.push(formatUtcDate(cur));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}
