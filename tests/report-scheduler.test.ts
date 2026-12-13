import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { closingDraftJobs, dueAcademicReports, isCurrentPinnedReport } from "@/lib/report-scheduler";
import type { Calendar, Observation } from "@/lib/academic-periods";

const observation = (id: string, localDay: string): Observation => ({
  id,
  at: `${localDay}T09:00:00+07:00`,
  imported: `${localDay}T09:05:00+07:00`,
  contentHash: id.padEnd(64, "0"),
  version: "2.1",
  schema: "2.1",
  status: "ok",
});

describe("due academic report schedule", () => {
  it("builds closed weekly and monthly periods from observations only", () => {
    const jobs = dueAcademicReports(
      [observation("a", "2026-06-02"), observation("b", "2026-06-05"), observation("c", "2026-06-29")],
      [],
      new Date("2026-07-05T12:00:00Z"),
    );
    expect(jobs).toContainEqual({ type: "WEEKLY", periodStart: "2026-06-01", periodEnd: "2026-06-07" });
    expect(jobs).toContainEqual({ type: "MONTHLY", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
    expect(jobs.some((job) => job.periodStart === "2026-06-29" && job.type === "WEEKLY")).toBe(false);
  });

  it("creates only the observed closed weeks, so one observation becomes an incomplete candidate", () => {
    const jobs = dueAcademicReports(
      [observation("a", "2026-06-02"), observation("b", "2026-06-17")],
      [],
      new Date("2026-07-05T12:00:00Z"),
    );
    expect(jobs.some((job) => job.type === "WEEKLY" && job.periodStart === "2026-06-08")).toBe(false);
    expect(jobs.some((job) => job.type === "WEEKLY" && job.periodStart === "2026-06-01")).toBe(true);
    expect(jobs.some((job) => job.type === "WEEKLY" && job.periodStart === "2026-06-15")).toBe(true);
    expect(jobs.some((job) => job.type === "MONTHLY" && job.periodStart === "2026-06-01")).toBe(true);
  });

  it("requires verified, sourced calendar periods and never uses after-end data", () => {
    const calendar: Calendar[] = [
      { year: "2025/26", code: "S1", name: "Semester", start: "2026-01-01", end: "2026-01-31", cohort: 18, verified: true, source: "official reference" },
      { year: "2025/26", code: "S2", name: "Unverified", start: "2026-02-01", end: "2026-02-28", cohort: 18, verified: false },
      { year: "2025/26", code: "YEAR", name: "Missing source", start: "2025-09-01", end: "2026-05-31", cohort: 18, verified: true, source: " " },
    ];
    const jobs = dueAcademicReports(
      [observation("a", "2026-01-05"), observation("b", "2026-01-20"), observation("c", "2026-02-05")],
      calendar,
      new Date("2026-06-02T12:00:00Z"),
    );
    expect(jobs).toContainEqual({ type: "SEMESTER", periodStart: "2026-01-01", periodEnd: "2026-01-31", cohort: 18, calendarYear: "2025/26", calendarCode: "S1" });
    expect(jobs.some((job) => job.type === "SEMESTER" && job.calendarCode === "S2")).toBe(false);
    expect(jobs.some((job) => job.type === "ACADEMIC_YEAR")).toBe(false);
  });

  it("skips only a completed report pinned to identical snapshots and template version", () => {
    const job = { type: "WEEKLY" as const, periodStart: "2026-06-01", periodEnd: "2026-06-07" };
    const observations = [observation("first", "2026-06-02"), observation("last", "2026-06-05")];
    const report = {
      id: "00000000-0000-4000-8000-000000000001", generatedAt: new Date("2026-06-08T00:00:00Z"),
      type: "WEEKLY", periodStart: new Date("2026-06-01T00:00:00Z"), periodEnd: new Date("2026-06-07T00:00:00Z"),
      cohort: null, scope: "CNTT-K15-K20", scopeVersion: "CNTT-K15-K20-v1", revision: 1,
      periodState: "CLOSED", supersedesReportId: null, inputHash: "0".repeat(64), status: "FINALIZED",
      checksum: "0".repeat(64), filename: "report.xlsx", sizeBytes: 100,
      metadata: { calendar: null, calendarVersion: null, templateVersion: "2.1.1", metricCalculationVersion: "2.1", snapshotIds: ["first", "last"], snapshotContentHashes: ["first".padEnd(64, "0"), "last".padEnd(64, "0")] },
    } as Parameters<typeof isCurrentPinnedReport>[0];
    const now = new Date("2026-06-20T12:00:00Z");
    expect(isCurrentPinnedReport(report, job, observations, [], now)).toBe(true);
    expect(isCurrentPinnedReport({ ...report, metadata: { ...report.metadata as object, templateVersion: "old" } }, job, observations, [], now)).toBe(false);
    expect(isCurrentPinnedReport({ ...report, metadata: { ...report.metadata as object, snapshotIds: ["first", "other"] } }, job, observations, [], now)).toBe(false);
    expect(isCurrentPinnedReport({ ...report, status: "SUPERSEDED" }, job, observations, [], now)).toBe(false);
  });

  it("enqueues an existing zero-snapshot DRAFT for close exactly once, without inventing empty periods", () => {
    const job = { type: "WEEKLY" as const, periodStart: "2026-06-01", periodEnd: "2026-06-07" };
    const report = {
      id: "00000000-0000-4000-8000-000000000001", generatedAt: new Date("2026-06-08T00:00:00Z"),
      type: "WEEKLY", periodStart: new Date("2026-06-01T00:00:00Z"), periodEnd: new Date("2026-06-07T00:00:00Z"),
      cohort: null, scope: "CNTT-K15-K20", scopeVersion: "CNTT-K15-K20-v1", revision: 1,
      periodState: "OPEN", supersedesReportId: null, inputHash: "0".repeat(64), status: "DRAFT",
      checksum: null, filename: null, sizeBytes: null,
      metadata: { calendar: null, calendarVersion: null, templateVersion: "2.1.1", metricCalculationVersion: "", snapshotIds: [], snapshotContentHashes: [] },
    } as Parameters<typeof isCurrentPinnedReport>[0];
    const now = new Date("2026-06-20T12:00:00Z");
    expect(dueAcademicReports([], [], now)).toEqual([]);
    expect(closingDraftJobs([{
      reportId: report.id,
      reportType: report.type,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      cohort: report.cohort,
      metadata: report.metadata,
    }], now)).toEqual([job]);
    expect(isCurrentPinnedReport(report, job, [], [], now)).toBe(false);
  });

  it("checks the exact academic-calendar version and never treats a superseded rollback pin as current", () => {
    const calendar: Calendar = {
      year: "2025/26", code: "S1", name: "Semester", start: "2026-01-01", end: "2026-01-31",
      cohort: 18, verified: true, source: "signed academic circular",
    };
    const job = { type: "SEMESTER" as const, periodStart: calendar.start, periodEnd: calendar.end,
      cohort: 18, calendarYear: calendar.year, calendarCode: calendar.code };
    const observations = [observation("first", "2026-01-05"), observation("last", "2026-01-20")];
    const stableCalendar = JSON.stringify(Object.fromEntries(Object.entries(calendar).sort(([a], [b]) => a.localeCompare(b))));
    const calendarVersion = createHash("sha256").update(stableCalendar).digest("hex");
    const base = {
      id: "00000000-0000-4000-8000-000000000002", generatedAt: new Date("2026-02-01T00:00:00Z"),
      type: "SEMESTER", periodStart: new Date("2026-01-01T00:00:00Z"), periodEnd: new Date("2026-01-31T00:00:00Z"),
      cohort: 18, scope: "CNTT-K15-K20", scopeVersion: "CNTT-K15-K20-v1", revision: 1,
      periodState: "CLOSED", supersedesReportId: null, inputHash: "0".repeat(64), status: "FINALIZED",
      checksum: "0".repeat(64), filename: "report.xlsx", sizeBytes: 100,
    };
    const metadata = {
      calendarStatus: "VERIFIED", calendar, calendarVersion, templateVersion: "2.1.1",
      metricCalculationVersion: "2.1", snapshotIds: ["first", "last"],
      snapshotContentHashes: ["first".padEnd(64, "0"), "last".padEnd(64, "0")],
    };
    const now = new Date("2026-06-20T12:00:00Z");
    const report = { ...base, metadata } as Parameters<typeof isCurrentPinnedReport>[0];
    expect(isCurrentPinnedReport(report, job, observations, [calendar], now)).toBe(true);
    expect(isCurrentPinnedReport({ ...report, metadata: { ...metadata, calendarVersion: "old-config-version" } }, job, observations, [calendar], now)).toBe(false);
    expect(isCurrentPinnedReport({ ...report, status: "SUPERSEDED" }, job, observations, [calendar], now)).toBe(false);
  });
});
