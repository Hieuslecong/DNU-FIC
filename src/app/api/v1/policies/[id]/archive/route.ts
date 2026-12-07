import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";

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
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD])) {
    return jsonError(403, "FORBIDDEN", "Chỉ TECH_ADMIN hoặc FACULTY_LEAD mới được ngừng hiệu lực chính sách.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "POLICY_NOT_FOUND", "Không tìm thấy chính sách.", requestId);
  }

  const updated = await prisma.policyVersion.updateMany({
    where: { id, status: { in: ["DRAFT", "APPROVED"] } },
    data: { status: "ARCHIVED", archivedAt: new Date() },
  });
  if (updated.count === 0) {
    return jsonError(409, "POLICY_CANNOT_ARCHIVE", "Chính sách không tồn tại hoặc đã ngừng hiệu lực.", requestId);
  }

  await recordAuditLog({
    actorId: auth.user.id,
    action: "POLICY_ARCHIVED",
    entityType: "policy_version",
    entityId: id,
    scope: "POLICY",
    requestId,
  });

  return NextResponse.json({ id, status: "ARCHIVED" });
}
