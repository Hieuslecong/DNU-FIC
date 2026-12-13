import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth";
import { verifyCsrfOrigin } from "@/lib/auth";
import { summaryPublishEnabled } from "@/lib/essoft-summary";
import { generateAcademicReport, listReports } from "@/lib/report-archive";
import {
  ACADEMIC_REPORT_SCOPE,
  archiveAccess,
  parseArchiveQuery,
  reportWriteRequestAllowed,
  reportTypeSchema,
  validReportPeriod,
} from "@/lib/report-http";

const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" };
const deny = (status: number) => new NextResponse(null, { status, headers });

export async function GET(req: NextRequest) {
  try {
    const access = archiveAccess(
      await getAuthContext(req),
      process.env.ESSOFT_ACADEMIC_READER_ID,
      summaryPublishEnabled(),
    );
    if (access) return deny(access);
    const filters = parseArchiveQuery(req.nextUrl.searchParams);
    if (!filters) return deny(400);
    const result = await listReports({
      type: filters.type,
      year: filters.year,
      limit: filters.limit,
      cursor: filters.cursor,
      scope: ACADEMIC_REPORT_SCOPE,
    });
    return NextResponse.json(result, { headers });
  } catch {
    return deny(503);
  }
}

const generationInput = z.object({
  type: reportTypeSchema,
  periodStart: z.string().max(10),
  periodEnd: z.string().max(10),
  cohort: z.number().int().min(15).max(20).nullable().optional(),
}).strict();

async function boundedJson(req: NextRequest): Promise<unknown | null> {
  const length = Number(req.headers.get("content-length") || 0);
  if (length > 16384) throw new RangeError("body too large");
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 16384) {
      await reader.cancel();
      throw new RangeError("body too large");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

/** Generate from server-selected, already-stored observations; clients cannot submit snapshot IDs or scope. */
export async function POST(req: NextRequest) {
  try {
    const access = archiveAccess(
      await getAuthContext(req),
      process.env.ESSOFT_ACADEMIC_READER_ID,
      summaryPublishEnabled(),
    );
    if (access) return deny(access);
    if (!reportWriteRequestAllowed(req, verifyCsrfOrigin(req))) return deny(403);
    let body: unknown;
    try {
      body = await boundedJson(req);
    } catch (error) {
      return deny(error instanceof RangeError ? 413 : 400);
    }
    const input = generationInput.safeParse(body);
    if (!input.success || !validReportPeriod(input.data.type, input.data.periodStart, input.data.periodEnd)) {
      return deny(400);
    }
    const generated = await generateAcademicReport({
      type: input.data.type,
      periodStart: input.data.periodStart,
      periodEnd: input.data.periodEnd,
      ...(input.data.cohort === undefined ? {} : { cohort: input.data.cohort }),
    });
    return NextResponse.json(generated, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "report_input_superseded") {
      return NextResponse.json({
        code: "REPORT_INPUT_SUPERSEDED",
        message: "Dữ liệu này đã có phiên bản báo cáo mới hơn. Không thể khôi phục phiên bản cũ; hãy tạo báo cáo từ dữ liệu hiện hành.",
      }, { status: 409, headers });
    }
    return deny(503);
  }
}
