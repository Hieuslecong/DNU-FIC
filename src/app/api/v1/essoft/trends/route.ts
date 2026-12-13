import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth";
import { canRead } from "@/lib/essoft";
import { summaryPublishEnabled } from "@/lib/essoft-summary";
import {
  listObservations,
  loadObservations,
  listAttempts,
} from "@/lib/essoft-history";
import { invalidPeriods, rows } from "@/lib/academic";
import {
  keys,
  day,
  validDate,
  windows,
  modes,
  month,
  week,
  shift,
  type Mode,
  type Calendar,
  type ComparisonPreset,
  presetRange,
} from "@/lib/academic-periods";
import {
  calendarBoundaryCoverage,
  canFinalizeCalendar,
  currentCalendar,
  parseAcademicCalendar,
  selectCalendar,
} from "@/lib/academic-calendar";
const request = z
  .object({
    ids: z.array(z.string().length(64).nullable()).max(93),
    classes: z.array(z.number().int().positive()).min(1).max(500),
    metric: z.enum(keys),
  })
  .strict();
const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => new NextResponse(null, { status, headers });
async function serve(req: NextRequest, save: boolean) {
  try {
    const auth = await getAuthContext(req);
    if (!auth) return fail(401);
    if (
      !summaryPublishEnabled() ||
      !canRead(auth) ||
      auth.user.id !== process.env.ESSOFT_ACADEMIC_READER_ID?.trim()
    )
      return fail(403);
    if (
      save &&
      (req.headers.get("sec-fetch-site") === "cross-site" ||
        req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
        req.headers.get("x-academic-report") !== "1")
    )
      return fail(403);
    let body: unknown;
    if (save) {
      const reader = req.body?.getReader();
      if (!reader) return fail(400);
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 16384) {
          await reader.cancel();
          return fail(413);
        }
        chunks.push(value);
      }
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return fail(400);
      }
    }
    const q = req.nextUrl.searchParams;
    if (!save && q.has("report")) return await reproduce(q.get("report")!);
    if (q.has("cohort") && !/^(1[5-9]|20)$/.test(q.get("cohort")!))
      return fail(400);
    const mode = (q.get("period") || "MONTHLY") as Mode;
    if (!Object.hasOwn(modes, mode)) return fail(400);
    const preset = q.get("preset") as ComparisonPreset | null;
    const presetModes: Partial<Record<ComparisonPreset, Mode>> = {
      THIS_WEEK: "WEEKLY",
      LAST_COMPLETE_WEEK: "WEEKLY",
      THIS_MONTH: "MONTHLY",
      LAST_COMPLETE_MONTH: "MONTHLY",
      MONTH_TO_DATE: "CUSTOM_RANGE",
      SEMESTER_TO_DATE: "SEMESTER",
      PRIOR_SEMESTER: "SEMESTER",
    };
    if (preset && (!Object.hasOwn(presetModes, preset) || presetModes[preset] !== mode)) return fail(400);
    const calendarConfig = parseAcademicCalendar(process.env.ESSOFT_ACADEMIC_CALENDAR);
    const calendar = calendarConfig.entries;
    const cohort = Number(q.get("cohort")) || null;
    const available = calendar
      .filter(
        (c) =>
          c.cohort === cohort &&
          (mode === "ACADEMIC_YEAR" ? c.code === "YEAR" : c.code !== "YEAR"),
      )
      .sort((a, b) => a.start.localeCompare(b.start));
    const generated = new Date().toISOString(),
      today = day(generated);
    let selected: Calendar[] = [];
    if ((mode === "SEMESTER" || mode === "ACADEMIC_YEAR") && q.get("term")) {
      try {
        selected = selectCalendar(calendar, mode, cohort, q.get("term"), q.get("prior") === "1");
      } catch {
        return fail(400);
      }
    }
    const current = (mode === "SEMESTER" || mode === "ACADEMIC_YEAR")
      ? currentCalendar(available, mode, cohort, today)
      : null;
    if (
      !q.get("term") &&
      current &&
      !q.has("from") &&
      !q.has("to") &&
      (!preset || preset === "SEMESTER_TO_DATE")
    ) selected = [current];
    let priorTerm: Calendar | null = null;
    if (current) {
      const currentIndex = available.findIndex((entry) => entry === current);
      priorTerm = currentIndex > 0 ? available[currentIndex - 1] : null;
    } else {
      priorTerm = [...available].reverse().find((entry) => entry.end < today) ?? null;
    }
    if (preset === "PRIOR_SEMESTER") {
      if (q.get("term") || !priorTerm) return fail(400);
      selected = [priorTerm];
    }
    if (preset === "SEMESTER_TO_DATE" && (q.get("term") || !current)) return fail(400);
    const catalog = (await listObservations()).filter(
      (o) => Date.parse(o.at) <= Date.parse(generated),
    );
    if (!catalog.length) return fail(404);
    const range = preset
      ? presetRange(
          preset,
          today,
          (preset === "SEMESTER_TO_DATE" ? current : undefined) ?? undefined,
          (preset === "PRIOR_SEMESTER" ? priorTerm : undefined) ?? undefined,
        )
      : null;
    if (preset && !range) return fail(400);
    const end = range?.end || q.get("to") || today;
    if (!validDate(end) || end > today) return fail(400);
    const start =
      range?.start || q.get("from") ||
      (mode === "MONTHLY"
        ? month(end, -5)
        : mode === "WEEKLY"
          ? shift(week(end), -49)
          : shift(end, -13));
    let periods;
    try {
      periods = windows(
        catalog,
        mode,
        start,
        end,
        today,
        selected,
        q.get("a") || "",
        q.get("b") || "",
      );
    } catch {
      return fail(400);
    }
    const ids = periods.map((p) => p.obs?.id ?? null);
    const requiresOfficialCalendar = mode === "SEMESTER" || mode === "ACADEMIC_YEAR";
    const officialCalendarVerified =
      requiresOfficialCalendar && calendarConfig.issues.length === 0 && canFinalizeCalendar(mode, selected);
    const calendarStatus = !requiresOfficialCalendar
      ? mode === "CUSTOM_RANGE" ? "UNVERIFIED" : "NOT_REQUIRED"
      : calendarConfig.issues.length
        ? "INVALID"
        : officialCalendarVerified ? "VERIFIED" : "UNVERIFIED";
    const calendarBoundaries = selected.map((entry) => ({
      year: entry.year,
      code: entry.code,
      cohort: entry.cohort,
      verified: entry.verified,
      ...calendarBoundaryCoverage(entry, catalog),
    }));
    const data = new Map(
      (
        await loadObservations([
          ...new Set(ids.filter((s): s is string => s !== null)),
        ])
      ).map((x) => [x.id, x.summary]),
    );
    const points = periods.map((p) => {
      const s = p.obs ? data.get(p.obs.id) : undefined;
      if (p.obs && !s) throw Error("missing");
      return {
        ...p,
        rows: s ? rows(s).filter((r) => !cohort || r.cohort === cohort) : [],
        invalid: s ? invalidPeriods(s) : null,
      };
    });
    if (save) {
      if (Number(req.headers.get("content-length") || 0) > 16384)
        return fail(413);
      const input = request.safeParse(body);
      if (!input.success) return fail(400);
      const params = input.data;
      const allowed = new Set(points.flatMap((p) => p.rows.map((r) => r.id)));
      if (
        !params.classes.every((c) => allowed.has(c)) ||
        new Set(params.classes).size !== params.classes.length
      )
        return fail(400);
      if (JSON.stringify(params.ids) !== JSON.stringify(ids)) return fail(409);
      const id = randomUUID();
      const metadata = JSON.parse(
        JSON.stringify({
          template: "2.1",
          mode,
          preset,
          calendar: selected,
          calendarStatus,
          officialCalendarVerified,
          calendarBoundaries,
          metric: params.metric,
          classes: params.classes,
          periods: points.map(({ rows: items, ...p }) => ({
            ...p,
            quality: items
              .filter(
                (r) =>
                  params.classes.includes(r.id) &&
                  (r.missing || r.mismatch || r.debt == null),
              )
              .map((r) => ({
                id: r.id,
                missing: r.missing,
                mismatch: r.mismatch,
                noGrades: r.debt == null,
              })),
          })),
        }),
      );
      await prisma.essoftAcademicReport.create({
        data: { id, generatedAt: new Date(generated), metadata },
      });
      return NextResponse.json({ id, generated }, { headers });
    }
    const attempts = (await listAttempts()).map(({ status, endedAt }) => ({
      status,
      endedAt,
    }));
    return NextResponse.json(
      {
        mode,
        points,
        catalog,
        calendar: available,
        calendarIssues: calendarConfig.issues,
        calendarStatus,
        officialCalendarVerified,
        calendarBoundaries,
        attempts,
        generated,
      },
      { headers },
    );
  } catch {
    return fail(503);
  }
}
export function GET(req: NextRequest) {
  return serve(req, false);
}
export function POST(req: NextRequest) {
  return serve(req, true);
}

