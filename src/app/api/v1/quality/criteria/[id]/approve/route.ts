import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.FACULTY_LEAD, RoleCode.TECH_ADMIN])) {
    return jsonError(403, "FORBIDDEN", "Chỉ Ban lãnh đạo khoa hoặc Quản trị hệ thống mới có quyền phê duyệt bộ tiêu chí.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "CRITERIA_NOT_FOUND", "Không tìm thấy bộ tiêu chí.", requestId);
  }

  const target = await prisma.evaluationCriteriaVersion.findUnique({ where: { id } });
  if (!target) {
    return jsonError(404, "CRITERIA_NOT_FOUND", "Không tìm thấy bộ tiêu chí.", requestId);
  }
  if (target.status !== "DRAFT") {
    return jsonError(409, "INVALID_STATUS", "Chỉ phê duyệt được bộ tiêu chí ở trạng thái DRAFT.", requestId);
  }

  const updated = await prisma.evaluationCriteriaVersion.update({
    where: { id },
    data: {
      status: "APPROVED",
      approvedById: auth.user.id,
      approvedAt: new Date(),
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_CRITERIA_APPROVED",
    entityType: "EvaluationCriteriaVersion",
    entityId: id,
    scope: updated.isOfficial ? "OFFICIAL" : "NON_OFFICIAL",
    redactedBefore: { status: "DRAFT" },
    redactedAfter: { status: "APPROVED" },
    requestId,
  });

  return NextResponse.json({ id: updated.id, status: updated.status, approved_at: updated.approvedAt?.toISOString() });
}
