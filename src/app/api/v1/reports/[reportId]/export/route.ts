import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog } from "@/lib/auth";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";
import { buildUnifiedReportWorkbook } from "@/services/reporting/excel-exporter";
import {
  findReportDefinition,
  parseReportFiltersFromSearchParams,
} from "@/services/reporting/report-registry";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ reportId: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập để xuất báo cáo.", requestId);
  }

  const { reportId } = await context.params;
  const def = findReportDefinition(reportId);
  if (!def) {
    return jsonError(404, "REPORT_NOT_FOUND", `Không tìm thấy mẫu báo cáo ${reportId}.`, requestId);
  }

  const hrQualityRestricted =
    def.id === "RPT_PUBLISHED_SURVEYS" || def.id === "RPT_EVALUATION_PROGRESS";
  if (
    !auth.hasAnyRole(def.requiredRoles) ||
    (hrQualityRestricted && !hasHrQualityReadPrivilege(auth))
  ) {
    return jsonError(
      403,
      "FORBIDDEN",
      `Vai trò hiện tại không được phép xuất báo cáo ${def.id}.`,
      requestId
    );
  }

  const filters = parseReportFiltersFromSearchParams(req.nextUrl.searchParams);
  const result = await def.query(auth, filters);
  if (result.forbidden) {
    return jsonError(
      403,
      "FORBIDDEN_SCOPE",
      "Bạn không có quyền xuất dữ liệu ngoài phạm vi khoa/bộ môn được phân quyền.",
      requestId
    );
  }

  const buffer = await buildUnifiedReportWorkbook({
    metadata: result.metadata,
    columns: result.columns,
    rows: result.rows,
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "REPORT_EXPORTED",
    entityType: "REPORT",
    entityId: def.id,
    scope: result.metadata.scope,
    redactedAfter: {
      report_id: def.id,
      report_version: result.metadata.report_version,
      semester_code: result.metadata.semester_code,
      row_count: result.rows.length,
      format: "XLSX",
    },
    requestId,
  });

  const safeSem = (result.metadata.semester_code || "all").replace(/[^a-zA-Z0-9_-]+/g, "_");
  const filename = `${def.id}_${safeSem}_${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
