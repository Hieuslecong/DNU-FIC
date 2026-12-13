import { createHash } from "node:crypto";
import { day, week, type Calendar, type Observation } from "@/lib/academic-periods";
import { listObservations } from "@/lib/essoft-history";
import { prisma } from "@/lib/prisma";
import {
  generateAcademicReport,
  listReports,
  REPORT_SCOPE_VERSION,
  REPORT_TEMPLATE_VERSION,
} from "@/lib/report-archive";
import { SUMMARY_SCOPE } from "@/lib/essoft-summary";
import { parseAcademicCalendar } from "@/lib/academic-calendar";

export type ScheduledReport = {
  type: "WEEKLY" | "MONTHLY" | "SEMESTER" | "ACADEMIC_YEAR";
  periodStart: string;
  periodEnd: string;
  cohort?: number | null;
  calendarYear?: string;
  calendarCode?: string;
};

const dateAtUtc = (date: string) => new Date(`${date}T00:00:00.000Z`);
const plusDays = (date: string, days: number) => {
  const value = dateAtUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
const nextMonth = (date: string) => {
  const value = dateAtUtc(firstOfMonth(date));
  value.setUTCMonth(value.getUTCMonth() + 1);
  return value.toISOString().slice(0, 10);
};
const lastOfMonth = (date: string) => plusDays(nextMonth(date), -1);
const verified = (calendar: Calendar) => calendar.verified && !!calendar.source?.trim();
const MAX_REPORTS_PER_PASS = 1000;
const MAX_REPORT_CATALOG_PAGES = 30;

type ListedReport = Awaited<ReturnType<typeof listReports>>["reports"][number];

function sourceObservations(job: ScheduledReport, observations: Observation[], now: Date) {
  const inPeriod = observations
    .filter((item) => Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) <= now.getTime())
    .filter((item) => {
      const date = day(item.at);
      return date >= job.periodStart && date <= job.periodEnd;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
  const first = inPeriod[0];
  const last = inPeriod.at(-1);
  return [...new Map([first, last].filter((item): item is Observation => !!item).map((item) => [item.id, item])).values()];
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function sameStrings(value: unknown, expected: string[]): boolean {
  return Array.isArray(value) && value.length === expected.length &&
    value.every((item, index) => item === expected[index]);
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function calendarMatches(metadata: Record<string, unknown>, job: ScheduledReport, calendars: Calendar[]) {
  if (job.type !== "SEMESTER" && job.type !== "ACADEMIC_YEAR") {
    return metadata.calendarVersion === null && metadata.calendar === null;
  }
  const expected = calendars.find((calendar) => calendar.year === job.calendarYear &&
    calendar.code === job.calendarCode && calendar.cohort === (job.cohort ?? null) &&
    calendar.start === job.periodStart && calendar.end === job.periodEnd && verified(calendar));
  const actual = object(metadata.calendar);
  return !!expected && metadata.calendarStatus === "VERIFIED" && !!actual &&
    metadata.calendarVersion === digest(canonical(expected)) &&
    actual.year === expected.year && actual.code === expected.code &&
    actual.cohort === expected.cohort && actual.start === expected.start &&
    actual.end === expected.end && actual.source === expected.source && actual.verified === true;
}

/** True only when this report is already pinned to this exact source/template. */
export function isCurrentPinnedReport(
  report: ListedReport,
  job: ScheduledReport,
  observations: Observation[],
  calendars: Calendar[],
  now = new Date(),
): boolean {
  if (report.status !== "FINALIZED" && report.status !== "INCOMPLETE") return false;
  const start = report.periodStart instanceof Date ? report.periodStart.toISOString().slice(0, 10) : String(report.periodStart).slice(0, 10);
  const end = report.periodEnd instanceof Date ? report.periodEnd.toISOString().slice(0, 10) : String(report.periodEnd).slice(0, 10);
  if (report.type !== job.type || start !== job.periodStart || end !== job.periodEnd ||
      report.cohort !== (job.cohort ?? null) || report.scope !== SUMMARY_SCOPE ||
      report.scopeVersion !== REPORT_SCOPE_VERSION) return false;
  const selected = sourceObservations(job, observations, now);
  const metadata = object(report.metadata);
  if (!metadata || !calendarMatches(metadata, job, calendars) ||
      metadata.templateVersion !== REPORT_TEMPLATE_VERSION ||
      metadata.metricCalculationVersion !== [...new Set(selected.map((item) => item.version))].sort().join(",") ||
      !sameStrings(metadata.snapshotIds, selected.map((item) => item.id)) ||
      !sameStrings(metadata.snapshotContentHashes, selected.map((item) => item.contentHash))) return false;
  return true;
}

type ClosingDraftRow = {
  reportId: string;
  reportType: string;
  periodStart: Date | string;
  periodEnd: Date | string;
  cohort: number | null;
  metadata: unknown;
};

function isoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

/** Convert stale open drafts (even zero-snapshot drafts) into close-period work. */
export function closingDraftJobs(rows: ClosingDraftRow[], now = new Date()): ScheduledReport[] {
  const today = day(now.toISOString());
  const result = new Map<string, ScheduledReport>();
  for (const row of rows) {
    if (!(["WEEKLY", "MONTHLY", "SEMESTER", "ACADEMIC_YEAR"] as const).includes(row.reportType as ScheduledReport["type"])) continue;
    const periodStart = isoDate(row.periodStart);
    const periodEnd = isoDate(row.periodEnd);
    if (periodEnd >= today || periodStart > periodEnd) continue;
    const type = row.reportType as ScheduledReport["type"];
    const metadata = object(row.metadata);
    const calendar = object(metadata?.calendar);
    const job: ScheduledReport = {
      type, periodStart, periodEnd,
      ...(row.cohort === null ? {} : { cohort: row.cohort }),
      ...(typeof calendar?.year === "string" ? { calendarYear: calendar.year } : {}),
      ...(typeof calendar?.code === "string" ? { calendarCode: calendar.code } : {}),
    };
    const key = jobPeriodKey(job);
    const existing = result.get(key);
    if (!existing || job.calendarYear && job.calendarCode) result.set(key, job);
  }
  return [...result.values()];
}

export async function listClosingDraftRows(now: Date): Promise<ClosingDraftRow[]> {
  const today = day(now.toISOString());
  const earliest = plusDays(today, -3653);
  return prisma.$queryRaw<ClosingDraftRow[]>`
    SELECT a."report_id" AS "reportId", a."report_type" AS "reportType", a."period_start" AS "periodStart",
           a."period_end" AS "periodEnd", a."cohort", r."metadata"
      FROM "essoft_academic_report_archive" a
      JOIN "essoft_academic_reports" r ON r."id" = a."report_id"
     WHERE a."scope" = ${SUMMARY_SCOPE}
       AND a."scope_version" = ${REPORT_SCOPE_VERSION}
       AND a."report_type" IN ('WEEKLY','MONTHLY','SEMESTER','ACADEMIC_YEAR')
       AND a."period_start" >= ${dateAtUtc(earliest)}::date
       AND a."period_end" < ${dateAtUtc(today)}::date
       AND EXISTS (SELECT 1 FROM "essoft_academic_report_events" e WHERE e."report_id"=a."report_id" AND e."status"='DRAFT')
       AND NOT EXISTS (SELECT 1 FROM "essoft_academic_report_events" e WHERE e."report_id"=a."report_id" AND e."status" IN ('INCOMPLETE','FINALIZED'))
       AND NOT EXISTS (SELECT 1 FROM "essoft_academic_report_archive" newer WHERE newer."series_key"=a."series_key" AND newer."revision">a."revision")
     ORDER BY a."period_end", a."period_start", a."report_id"
     LIMIT ${MAX_REPORTS_PER_PASS}
  `;
}

async function listPinnedReports(jobs: ScheduledReport[]): Promise<ListedReport[]> {
  const groups = new Map<string, { type: ScheduledReport["type"]; year: string }>();
  for (const job of jobs) groups.set(`${job.type}|${job.periodStart.slice(0, 4)}`, {
    type: job.type,
    year: job.periodStart.slice(0, 4),
  });
  const reports: ListedReport[] = [];
  for (const { type, year } of groups.values()) {
    let cursor: string | undefined;
    for (let page = 0; page < MAX_REPORT_CATALOG_PAGES; page += 1) {
      const result = await listReports({ type, scope: SUMMARY_SCOPE, year, limit: 100, cursor });
      reports.push(...result.reports);
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
      if (page === MAX_REPORT_CATALOG_PAGES - 1) throw new Error("report_catalog_bound");
    }
  }
  return reports;
}

function listedPeriodKey(report: ListedReport): string {
  const start = report.periodStart instanceof Date ? report.periodStart.toISOString().slice(0, 10) : String(report.periodStart).slice(0, 10);
  const end = report.periodEnd instanceof Date ? report.periodEnd.toISOString().slice(0, 10) : String(report.periodEnd).slice(0, 10);
  return `${report.type}|${start}|${end}|${report.cohort ?? "all"}`;
}

function jobPeriodKey(job: ScheduledReport): string {
  return `${job.type}|${job.periodStart}|${job.periodEnd}|${job.cohort ?? "all"}`;
}

/**
 * Build deterministic, closed report periods only from stored observations.
 * The 10-year bound is a safety limit for pathological histories; normal
 * retention up to five years remains fully covered by the 1,000-job cap.
 */
export function dueAcademicReports(
  observations: Observation[],
  calendars: Calendar[],
  now = new Date(),
): ScheduledReport[] {
  const today = day(now.toISOString());
  const earliestAllowed = plusDays(today, -3653);
  const valid = observations
    .filter((item) => Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) <= now.getTime())
    .map((item) => ({ observation: item, date: day(item.at) }))
    .filter((item) => item.date >= earliestAllowed && item.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.observation.id.localeCompare(b.observation.id));
  const jobs: ScheduledReport[] = [];
  const addIfObserved = (job: ScheduledReport) => {
    if (job.periodEnd >= today) return;
    const count = valid.filter((item) => item.date >= job.periodStart && item.date <= job.periodEnd).length;
    if (count >= 1) jobs.push(job);
  };

  if (valid.length) {
    const firstDate = valid[0].date;
    for (let start = week(firstDate); ; start = plusDays(start, 7)) {
      const end = plusDays(start, 6);
      if (end >= today) break;
      addIfObserved({ type: "WEEKLY", periodStart: start, periodEnd: end });
    }
    for (let start = firstOfMonth(firstDate); ; start = nextMonth(start)) {
      const end = lastOfMonth(start);
      if (end >= today) break;
      addIfObserved({ type: "MONTHLY", periodStart: start, periodEnd: end });
    }
  }

  if (calendars.length) {
    for (const calendar of calendars) {
      if (!verified(calendar) || calendar.end >= today || calendar.start < earliestAllowed) continue;
      addIfObserved({
        type: calendar.code === "YEAR" ? "ACADEMIC_YEAR" : "SEMESTER",
        periodStart: calendar.start,
        periodEnd: calendar.end,
        cohort: calendar.cohort,
        calendarYear: calendar.year,
        calendarCode: calendar.code,
      });
    }
  }

  return jobs
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd) || a.type.localeCompare(b.type) || (a.cohort ?? 0) - (b.cohort ?? 0))
    .slice(0, MAX_REPORTS_PER_PASS);
}

/**
 * Catch up closed periods from immutable stored observations. Report creation
 * is idempotent at the archive's series/input-hash boundary, not a new timer.
 */
export async function runDueAcademicReports(now = new Date()) {
  const observations = await listObservations();
  const calendar = parseAcademicCalendar(process.env.ESSOFT_ACADEMIC_CALENDAR);
  const calendars = calendar.issues.length ? [] : calendar.entries;
  const existingDrafts = closingDraftJobs(await listClosingDraftRows(now), now);
  const combined = new Map<string, ScheduledReport>();
  for (const job of existingDrafts) combined.set(jobPeriodKey(job), job);
  for (const job of dueAcademicReports(observations, calendars, now)) {
    const key = jobPeriodKey(job);
    if (!combined.has(key)) combined.set(key, job);
  }
  const due = [...combined.values()].sort((a, b) =>
    a.periodEnd.localeCompare(b.periodEnd) || a.type.localeCompare(b.type) || (a.cohort ?? 0) - (b.cohort ?? 0),
  ).slice(0, MAX_REPORTS_PER_PASS);
  const pinned = await listPinnedReports(due);
  const byPeriod = new Map<string, ListedReport[]>();
  for (const report of pinned) {
    const key = listedPeriodKey(report);
    byPeriod.set(key, [...(byPeriod.get(key) ?? []), report]);
  }
  const jobs = due.filter((job) => !(byPeriod.get(jobPeriodKey(job)) ?? []).some((report) =>
    isCurrentPinnedReport(report, job, observations, calendars, now),
  ));
  const counts = { checked: due.length, skippedPinned: due.length - jobs.length, finalized: 0, draft: 0, incomplete: 0, conflict: 0, failed: 0 };
  for (const job of jobs.slice(0, MAX_REPORTS_PER_PASS)) {
    try {
      const result = await generateAcademicReport(job);
      if (result.status === "FINALIZED") counts.finalized += 1;
      else if (result.status === "SUPERSEDED") counts.conflict += 1;
      else if (result.status === "DRAFT") counts.draft += 1;
      else counts.incomplete += 1;
    } catch (error) {
      if (error instanceof Error && error.message === "report_input_superseded") counts.conflict += 1;
      else counts.failed += 1;
    }
  }
  return counts;
}
