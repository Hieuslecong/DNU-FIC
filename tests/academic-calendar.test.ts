import { expect, it } from "vitest";
import {
  calendarBoundaryCoverage,
  canFinalizeCalendar,
  currentCalendar,
  parseAcademicCalendar,
  selectCalendar,
} from "@/lib/academic-calendar";
import type { Observation } from "@/lib/academic-periods";

const semester = (overrides: Record<string, unknown> = {}) => ({
  year: "2025-26", code: "S1", name: "Học kỳ I", start: "2025-09-01", end: "2026-01-15",
  cohort: 17, verified: true, source: "Quyết định 01", ...overrides,
});
const config = (...entries: unknown[]) => parseAcademicCalendar(JSON.stringify(entries));
const observation = (id: string, at: string): Observation => ({
  id, at, imported: at, contentHash: "hash", version: "2.1", schema: "2.1",
});

it("parses verified source references and leaves weekly/monthly calendar-independent", () => {
  const result = parseAcademicCalendar("not-json");
  expect(result).toEqual({ entries: [], issues: [{ code: "invalid_json" }] });
  expect(canFinalizeCalendar("WEEKLY", [])).toBe(true);
  expect(canFinalizeCalendar("MONTHLY", [])).toBe(true);
  expect(canFinalizeCalendar("SEMESTER", [])).toBe(false);
  expect(config(semester({ source: "  " })).entries).toEqual([]);
  expect(config(semester({ verified: false, source: " " })).entries[0].verified).toBe(false);
});

it("rejects malformed dates, backwards ranges, invalid cohorts and unknown fields", () => {
  const result = config(
    semester({ start: "2025-02-29" }),
    semester({ start: "2026-01-16", end: "2025-09-01" }),
    semester({ cohort: 21 }),
    semester({ source: "source", extra: "not in contract" }),
  );
  expect(result.entries).toEqual([]);
  expect(result.issues).toEqual([0, 1, 2, 3].map((index) => ({ code: "invalid_entry", index })));
});

it("rejects duplicate and overlapping same-kind periods only for intersecting scopes", () => {
  const result = config(
    semester(),
    semester({ year: "2025-26", code: "S2", name: "Học kỳ II", start: "2026-01-15", end: "2026-06-01" }),
    semester({ year: "2025-26", code: "S3", cohort: 18 }),
    semester({ code: "YEAR", name: "Năm học", start: "2025-09-01", end: "2026-06-01" }),
  );
  expect(result.issues.some((issue) => issue.code === "overlapping_periods")).toBe(true);
  expect(result.entries.map((entry) => entry.code)).toEqual(["S3", "YEAR"]);
  expect(config(semester(), semester()).issues).toContainEqual({ code: "duplicate_period", index: 1 });
});

it("selects only the exact cohort and prevents an unverified calendar being finalized", () => {
  const entries = config(
    semester(),
    semester({ year: "2024-25", code: "S2", name: "Học kỳ II", start: "2025-02-01", end: "2025-06-30" }),
    semester({ cohort: null, year: "2024-25", code: "S1", name: "Toàn khoa", start: "2024-09-01", end: "2025-01-15" }),
  ).entries;
  expect(selectCalendar(entries, "SEMESTER", 17, "2025-26/S1", false)).toHaveLength(1);
  expect(() => selectCalendar(entries, "SEMESTER", 18, "2025-26/S1", false)).toThrow();
  expect(canFinalizeCalendar("SEMESTER", entries.slice(0, 1))).toBe(true);
  const unverified = config(semester({ verified: false })).entries;
  expect(canFinalizeCalendar("SEMESTER", unverified)).toBe(false);
  expect(currentCalendar(entries, "SEMESTER", 17, "2025-10-01")?.code).toBe("S1");
  expect(currentCalendar(entries, "SEMESTER", 18, "2025-10-01")).toBeNull();
  expect(() => selectCalendar(entries, "SEMESTER", 17, "missing", false)).toThrow();
});

it("records inclusive official dates and actual snapshot offsets in Vietnam local dates", () => {
  const [entry] = config(semester({ start: "2025-09-01", end: "2026-01-15" })).entries;
  const result = calendarBoundaryCoverage(entry, [
    observation("before", "2025-08-31T16:59:59Z"),
    observation("first", "2025-08-31T17:00:00Z"),
    observation("last", "2026-01-15T16:59:59Z"),
    observation("after", "2026-01-15T17:00:00Z"),
  ]);
  expect(result).toEqual({
    scheduledStart: "2025-09-01", scheduledEnd: "2026-01-15",
    actualFirstSnapshot: "2025-09-01", actualLastSnapshot: "2026-01-15",
    startOffsetDays: 0, endOffsetDays: 0,
  });
  const offsets = calendarBoundaryCoverage(entry, [
    observation("late", "2025-09-03T05:00:00Z"),
    observation("early-end", "2026-01-14T16:59:59Z"),
  ]);
  expect(offsets.startOffsetDays).toBe(2);
  expect(offsets.endOffsetDays).toBe(-1);
  expect(calendarBoundaryCoverage(entry, []).startOffsetDays).toBeNull();
});
