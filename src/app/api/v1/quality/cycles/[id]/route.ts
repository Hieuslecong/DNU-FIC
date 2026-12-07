import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CYCLE_STATUSES } from "@/services/quality/evaluation-service";
import { canManageDepartmentQuality } from "@/services/quality/security-sanitizer";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const patchCycleSchema = z.object({
  status: z.enum(CYCLE_STATUSES),
  expected_version: z.number().int().min(1).optional(),
});

const ALLOWED_CYCLE_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ["OPEN", "ARCHIVED"],
  OPEN: ["UNDER_REVIEW", "FINALIZED", "ARCHIVED"],
  UNDER_REVIEW: ["FINALIZED", "OPEN", "ARCHIVED"],
  FINALIZED: ["ARCHIVED"],
  ARCHIVED: [],
};

export async function PATCH(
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

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "CYCLE_NOT_FOUND", "Không tìm thấy đợt đánh giá.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }
  const parsed = patchCycleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Trạng thái không hợp lệ.", requestId, parsed.error.flatten());
  }

  const cycle = await prisma.evaluationCycle.findUnique({ where: { id } });
  if (!cycle) {
    return jsonError(404, "CYCLE_NOT_FOUND", "Không tìm thấy đợt đánh giá.", requestId);
  }

  if (
    !canManageDepartmentQuality(auth, cycle.departmentId, [
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.QA_OFFICER,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Không có quyền cập nhật đợt đánh giá này.", requestId);
  }

  if (parsed.data.expected_version && parsed.data.expected_version !== cycle.version) {
    return jsonError(409, "CONCURRENT_MODIFICATION", "Dữ liệu đợt đánh giá đã thay đổi bởi người khác.", requestId);
  }

  const allowedNext = ALLOWED_CYCLE_TRANSITIONS[cycle.status] ?? [];
  if (!allowedNext.includes(parsed.data.status)) {
    return jsonError(
      409,
      "INVALID_STATE_TRANSITION",
      `Không thể chuyển đợt đánh giá từ ${cycle.status} sang ${parsed.data.status}.`,
      requestId
    );
  }

  const updated = await prisma.evaluationCycle.update({
    where: { id, version: cycle.version },
    data: {
      status: parsed.data.status,
      version: { increment: 1 },
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_CYCLE_STATUS_CHANGED",
    entityType: "EvaluationCycle",
    entityId: id,
    scope: cycle.departmentId ?? "ALL",
    redactedBefore: { status: cycle.status, version: cycle.version },
    redactedAfter: { status: updated.status, version: updated.version },
    requestId,
  });

  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    version: updated.version,
  });
}
