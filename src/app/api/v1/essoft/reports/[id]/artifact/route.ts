import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { summaryPublishEnabled } from "@/lib/essoft-summary";
import { getReport, getReportArtifact } from "@/lib/report-archive";
import {
  archiveAccess,
  reportFilename,
  reportIdSchema,
} from "@/lib/report-http";

const jsonHeaders = { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" };
const deny = (status: number) => new NextResponse(null, { status, headers: jsonHeaders });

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
    if (!report.checksum || !["FINALIZED", "SUPERSEDED"].includes(report.status)) return deny(409);
    const artifact = await getReportArtifact(id);
    if (!artifact || artifact.checksum !== report.checksum) return deny(409);
    const filename = reportFilename(id);
    return new NextResponse(new Uint8Array(artifact.bytes), {
      headers: {
        ...jsonHeaders,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(artifact.bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
        "X-Report-SHA256": artifact.checksum,
      },
    });
  } catch {
    return deny(503);
  }
}
