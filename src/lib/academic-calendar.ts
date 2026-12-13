import type { Calendar, Mode, Observation } from "./academic-periods";
import { day, validDate } from "./academic-periods";

export type CalendarIssue = { code: string; index?: number };
export type CalendarValidation = {
  entries: Calendar[];
  issues: CalendarIssue[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseEntry(value: unknown): Calendar | null {
  if (!isRecord(value)) return null;
  if (Object.keys(value).some((key) => !["year", "code", "name", "start", "end", "cohort", "verified", "source"].includes(key))) return null;
  const { year, code, name, start, end, cohort, verified, source } = value;
  if (
    typeof year !== "string" || !year.trim() || year.length > 32 ||
    typeof code !== "string" || !code.trim() || code.length > 32 ||
    typeof name !== "string" || !name.trim() || name.length > 90 ||
    typeof start !== "string" || !validDate(start) ||
    typeof end !== "string" || !validDate(end) || end < start ||
    !(cohort === null || (Number.isInteger(cohort) && Number(cohort) >= 15 && Number(cohort) <= 20)) ||
    typeof verified !== "boolean" ||
    !(source === undefined || typeof source === "string") ||
    (typeof source === "string" && source.trim().length > 200) ||
    (verified && !(typeof source === "string" && source.trim()))
  ) return null;
  return {
    year: year.trim(), code: code.trim(), name: name.trim(), start, end,
    cohort: cohort as number | null, verified,
    ...(typeof source === "string" && source.trim() ? { source: source.trim() } : {}),
  };
}

const calendarKind = (entry: Calendar) => entry.code === "YEAR" ? "YEAR" : "SEMESTER";
const scopesOverlap = (a: Calendar, b: Calendar) => a.cohort === null || b.cohort === null || a.cohort === b.cohort;

/** Parse server-owned calendar input without letting a bad calendar block ordinary periods. */
export function parseAcademicCalendar(source?: string | null): CalendarValidation {
  if (!source?.trim()) return { entries: [], issues: [] };
  let raw: unknown;
  try { raw = JSON.parse(source); }
  catch { return { entries: [], issues: [{ code: "invalid_json" }] }; }
  if (!Array.isArray(raw)) return { entries: [], issues: [{ code: "not_array" }] };
  if (raw.length > 200) return { entries: [], issues: [{ code: "too_many_entries" }] };

  const issues: CalendarIssue[] = [];
  const candidates: Calendar[] = [];
  raw.forEach((value, index) => {
    const entry = parseEntry(value);
    if (!entry) issues.push({ code: "invalid_entry", index });
    else candidates.push(entry);
  });

  const rejected = new Set<number>();
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i], b = candidates[j];
      if (a.year === b.year && a.code === b.code && a.cohort === b.cohort) {
        rejected.add(i); rejected.add(j);
        issues.push({ code: "duplicate_period", index: j });
      } else if (
        calendarKind(a) === calendarKind(b) && scopesOverlap(a, b) &&
        a.start <= b.end && b.start <= a.end
      ) {
        rejected.add(i); rejected.add(j);
        issues.push({ code: "overlapping_periods", index: j });
      }
    }
  }
  return { entries: candidates.filter((_, index) => !rejected.has(index)), issues };
}

/** Do not merge a cohort's calendar with a faculty-wide calendar implicitly. */
export function selectCalendar(
  entries: Calendar[], mode: Mode, cohort: number | null, term: string | null, prior: boolean,
): Calendar[] {
  if (mode !== "SEMESTER" && mode !== "ACADEMIC_YEAR") return [];
  if (!term) return [];
  const kind = mode === "ACADEMIC_YEAR" ? "YEAR" : "SEMESTER";
  const available = entries
    .filter((entry) => entry.cohort === cohort && calendarKind(entry) === kind)
    .sort((a, b) => a.start.localeCompare(b.start));
  const index = available.findIndex((entry) => `${entry.year}/${entry.code}` === term);
  if (index < 0 || (prior && index === 0)) throw new Error("calendar_term");
  const selected = available.slice(prior ? index - 1 : index, index + 1);
  if (selected.length === 2 && selected[0].end >= selected[1].start) throw new Error("calendar_overlap");
  return selected;
}

/** Find the configured period containing today; never infer one from another cohort. */
export function currentCalendar(entries: Calendar[], mode: Mode, cohort: number | null, today: string): Calendar | null {
  const kind = mode === "ACADEMIC_YEAR" ? "YEAR" : mode === "SEMESTER" ? "SEMESTER" : null;
  if (!kind || !validDate(today)) return null;
  return entries.find((entry) => entry.cohort === cohort && calendarKind(entry) === kind && entry.start <= today && entry.end >= today) ?? null;
}

export function canFinalizeCalendar(mode: Mode, selected: Calendar[]): boolean {
  return (mode !== "SEMESTER" && mode !== "ACADEMIC_YEAR") ||
    (selected.length > 0 && selected.every((entry) => entry.verified && !!entry.source?.trim()));
}

const ordinal = (value: string) => {
  const [year, month, date] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, date) / 86_400_000;
};

/** Snapshot coverage relative to configured inclusive calendar boundaries, using HCMC dates. */
export function calendarBoundaryCoverage(entry: Calendar, observations: Observation[]) {
  const inScope = observations
    .filter((observation) => {
      const localDate = day(observation.at);
      return localDate >= entry.start && localDate <= entry.end;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const first = inScope[0] ?? null;
  const last = inScope.at(-1) ?? null;
  const firstDate = first ? day(first.at) : null;
  const lastDate = last ? day(last.at) : null;
  return {
    scheduledStart: entry.start,
    scheduledEnd: entry.end,
    actualFirstSnapshot: firstDate,
    actualLastSnapshot: lastDate,
    startOffsetDays: firstDate ? ordinal(firstDate) - ordinal(entry.start) : null,
    endOffsetDays: lastDate ? ordinal(lastDate) - ordinal(entry.end) : null,
  };
}
