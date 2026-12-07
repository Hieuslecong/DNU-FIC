import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { computeDataQualitySummary } from "@/services/quality/data-quality-service";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  if (
    !auth.hasAnyRole([
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.DEPT_HEAD,
      RoleCode.ACADEMIC_STAFF,
      RoleCode.AUDITOR,
      RoleCode.QA_OFFICER,
    ])
  ) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền xem bảng chất lượng dữ liệu.",
      requestId
    );
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const departmentId = sp.get("department_id")?.trim() || null;
  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(
      403,
      "FORBIDDEN_SCOPE",
      "Bạn không có quyền truy cập dữ liệu chất lượng của khoa khác.",
      requestId
    );
  }

  const summary = await computeDataQualitySummary({
    auth,
    semesterId,
    departmentId,
  });

  return NextResponse.json(summary);
}
