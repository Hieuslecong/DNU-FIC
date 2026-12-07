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
  if (!auth.hasAnyRole([RoleCode.FACULTY_LEAD, RoleCode.QA_OFFICER])) {
    return jsonError(403, "FORBIDDEN", "Chỉ Lãnh đạo khoa hoặc QA được phê duyệt bộ câu hỏi khảo sát.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "FORM_NOT_FOUND", "Không tìm thấy bộ câu hỏi.", requestId);
  }

  const form = await prisma.surveyFormVersion.findUnique({ where: { id } });
  if (!form) {
    return jsonError(404, "FORM_NOT_FOUND", "Không tìm thấy bộ câu hỏi.", requestId);
  }
  if (form.status !== "DRAFT") {
    return jsonError(409, "INVALID_STATUS", "Chỉ phê duyệt được bộ câu hỏi đang ở DRAFT.", requestId);
  }

  const updated = await prisma.surveyFormVersion.update({
    where: { id },
    data: { status: "APPROVED", approvedById: auth.user.id, approvedAt: new Date() },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_FORM_APPROVED",
    entityType: "SurveyFormVersion",
    entityId: id,
    scope: updated.isOfficial ? "OFFICIAL" : "NON_OFFICIAL",
    redactedAfter: { status: updated.status },
    requestId,
  });

  return NextResponse.json({ id: updated.id, status: updated.status });
}
