import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { summaryPublishEnabled } from "@/lib/essoft-summary";
import { getReport } from "@/lib/report-archive";
import { archiveAccess, reportIdSchema } from "@/lib/report-http";

const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" };
const deny = (status: number) => new NextResponse(null, { status, headers });

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await getAuthContext(req);
    const access = archiveAccess(
      auth,
      process.env.ESSOFT_ACADEMIC_READER_ID,
      summaryPublishEnabled(),
    );
    if (access) return deny(access);
    const { id } = await context.params;
    if (!reportIdSchema.safeParse(id).success) return deny(400);
    const report = await getReport(id);
    if (!report) return deny(404);
    const reportAccess = archiveAccess(
      auth,
      process.env.ESSOFT_ACADEMIC_READER_ID,
      summaryPublishEnabled(),
      report.scope,
    );
    if (reportAccess) return deny(reportAccess === 401 ? 401 : 404);
    return NextResponse.json({ report }, { headers });
  } catch {
    return deny(503);
  }
}
