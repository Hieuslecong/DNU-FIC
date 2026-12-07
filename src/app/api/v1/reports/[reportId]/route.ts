import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";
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
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập để xem báo cáo.", requestId);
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
      `Vai trò hiện tại không được phép truy cập báo cáo ${def.id}.`,
      requestId
    );
  }

  const filters = parseReportFiltersFromSearchParams(req.nextUrl.searchParams);
  const result = await def.query(auth, filters);
  if (result.forbidden) {
    return jsonError(
      403,
      "FORBIDDEN_SCOPE",
      "Bạn không có quyền truy cập phạm vi khoa/bộ môn được yêu cầu.",
      requestId
    );
  }

  return NextResponse.json({
    report_id: def.id,
    title: def.title,
    category: def.category,
    supported_filters: def.supportedFilters,
    export_rules: def.exportRules,
    metadata: result.metadata,
    columns: result.columns,
    rows: result.rows,
    total_rows: result.rows.length,
  });
}
