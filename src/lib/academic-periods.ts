import { sum, metrics, type Row } from "./academic";
import type { calendarBoundaryCoverage } from "./academic-calendar";
export const modes = {
  DAILY: "Ngày",
  WEEKLY: "Tuần",
  MONTHLY: "Tháng",
  SEMESTER: "Học kỳ",
  ACADEMIC_YEAR: "Năm học",
  CUSTOM_RANGE: "Khoảng tùy chọn",
  SNAPSHOT_COMPARE: "Hai bản chụp",
};
export type Mode = keyof typeof modes;
export type Observation = {
  id: string;
  at: string;
  imported: string;
  contentHash: string;
  version: string;
  schema: string;
  sourceUpdatedAt?: string | null;
  status?: string;
  scope?: string;
  scopeVersion?: string;
  mappingVersion?: string;
  classCount?: number;
  sourceCoverage?: Readonly<Partial<Record<"qlsinhvien" | "nhapdiem" | "klgd", string>>>;
};
export type Point = {
  label: string;
  start: string;
  end: string;
  open: boolean;
  obs: Observation | null;
  rows: Row[];
  /** The unfiltered source membership, preserved by `scoped()` for integrity checks. */
  sourceRows?: Row[];
  invalid: number | null;
};
export type Calendar = {
  year: string;
  code: string;
  name: string;
  start: string;
  end: string;
  cohort: number | null;
  verified: boolean;
  source?: string;
};
export type CalendarBoundary = Pick<Calendar, "year" | "code" | "cohort" | "verified"> &
  ReturnType<typeof calendarBoundaryCoverage>;
export const keys = [
  "total",
  "active",
  "leave",
  "withdrawn",
  "graduated",
  "drop",
  "other",
  "repeat",
  "resit",
  "debt",
  "risk",
  "activeRate",
  "withdrawnRate",
  "graduatedRate",
] as const;
export type Key = (typeof keys)[number];
export const rate = (k: Key) => k.endsWith("Rate");
export const metric = (k: Key) =>
  metrics.find((m) => m.key === k.replace("Rate", ""))!;
export const label = (k: Key) => (rate(k) ? "Tỷ lệ " : "") + metric(k).label;
export const unit = (k: Key) => (rate(k) ? "%" : metric(k).unit);
/** Calendar date represented by an instant in the institution's fixed timezone. */
export const day = (iso: string) => {
  const instant = new Date(iso);
  if (!Number.isFinite(instant.getTime())) return "Invalid Date";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};
export const stamp = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : "N/A";
export function validDate(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  );
}
export function shift(s: string, days: number) {
  return new Date(Date.parse(s) + 86400000 * days).toISOString().slice(0, 10);
}
export function month(s: string, offset = 0) {
  const d = new Date(s);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 10);
}
export function week(s: string) {
  return shift(s, -((new Date(s).getUTCDay() + 6) % 7));
}
export type ComparisonPreset =
  | "THIS_WEEK"
  | "LAST_COMPLETE_WEEK"
  | "THIS_MONTH"
  | "LAST_COMPLETE_MONTH"
  | "MONTH_TO_DATE"
  | "SEMESTER_TO_DATE"
  | "PRIOR_SEMESTER";
export type DateRange = { start: string; end: string };
/**
 * Date bounds for the quick comparison presets. Week/month presets return the
 * two adjacent windows needed for an explicit A/B comparison. Semester bounds
 * are supplied by the caller so this helper never invents an official calendar.
 */