// Reproduce an approved export from its frozen membership and observations.
// Do not reselect periods against today's catalogue or calendar.
async function reproduce(id: string) {
  if (!z.string().uuid().safeParse(id).success) return fail(400);
  const report = await prisma.essoftAcademicReport.findUnique({
    where: { id },
  });
  if (!report) return fail(404);
  const schema = z
    .object({
      template: z.literal("2.1"),
      mode: z.string().refine((m) => Object.hasOwn(modes, m)),
      classes: z.array(z.number().int()).max(500),
      metric: z.enum(keys),
      periods: z
        .array(
          z.object({
            label: z.string(),
            start: z.string(),
            end: z.string(),
            open: z.boolean(),
            invalid: z.number().nullable(),
            obs: z
              .object({
                id: z.string().length(64),
                at: z.string(),
                imported: z.string(),
                contentHash: z.string(),
                schema: z.literal("2.0"),
                version: z.literal("2.0"),
                sourceUpdatedAt: z.string().nullable().optional(),
              })
              .nullable(),
          }),
        )
        .min(1)
        .max(93),
    })
    .safeParse(report.metadata);
  if (!schema.success) return fail(409);
  const saved = schema.data;
  const docs = new Map(
    (
      await loadObservations([
        ...new Set(saved.periods.flatMap((p) => (p.obs ? [p.obs.id] : []))),
      ])
    ).map((x) => [x.id, x.summary]),
  );
  const points = saved.periods.map((p) => {
    const doc = p.obs ? docs.get(p.obs.id) : undefined;
    if (p.obs && !doc) throw Error("unavailable observation");
    return {
      ...p,
      rows: doc ? rows(doc).filter((r) => saved.classes.includes(r.id)) : [],
    };
  });
  const { historyBook } = await import("@/lib/historical-excel");
  const file = await historyBook(
    points,
    saved.metric,
    { id, generated: report.generatedAt.toISOString() },
    saved.mode as Mode,
  );
  return new NextResponse(new Uint8Array(await file.xlsx.writeBuffer()), {
    headers: {
      ...headers,
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="DNU-FIC-' + id + '.xlsx"',
    },
  });
}
