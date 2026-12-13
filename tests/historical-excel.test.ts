import { expect, it } from "vitest";
import { sum, type Row } from "@/lib/academic";
import { historyBook } from "@/lib/historical-excel";
import type { Point } from "@/lib/academic-periods";

const makeRow = (
  id: number,
  cohort: number,
  name: string,
  values: Partial<Row>,
): Row => ({
  ...sum([]),
  id,
  cohort,
  name,
  total: 0,
  active: 0,
  leave: 0,
  withdrawn: 0,
  drop: 0,
  graduated: 0,
  other: 0,
  repeat: 0,
  resit: 0,
  debt: 0,
  risk: 0,
  missing: 0,
  mismatch: 0,
  decisions: 0,
  ...values,
});

const observation = (id: string, at: string) => ({
  id,
  at,
  imported: at,
  contentHash: `${id}-content-hash`,
  version: "metric-2.1",
  schema: "schema-2.1",
});

const point = (
  id: string,
  day: string,
  rows: Row[],
): Point => ({
  label: `Tháng ${day.slice(5, 7)}`,
  start: day,
  end: day,
  open: false,
  obs: observation(id, `${day}T00:00:00+07:00`),
  rows,
  invalid: 0,
});

it("round-trips seven professional sheets, weighted rates, provenance and exact source cells", async () => {
  const a = point("snapshot-A", "2026-01-31", [
    makeRow(1, 15, "CNTT 01", { total: 10, active: 8, withdrawn: 1, graduated: 1, repeat: 2, resit: 1, debt: 4.5, risk: 2 }),
    makeRow(2, 16, "CNTT 02", { total: 90, active: 45, withdrawn: 20, graduated: 10, repeat: 8, resit: 4, debt: 18.5, risk: 5 }),
  ]);
  const b = point("snapshot-B", "2026-02-28", [
    makeRow(1, 15, "CNTT 01", { total: 10, active: 6, withdrawn: 2, graduated: 1, repeat: 3, resit: 1, debt: 3.5, risk: 1 }),
    makeRow(2, 16, "CNTT 02", { total: 90, active: 54, withdrawn: 18, graduated: 12, repeat: 10, resit: 5, debt: 16.5, risk: 6 }),
  ]);
  const book = await historyBook(
    [a, b],
    "active",
    {
      id: "report-uuid-1",
      generated: "2026-03-01T00:00:00Z",
      reportType: "MONTHLY",
      periodStart: "2026-02-01",
      periodEnd: "2026-02-28",
      scope: "essoft-summary",
      scopeVersion: "scope-v2",
      scopeLabel: "Toàn khoa K15–K20",
      cohort: null,
      status: "FINALIZED",
      metricVersion: "metric-2.1",
      templateVersion: "template-2.1.1",
      revision: 2,
      supersedesReportId: "report-uuid-0",
      dataQualityNotes: ["Fixture note: source coverage complete"],
      calendarVersion: "calendar-v3",
    },
    "SNAPSHOT_COMPARE",
  );
  const bytes = await book.xlsx.writeBuffer();
  const { default: Excel } = await import("exceljs");
  const loaded = new Excel.Workbook();
  await loaded.xlsx.load(bytes);

  expect(loaded.worksheets.map((sheet) => sheet.name)).toEqual([
    "Tổng quan điều hành",
    "Cơ cấu sinh viên",
    "Phân tích theo khóa",
    "Phân tích theo lớp",
    "Học vụ",
    "Chuỗi thời gian",
    "Chất lượng & phương pháp",
  ]);
  const overview = loaded.getWorksheet("Tổng quan điều hành")!;
  expect(overview.getCell("A2").value).toContain("report-uuid-1");
  expect(overview.getCell("A2").value).toContain("Đã chốt");
  expect(overview.getCell("A2").value).toContain("phiên bản 2");
  expect(overview.getCell("A3").value).toContain("scope-v2");
  expect(overview.getCell("A3").value).toContain("template-2.1.1");
  expect(overview.getCell("A4").value).toContain("snapshot-A");
  expect(overview.getCell("A4").value).toContain("snapshot-B");

  // Overall active rate is 53% -> 60% by summed numerator / summed denominator,
  // not the unweighted average of the two class rates.
  const activeRateRow = 7 + 11; // total is row 7, activeRate is the twelfth registered KPI
  expect(overview.getCell(`C${activeRateRow}`).value).toBeCloseTo(0.53, 5);
  expect(overview.getCell(`D${activeRateRow}`).value).toBeCloseTo(0.6, 5);
  expect(overview.getCell(`E${activeRateRow}`).value).toBeCloseTo(0.07, 5);
  expect(overview.getCell(`F${activeRateRow}`).numFmt).toContain("%");

  const structure = loaded.getWorksheet("Cơ cấu sinh viên")!;
  expect(structure.getCell("A7").value).toBe("Toàn khoa K15–K20");
  expect(structure.getCell("B7").value).toBe("Đang học");
  expect(structure.getCell("G7").value).toBeCloseTo(0.53, 5);
  expect(structure.getCell("H7").value).toBeCloseTo(0.6, 5);
  expect(structure.getCell("I7").value).toBeCloseTo(0.07, 5);

  const cohort = loaded.getWorksheet("Phân tích theo khóa")!;
  expect(cohort.getCell("A7").value).toBe("K15");
  expect(cohort.getCell("E7").value).toBe(6);
  const classes = loaded.getWorksheet("Phân tích theo lớp")!;
  expect(classes.getCell("A7").value).toBe("CNTT 01");
  expect(classes.getCell("B7").value).toBe(1);
  expect(classes.getCell("F7").value).toBe(8);
  expect(classes.getCell("G7").value).toBe(6);
  expect(classes.getCell("H7").value).toBe(-2);

  const academic = loaded.getWorksheet("Học vụ")!;
  expect(academic.getCell("B7").value).toBe("Học lại");
  expect(academic.getCell("D7").value).toBe(2);
  expect(academic.getCell("E7").value).toBe(3);
  expect(academic.getCell("F7").value).toBe(1);
  expect(academic.getCell("I7").value).toContain("không phải sinh viên duy nhất");

  const series = loaded.getWorksheet("Chuỗi thời gian")!;
  expect(series.getCell("D7").value).toContain("31/1/2026");
  expect(series.getCell("H7").value).toBe("snapshot-A");
  expect(series.getCell("I7").value).toBe("snapshot-A-content-hash");
  expect(series.getCell("F7").value).toBe("metric-2.1");
  expect(series.getCell("E8").value).toBe(60);

  const quality = loaded.getWorksheet("Chất lượng & phương pháp")!;
  expect(quality.getColumn(4).values).toContain("Fixture note: source coverage complete");
  expect(quality.getColumn(1).values).toContain("Phương pháp");
  expect(quality.getColumn(5).values).toContain("ID essoft-summary · version scope-v2");
  expect(quality.getColumn(4).values).toContain("calendar-v3");
  for (const sheet of loaded.worksheets) {
    expect(sheet.views[0]).toMatchObject({ state: "frozen", xSplit: 1, ySplit: 6 });
    expect(sheet.autoFilter).toBeTruthy();
  }
});

