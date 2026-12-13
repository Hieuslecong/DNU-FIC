import { z } from "zod";
import { canRead } from "@/lib/essoft";
import type { AuthContext } from "@/lib/auth";
import { SUMMARY_SCOPE } from "@/lib/essoft-summary";

/** Academic Archive currently exposes only the approved K15–K20 summary scope. */
export const ACADEMIC_REPORT_SCOPE = SUMMARY_SCOPE;
export const REPORT_TYPES = ["WEEKLY", "MONTHLY", "SEMESTER", "ACADEMIC_YEAR", "CUSTOM"] as const;
export type ArchiveReportType = (typeof REPORT_TYPES)[number];

export const reportIdSchema = z.string().uuid();
export const reportTypeSchema = z.enum(REPORT_TYPES);
const yearSchema = z.string().regex(/^\d{4}$/);

export type ArchiveQuery = {
  type?: ArchiveReportType;
  year?: string;
  limit: number;
  cursor?: string;
};

/** Pure authorization policy so route access boundaries can be regression-tested. */
export function archiveAccess(
  auth: AuthContext | null,
  readerId: string | undefined,
  publishingEnabled: boolean,
  reportScope?: string,
): 401 | 403 | null {
  if (!auth) return 401;
  if (
    !publishingEnabled || !readerId?.trim() || auth.user.id !== readerId.trim() ||
    !canRead(auth) || (reportScope !== undefined && reportScope !== ACADEMIC_REPORT_SCOPE)
  ) return 403;
  return null;
}

export function parseArchiveQuery(params: URLSearchParams): ArchiveQuery | null {
  const allowed = new Set(["type", "year", "limit", "cursor"]);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) return null;
  }
  const type = params.get("type");
  const year = params.get("year");
  const limitText = params.get("limit");
  const cursor = params.get("cursor");
  const parsedType = type === null ? undefined : reportTypeSchema.safeParse(type);
  const parsedYear = year === null ? undefined : yearSchema.safeParse(year);
  const limit = limitText === null ? 20 : Number(limitText);
  if (
    (parsedType && !parsedType.success) || (parsedYear && !parsedYear.success) ||
    !Number.isInteger(limit) || limit < 1 || limit > 100 ||
    (cursor !== null && !reportIdSchema.safeParse(cursor).success)
  ) return null;
  return {
    ...(parsedType?.success ? { type: parsedType.data } : {}),
    ...(parsedYear?.success ? { year: parsedYear.data } : {}),
    limit,
    ...(cursor ? { cursor } : {}),
  };
}

export function validReportPeriod(type: ArchiveReportType, start: string, end: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
  const a = new Date(`${start}T00:00:00Z`), b = new Date(`${end}T00:00:00Z`);
  if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime()) ||
      a.toISOString().slice(0, 10) !== start || b.toISOString().slice(0, 10) !== end || start > end) return false;
  if (type === "WEEKLY") {
    return a.getUTCDay() === 1 && (b.getTime() - a.getTime()) / 86400000 === 6;
  }
  if (type === "MONTHLY") {
    return start.endsWith("-01") && b.getUTCDate() === new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)).getUTCDate();
  }
  return true;
}

/** Cookie-authenticated writes must be same-origin; the explicit media marker is defense-in-depth. */
export function reportWriteRequestAllowed(req: Request, csrfValid: boolean): boolean {
  return csrfValid &&
    req.headers.get("sec-fetch-site") !== "cross-site" &&
    req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "application/json" &&
    req.headers.get("x-academic-report") === "1";
}

export function reportFilename(id: string): string {
  return `DNU-FIC-Report-${id.toLowerCase()}.xlsx`;
}