export function presetRange(
  preset: ComparisonPreset,
  today: string,
  semester?: Pick<Calendar, "start" | "end">,
  priorSemester?: Pick<Calendar, "start" | "end">,
): DateRange | null {
  if (!validDate(today)) throw Error("date");
  const monday = week(today);
  switch (preset) {
    case "THIS_WEEK":
      return { start: shift(monday, -7), end: today };
    case "LAST_COMPLETE_WEEK":
      return { start: shift(monday, -14), end: shift(monday, -1) };
    case "THIS_MONTH":
      return { start: month(today, -1), end: today };
    case "LAST_COMPLETE_MONTH":
      return { start: month(today, -2), end: shift(month(today), -1) };
    case "MONTH_TO_DATE":
      return { start: month(today), end: today };
    case "SEMESTER_TO_DATE":
      if (!semester || !validDate(semester.start) || !validDate(semester.end) || semester.end < semester.start || today < semester.start)
        return null;
      return { start: semester.start, end: today < semester.end ? today : semester.end };
    case "PRIOR_SEMESTER":
      if (!priorSemester || !validDate(priorSemester.start) || !validDate(priorSemester.end) || priorSemester.end < priorSemester.start)
        return null;
      return { start: priorSemester.start, end: priorSemester.end };
  }
}
export type Window = {
  label: string;
  start: string;
  end: string;
  open: boolean;
  obs: Observation | null;
};
export function windows(
  obs: Observation[],
  mode: Mode,
  start: string,
  end: string,
  today: string,
  calendar: Calendar[] = [],
  a = "",
  b = "",
): Window[] {
  if (!validDate(start) || !validDate(end) || end < start) throw Error("range");
  const valid = obs
    .filter((o) => Number.isFinite(Date.parse(o.at)) && day(o.at) <= today)
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const dated = valid.map((o) => ({ o, date: day(o.at) }));
  function select(
    lo: string,
    hi: string,
    label: string,
    first = false,
  ): Window {
    const within = dated.filter((x) => x.date >= lo && x.date <= hi);
    return {
      start: lo,
      end: hi,
      label,
      open: hi >= today,
      obs: (first ? within[0] : within.at(-1))?.o ?? null,
    };
  }
  if (mode === "SNAPSHOT_COMPARE") {
    const current = b ? valid.find((o) => o.id === b) : valid.at(-1);
    const prev = a
      ? valid.find((o) => o.id === a)
      : valid
          .filter((o) => current && Date.parse(o.at) < Date.parse(current.at))
          .at(-1);
    if (
      !current ||
      (a && !prev) ||
      (prev && Date.parse(prev.at) >= Date.parse(current.at))
    )
      throw Error("order");
    return [prev, current].map((o, i) => ({
      label: i ? "B" : "A",
      start: o ? day(o.at) : "",
      end: o ? day(o.at) : "",
      open: false,
      obs: o ?? null,
    }));
  }
  if (mode === "CUSTOM_RANGE")
    return [
      select(start, start, "Đầu khoảng", true),
      select(end, end, "Cuối khoảng"),
    ];
  if (mode === "SEMESTER" || mode === "ACADEMIC_YEAR") {
    const list = calendar.length
      ? calendar
      : [{ start, end, name: "Khoảng tự chọn", verified: false }];
    const result: Window[] = [];
    for (const c of list) {
      const title = c.name + (c.verified ? "" : " · chưa xác minh");
      if (!validDate(c.start) || !validDate(c.end) || c.end < c.start)
        throw Error("calendar");
      result.push(
        select(c.start, c.end, "Quan sát đầu · " + title, true),
        select(
          c.start,
          c.end,
          (c.end >= today ? "Hiện tại · " : "Cuối ") + title,
        ),
      );
    }
    return result;
  }
  const result: Window[] = [];
  for (let lo = start; lo <= end; ) {
    if (result.length >= 93) throw Error("limit");
    const next =
      mode === "MONTHLY"
        ? month(lo, 1)
        : mode === "WEEKLY"
          ? shift(week(lo), 7)
          : shift(lo, 1);
    const hi = next > end ? end : shift(next, -1);
    const short = (x: string) => x.split("-").reverse().join("/");
    result.push(
      select(
        lo,
        hi,
        mode === "MONTHLY"
          ? lo.slice(5, 7) + "/" + lo.slice(0, 4)
          : mode === "WEEKLY"
            ? short(lo) + " – " + short(hi)
            : short(lo),
      ),
    );
    lo = next;
  }
  return result;
}
export function value(rs: Row[], k: Key) {
  if (!rs.length) return null;
  // A sum must describe the entire supplied scope. `sum()` intentionally lets
  // callers inspect known partial values, so validate metric coverage here
  // before using it for trend points, rates, rankings or exported totals.
  const numerator = rate(k)
    ? k.replace("Rate", "") as "active" | "withdrawn" | "graduated"
    : k as Exclude<Key, `${string}Rate`>;
  const complete = rs.every((row) => {
    const amount = row[numerator];
    return typeof amount === "number" && Number.isFinite(amount) &&
      (!rate(k) || (typeof row.total === "number" && Number.isFinite(row.total)));
  });
  if (!complete) return null;
  const s = sum(rs);
  if (rate(k))
    return s.total
      ? (100 *
          s[k.replace("Rate", "") as "active" | "withdrawn" | "graduated"]) /
          s.total
      : null;
  return s[k as Exclude<Key, `${string}Rate`>];
}
export function comparison(a: Point, b: Point, k: Key) {
  const covered = (p: Point) => {
    const source = rate(k)
      ? k.replace("Rate", "") as "active" | "withdrawn" | "graduated"
      : null;
    return p.rows.filter((r) => {
      const fields = source ? [r.total, r[source]] : [value([r], k)];
      return fields.every((field) => typeof field === "number" && Number.isFinite(field));
    }).length;
  };
  const ca = covered(a),
    cb = covered(b);
  // Never surface partial aggregates as if they described the whole scope.
  const previous = ca === a.rows.length ? value(a.rows, k) : null;
  const current = cb === b.rows.length ? value(b.rows, k) : null;
  const membership = (p: Point) => p.sourceRows ?? p.rows;
  const identity = (rows: Row[]) =>
    JSON.stringify(
      rows
        .map(({ id, cohort, name }) => [id, cohort, name] as const)
        .sort((x, y) => x[0] - y[0]),
    );
  const sameOptional = (x: unknown, y: unknown) => {
    if (x === undefined || y === undefined) return x === y;
    if (typeof x === "object" && x !== null && typeof y === "object" && y !== null) {
      const left = Object.entries(x).sort(([a], [b]) => a.localeCompare(b));
      const right = Object.entries(y).sort(([a], [b]) => a.localeCompare(b));
      return JSON.stringify(left) === JSON.stringify(right);
    }
    return x === y;
  };
  const feeds = (p: Point) => p.obs?.sourceCoverage;
  const requiredSources = ["qlsinhvien", "nhapdiem", "klgd"] as const;
  let reason = "";
  if (!a.obs || !b.obs) reason = "Thiếu bản chụp";
  else if (a.obs.id === b.obs.id) reason = "Cùng bản chụp";
  else if (
    [a.obs.status, b.obs.status].some((status) => status !== undefined && !["ok", "unchanged"].includes(status))
  )
    reason = "Bản chụp không đầy đủ";
  else if (!sameOptional(a.obs.scope, b.obs.scope)) reason = "Khác phạm vi dữ liệu";
  else if (!sameOptional(a.obs.scopeVersion, b.obs.scopeVersion)) reason = "Khác phiên bản phạm vi";
  else if (!sameOptional(a.obs.mappingVersion, b.obs.mappingVersion)) reason = "Khác phiên bản ánh xạ";
  else if (!sameOptional(a.obs.classCount, b.obs.classCount)) reason = "Khác độ phủ lớp";
  else if (!sameOptional(feeds(a), feeds(b))) reason = "Khác độ phủ nguồn";
  else if (
    [feeds(a), feeds(b)].some(
      (coverage) => coverage !== undefined &&
        !requiredSources.every((source) => coverage[source] === "ok"),
    )
  )
    reason = "Nguồn dữ liệu chưa đầy đủ";
  else if (a.obs.schema !== b.obs.schema) reason = "Khác phiên bản dữ liệu";
  else if (a.obs.version !== b.obs.version) reason = "Khác công thức";
  else if (!membership(a).length || !membership(b).length) reason = "Khác phạm vi lớp";
  else if (
    [a, b].some((p) => {
      const ids = membership(p).map((row) => row.id);
      return new Set(ids).size !== ids.length;
    })
  ) reason = "Độ phủ lớp không hợp lệ";
  else if (identity(membership(a)) !== identity(membership(b))) reason = "Khác phạm vi lớp";
  else if (identity(a.rows) !== identity(b.rows)) reason = "Khác phạm vi lớp đã chọn";
  else if (ca !== a.rows.length || cb !== b.rows.length) reason = "Thiếu độ phủ";
  else if (previous == null || current == null) reason = "Thiếu chỉ số";
  const delta =
    reason || previous == null || current == null ? null : current - previous;
  return {
    previous,
    current,
    delta,
    relative: delta != null && previous ? (delta / previous) * 100 : null,
    pp: rate(k) ? delta : null,
    reason,
    coverage: ca + "/" + a.rows.length + " → " + cb + "/" + b.rows.length,
    versions: [a.obs?.version, b.obs?.version],
    timestamps: [a.obs?.at, b.obs?.at],
    sourceTimes: [a.obs?.sourceUpdatedAt, b.obs?.sourceUpdatedAt],
  };
}
export type Trend = {
  points: Point[];
  catalog: Observation[];
  calendar: Calendar[];
  calendarBoundaries: CalendarBoundary[];
  attempts: { status: string; endedAt: string }[];
  generated: string;
  mode: Mode;
};
export function scoped(points: Point[], accept: (r: Row) => boolean) {
  return points.map((p) => ({
    ...p,
    sourceRows: p.sourceRows ?? p.rows,
    rows: p.rows.filter(accept),
  }));
}
export function members(points: Point[]) {
  return Array.from(
    new Map(
      points.flatMap((p) => p.rows.map((r) => [r.id, r] as const)),
    ).values(),
  ).sort(
    (a, b) =>
      a.cohort - b.cohort ||
      a.name.localeCompare(b.name, "vi", { numeric: true }),
  );
}

export function reference(points: Point[], mode: Mode) {
  return points.at(
    (mode === "SEMESTER" || mode === "ACADEMIC_YEAR") && points.length === 4
      ? -3
      : -2,
  );
}
