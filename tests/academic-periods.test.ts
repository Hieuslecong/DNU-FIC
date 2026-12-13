import { expect, it } from "vitest";
import {
  day,
  week,
  month,
  windows,
  presetRange,
  comparison,
  value,
  reference,
  scoped,
  type Observation,
  type Point,
} from "@/lib/academic-periods";
import { sum } from "@/lib/academic";
import { historyBook } from "@/lib/historical-excel";
const obs = (at: string): Observation => ({
  at,
  id: at,
  version: "2.0",
  schema: "2.0",
  imported: at,
  contentHash: "hash",
});
const input = [
  "2023-12-31T16:59:59Z",
  "2023-12-31T17:00:00Z",
  "2024-01-03T04:00:00Z",
  "2024-02-29T16:59:59Z",
  "2024-02-29T17:00:00Z",
].map(obs);
const point = (i: number, n: number): Point => ({
  start: day(input[i].at),
  end: day(input[i].at),
  obs: input[i],
  invalid: 2,
  open: false,
  label: "Kỳ " + i,
  rows: [
    {
      ...sum([]),
      id: 1,
      cohort: 17,
      name: "CNTT",
      active: n,
      total: 10,
      debt: 1,
    },
  ],
});
it("giờ Việt Nam và tuần giao năm", () => {
  expect(week("2025-01-01")).toBe("2024-12-30");
  const list = windows(
    input,
    "WEEKLY",
    "2023-12-25",
    "2024-01-14",
    "2024-03-02",
  );
  expect(list.map((x) => x.obs)).toEqual([input[0], input[2], null]);
  expect(day(input[1].at)).toBe("2024-01-01");
  expect(day("2024-02-29T16:59:59Z")).toBe("2024-02-29");
  expect(day("2024-02-29T17:00:00Z")).toBe("2024-03-01");
  expect(day("2024-03-01T23:59:59+07:00")).toBe("2024-03-01");
});
it("preset xác định hai kỳ liền kề và không tự tạo lịch học kỳ", () => {
  expect(presetRange("THIS_WEEK", "2025-01-08")).toEqual({
    start: "2024-12-30",
    end: "2025-01-08",
  });
  expect(presetRange("LAST_COMPLETE_WEEK", "2025-01-08")).toEqual({
    start: "2024-12-23",
    end: "2025-01-05",
  });
  expect(presetRange("THIS_MONTH", "2024-03-15")).toEqual({
    start: "2024-02-01",
    end: "2024-03-15",
  });
  expect(presetRange("LAST_COMPLETE_MONTH", "2024-03-15")).toEqual({
    start: "2024-01-01",
    end: "2024-02-29",
  });
  expect(presetRange("MONTH_TO_DATE", "2024-02-29")).toEqual({
    start: "2024-02-01",
    end: "2024-02-29",
  });
  expect(presetRange("SEMESTER_TO_DATE", "2024-03-15")).toBeNull();
  expect(
    presetRange("SEMESTER_TO_DATE", "2024-03-15", {
      start: "2024-01-01",
      end: "2024-06-30",
    }),
  ).toEqual({ start: "2024-01-01", end: "2024-03-15" });
  expect(
    presetRange("PRIOR_SEMESTER", "2024-03-15", undefined, {
      start: "2023-08-01",
      end: "2023-12-31",
    }),
  ).toEqual({ start: "2023-08-01", end: "2023-12-31" });
  expect(() => presetRange("THIS_MONTH", "2024-02-30")).toThrow("date");
});
it("ngày và tháng nhuận không kéo sang kỳ thiếu", () => {
  expect(month("2024-01-31", -1)).toBe("2023-12-01");
  const all = windows(
    input,
    "MONTHLY",
    "2023-12-01",
    "2024-03-01",
    "2024-03-01",
  );
  expect(all.map((p) => p.obs)).toEqual([
    input[0],
    input[2],
    input[3],
    input[4],
  ]);
  expect(all[2].end).toBe("2024-02-29");
  expect(all[3].open).toBe(true);
  expect(
    windows(input, "DAILY", "2024-01-02", "2024-01-02", "2024-03-01")[0].obs,
  ).toBeNull();
  expect(() =>
    windows(input, "DAILY", "2023-12-01", "2024-04-01", "2024-03-01"),
  ).toThrow();
});
it("kỳ thiếu ở giữa vẫn giữ N/A và không lùi về snapshot cũ hơn", () => {
  const sparse = [
    obs("2025-01-07T05:00:00Z"), // Tuesday, week 1
    obs("2025-01-21T05:00:00Z"), // Tuesday, week 3
  ];
  const periods = windows(
    sparse,
    "WEEKLY",
    "2025-01-06",
    "2025-01-26",
    "2025-02-01",
  );
  expect(periods.map((p) => p.obs)).toEqual([sparse[0], null, sparse[1]]);
  const timeline = periods.map((p) => ({ ...p, rows: [], invalid: null }));
  expect(reference(timeline, "WEEKLY")?.obs).toBeNull();
  expect(comparison(timeline[1], timeline[2], "active").delta).toBeNull();
  expect(windows([obs("invalid")], "DAILY", "2025-01-01", "2025-01-01", "2025-01-02")[0].obs).toBeNull();
});
it("kỳ qua năm, đang diễn ra, khoảng chưa xác minh", () => {
  const term = windows(
    input,
    "SEMESTER",
    "2023-12-01",
    "2024-06-01",
    "2024-01-04",
  );
  expect(term[0].obs).toBe(input[0]);
  expect(term[1].obs).toBe(input[2]);
  expect(term[1].open).toBe(true);
  expect(term[1].label).toContain("chưa xác minh");
  const year = windows(
    input,
    "ACADEMIC_YEAR",
    "2023-12-01",
    "2024-03-01",
    "2024-03-01",
    [
      {
        year: "2023-24",
        code: "YEAR",
        start: "2023-12-01",
        end: "2024-02-29",
        cohort: 17,
        verified: true,
        source: "test",
        name: "Kiểm thử",
      },
    ],
  );
  expect(year[1].obs).toBe(input[3]);
  expect(
    reference([point(0, 1), point(1, 2), point(2, 3), point(3, 4)], "SEMESTER")
      ?.obs,
  ).toEqual(input[1]);
});
it("một quan sát, hai bản và thứ tự", () => {
  expect(
    windows(
      input.slice(0, 1),
      "SNAPSHOT_COMPARE",
      "2023-12-01",
      "2024-03-01",
      "2024-03-01",
    )[0].obs,
  ).toBeNull();
  expect(() =>
    windows(
      input,
      "SNAPSHOT_COMPARE",
      "2023-12-01",
      "2024-03-01",
      "2024-03-01",
      [],
      input[2].id,
      input[1].id,
    ),
  ).toThrow();
  expect(
    windows(
      input,
      "CUSTOM_RANGE",
      "2024-01-01",
      "2024-01-03",
      "2024-03-01",
    ).map((p) => p.obs),
  ).toEqual(input.slice(1, 3));
});
it("tỷ lệ, thay đổi ròng, mẫu số 0 và giá trị thiếu", () => {
  const a = point(0, 0),
    b = point(1, 4);
  expect(comparison(a, b, "active")).toMatchObject({
    delta: 4,
    relative: null,
  });
  expect(comparison(point(0, 2), b, "activeRate")).toMatchObject({
    pp: 20,
    relative: 100,
  });
  expect(comparison(a, b, "repeat").delta).toBeNull();
  expect(
    comparison(a, { ...b, obs: null, rows: [] }, "total").delta,
  ).toBeNull();
  expect(comparison(a, a, "total").delta).toBeNull();
  a.rows.push({ ...a.rows[0], id: 2, total: 90, active: 20 });
  b.rows.push({ ...b.rows[0], id: 2, total: 90, active: 20 });
  expect(comparison(a, b, "activeRate").pp).toBe(4);
});
it("thay đổi phạm vi hoặc phiên bản phải ngắt so sánh", () => {
  const a = point(0, 1),
    b = point(1, 2);
  for (const key of ["version", "schema"])
    expect(
      comparison(a, { ...b, obs: { ...input[1], [key]: "x" } }, "debt").delta,
    ).toBeNull();
  b.rows[0].name = "Đổi tên";
  expect(comparison(a, b, "active").delta).toBeNull();
  b.rows.push({ ...b.rows[0], id: 2 });
  expect(comparison(b, a, "active").delta).toBeNull();
  expect(comparison(a, b, "active").delta).toBeNull();
});
it("chỉ tính delta khi mọi lớp có độ phủ chỉ số", () => {
  const a = point(0, 2),
    b = point(1, 4);
  const missingRepeat = { ...a.rows[0], id: 2, name: "CNTT 2", repeat: null };
  a.rows[0].repeat = 3;
  a.rows.push(missingRepeat);
  b.rows[0].repeat = 3;
  b.rows.push({ ...missingRepeat, repeat: 1 });
  expect(comparison(a, b, "repeat")).toMatchObject({
    previous: null,
    current: 4,
    delta: null,
    reason: "Thiếu độ phủ",
    coverage: "1/2 → 2/2",
  });
});
it("không tổng hợp một phần khi bất kỳ lớp nào thiếu metric hoặc mẫu số tỷ lệ", () => {
  const complete = point(0, 2).rows[0];
  expect(value([complete, { ...complete, id: 2, repeat: null }], "repeat")).toBeNull();
  expect(value([complete, { ...complete, id: 2, active: null as unknown as number }], "activeRate")).toBeNull();
  expect(value([{ ...complete, total: 0, active: 0 }], "activeRate")).toBeNull();
  expect(value([{ ...complete, repeat: 0 }], "repeat")).toBe(0);
});
it("chặn so sánh khi provenance hoặc nguồn không tương thích", () => {
  const goodCoverage = { qlsinhvien: "ok", nhapdiem: "ok", klgd: "ok" };
  const a = point(0, 2),
    b = point(1, 4);
  a.obs = { ...a.obs!, scope: "K15-K20", scopeVersion: "1", mappingVersion: "2", classCount: 67, sourceCoverage: goodCoverage, status: "ok" };
  b.obs = { ...b.obs!, scope: "K15-K20", scopeVersion: "1", mappingVersion: "2", classCount: 67, sourceCoverage: goodCoverage, status: "unchanged" };

  const changes: [Partial<Observation>, string][] = [
    [{ scope: "K15-K21" }, "Khác phạm vi dữ liệu"],
    [{ scopeVersion: "2" }, "Khác phiên bản phạm vi"],
    [{ mappingVersion: "3" }, "Khác phiên bản ánh xạ"],
    [{ classCount: 66 }, "Khác độ phủ lớp"],
    [{ sourceCoverage: { ...goodCoverage, klgd: "partial" } }, "Khác độ phủ nguồn"],
    [{ sourceCoverage: { qlsinhvien: "ok", nhapdiem: "ok" } }, "Khác độ phủ nguồn"],
    [{ status: "partial" }, "Bản chụp không đầy đủ"],
    [{ status: "failed" }, "Bản chụp không đầy đủ"],
  ];
  for (const [change, expected] of changes) {
    expect(comparison(a, { ...b, obs: { ...b.obs!, ...change } }, "active").reason).toBe(expected);
  }
});
it("giữ nhận diện nguồn đầy đủ qua scoped và từ chối ID lớp trùng", () => {
  const a = point(0, 2),
    b = point(1, 4);
  a.rows.push({ ...a.rows[0], id: 2, name: "CNTT 2" });
  b.rows.push({ ...b.rows[0], id: 3, name: "CNTT 3" });
  const [left, right] = scoped([a, b], (row) => row.id === 1);
  expect(left.rows.map((row) => row.id)).toEqual(right.rows.map((row) => row.id));
  expect(left.sourceRows).toHaveLength(2);
  expect(comparison(left, right, "active").reason).toBe("Khác phạm vi lớp");

  const sameA = point(0, 2),
    sameB = point(1, 4);
  const secondClass = { ...sameA.rows[0], id: 2, name: "CNTT 2" };
  sameA.rows.push(secondClass);
  sameB.rows.push({ ...secondClass, active: 7 });
  const selectedA = scoped([sameA], (row) => row.id === 1)[0];
  const selectedB = scoped([sameB], (row) => row.id === 2)[0];
  expect(comparison(selectedA, selectedB, "active").reason).toBe("Khác phạm vi lớp đã chọn");

  const duplicateA = point(0, 2),
    duplicateB = point(1, 4);
  duplicateA.rows.push({ ...duplicateA.rows[0] });
  duplicateB.rows.push({ ...duplicateB.rows[0] });
  expect(comparison(duplicateA, duplicateB, "active").reason).toBe("Độ phủ lớp không hợp lệ");
});
it("Excel 7 trang khớp số và phiên bản", async () => {
  const start = performance.now();
  const a = point(0, 2),
    b = point(1, 4);
  const book = await historyBook(
    [a, b],
    "active",
    { id: "TEST", generated: b.obs!.at },
    "SNAPSHOT_COMPARE",
  );
  const file = await book.xlsx.writeBuffer();
  const { default: Excel } = await import("exceljs");
  const loaded = new Excel.Workbook();
  await loaded.xlsx.load(file);
  expect(loaded.worksheets).toHaveLength(7);
  const classes = loaded.getWorksheet("Phân tích theo lớp")!;
  expect(classes.getCell("H7").value).toBe(2);
  expect(classes.getCell("I7").value).toBe(1);
  expect(classes.getCell("G9").value).toBe(4);
  expect(loaded.getWorksheet("Chuỗi thời gian")!.getCell("H7").value).toBe(input[0].id);
  expect(classes.views[0].state).toBe("frozen");
  expect(classes.autoFilter).toBeTruthy();
  console.info("Excel roundtrip ms", performance.now() - start);
});
