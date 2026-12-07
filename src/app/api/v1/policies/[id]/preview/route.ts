import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.ACADEMIC_STAFF])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xem trước tác động chính sách.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách.", requestId);
  }

  const pol = await prisma.policyVersion.findUnique({ where: { id } });
  if (!pol) {
    return jsonError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách.", requestId);
  }

  let body: { semester_id?: string } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const report = await computeSemesterWorkloadReport({
    auth,
    semesterId: body.semester_id ?? pol.semesterId,
    academicYearId: pol.academicYearId,
    previewPolicy: {
      id: pol.id,
      name: pol.name,
      policyType: pol.policyType,
      scopeType: pol.scopeType,
      academicYearId: pol.academicYearId,
      semesterId: pol.semesterId,
      employmentCategory: pol.employmentCategory,
      versionNo: pol.versionNo,
      status: pol.status,
      configJson: pol.configJson,
      sourceDocument: pol.sourceDocument,
      effectiveFrom: pol.effectiveFrom,
      effectiveTo: pol.effectiveTo,
      isSynthetic: pol.isSynthetic,
    },
    allowSyntheticPolicies: true,
  });

  if (report.forbidden) {
    return jsonError(403, "FORBIDDEN", "Không được phép xem trước ngoài phạm vi.", requestId);
  }

  return NextResponse.json({
    preview_policy_id: pol.id,
    preview_policy_status: pol.status,
    kpis: report.kpis,
    affected_lecturers: report.items.filter((i) => i.policy_version_id === pol.id).length,
    sample_items: report.items.slice(0, 20),
  });
}