it("labels cohort-only workbook totals as the selected cohort, never as whole faculty", async () => {
  const a = point("cohort-A", "2026-01-31", [
    makeRow(1, 15, "CNTT 01", { total: 10, active: 8 }),
  ]);
  const b = point("cohort-B", "2026-02-28", [
    makeRow(1, 15, "CNTT 01", { total: 10, active: 7 }),
  ]);
  const book = await historyBook(
    [a, b],
    "active",
    {
      id: "cohort-report",
      generated: "2026-03-01T00:00:00Z",
      scope: "essoft-summary",
      scopeVersion: "scope-v3",
      scopeLabel: "Khóa K15",
      cohort: 15,
      calendarVersion: "calendar-term-v4",
    },
    "SNAPSHOT_COMPARE",
  );
  const structure = book.getWorksheet("Cơ cấu sinh viên")!;
  const cohort = book.getWorksheet("Phân tích theo khóa")!;
  const classes = book.getWorksheet("Phân tích theo lớp")!;
  const header = structure.getCell("A3").value?.toString() ?? "";
  expect(header).toContain("Khóa K15");
  expect(header).toContain("scope version scope-v3");
  expect(header).toContain("lịch calendar-term-v4");
  expect(structure.getColumn(1).values).toContain("Khóa K15");
  expect(structure.getColumn(1).values).not.toContain("Toàn khoa");
  expect(cohort.getCell("A8").value).toBe("Khóa K15 · Tổng");
  expect(classes.getCell("A9").value).toBe("Khóa K15 · Tổng");
  expect(classes.getColumn(1).values).not.toContain("Tổng toàn khoa");
});

it("round-trips N/A for an incomplete selected metric instead of exporting a partial total", async () => {
  const a = point("partial-A", "2026-01-31", [
    makeRow(1, 15, "CNTT 01", { total: 10, repeat: 2 }),
    makeRow(2, 15, "CNTT 02", { total: 10, repeat: 3 }),
  ]);
  const b = point("partial-B", "2026-02-28", [
    makeRow(1, 15, "CNTT 01", { total: 10, repeat: 4 }),
    makeRow(2, 15, "CNTT 02", { total: 10, repeat: null }),
  ]);
  const book = await historyBook(
    [a, b],
    "repeat",
    {
      id: "partial-report",
      generated: "2026-03-01T00:00:00Z",
      cohort: 15,
      scopeLabel: "Khóa K15",
      scopeVersion: "scope-v5",
      calendarVersion: "calendar-v5",
    },
    "SNAPSHOT_COMPARE",
  );
  const series = book.getWorksheet("Chuỗi thời gian")!;
  expect(series.getCell("E8").value).toBeNull();
  const overview = book.getWorksheet("Tổng quan điều hành")!;
  expect(overview.getCell("D14").value).toBeNull();
  expect(overview.getCell("E14").value).toBeNull();
  expect(overview.getCell("H14").value).toBe("Thiếu độ phủ");
});

it("writes N/A instead of a fabricated delta for a missing comparison point", async () => {
  const missing: Point = {
    label: "Tuần thiếu",
    start: "2026-02-01",
    end: "2026-02-07",
    open: false,
    obs: null,
    rows: [],
    invalid: null,
  };
  const current = point("snapshot-current", "2026-02-14", [
    makeRow(1, 15, "CNTT 01", { total: 10, active: 9 }),
  ]);
  const book = await historyBook(
    [missing, current],
    "active",
    { id: "incomplete-report", generated: "2026-02-15T00:00:00Z" },
    "WEEKLY",
  );
  const sheet = book.getWorksheet("Tổng quan điều hành")!;
  const active = sheet.getColumn(1).values.findIndex((value) => value === "Đang học");
  expect(sheet.getCell(active, 3).value).toBeNull();
  expect(sheet.getCell(active, 5).value).toBeNull();
  expect(sheet.getCell(active, 8).value).toContain("Thiếu bản chụp");
  const series = book.getWorksheet("Chuỗi thời gian")!;
  expect(series.getCell("L7").value).toBe("MISSING");
  expect(series.getCell("E7").value).toBeNull();
});
