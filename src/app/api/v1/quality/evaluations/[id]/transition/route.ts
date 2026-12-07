import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateAssessmentTransition,
  EvaluationAction,
  resolvePolicyRatingStatus,
} from "@/services/quality/evaluation-service";
import {
  canAccessLecturerQualityRecord,
  sanitizePlainText,
} from "@/services/quality/security-sanitizer";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const transitionSchema = z.object({
  action: z.enum(["SUBMIT", "REQUEST_REVISION", "APPROVE", "REJECT", "FINALIZE", "REOPEN"]),
  expected_version: z.number().int().min(1),
  reason: z.string().max(1000).nullable().optional(),
});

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

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = transitionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Yêu cầu chuyển trạng thái không hợp lệ.", requestId, parsed.error.flatten());
  }

  const assessment = await prisma.lecturerSelfAssessment.findUnique({
    where: { id },
    include: {
      cycle: { include: { criteriaVersion: true } },
      lecturer: true,
    },
  });
  if (!assessment) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  if (
    !canAccessLecturerQualityRecord(
      auth,
      assessment.lecturerId,
      assessment.lecturer.departmentId
    )
  ) {
    return jsonError(403, "FORBIDDEN", "Không có quyền thao tác hồ sơ ngoài phạm vi.", requestId);
  }

  const reviewerRoles = Array.isArray(assessment.cycle.reviewerRolesJson)
    ? assessment.cycle.reviewerRolesJson.map(String)
    : ["DEPT_HEAD", "FACULTY_LEAD"];
  const approverRoles = Array.isArray(assessment.cycle.approverRolesJson)
    ? assessment.cycle.approverRolesJson.map(String)
    : ["FACULTY_LEAD"];

  const decision = evaluateAssessmentTransition({
    action: parsed.data.action as EvaluationAction,
    currentStatus: assessment.status,
    cycleStatus: assessment.cycle.status,
    auth,
    assessmentLecturerId: assessment.lecturerId,
    reviewerRoles,
    approverRoles,
    reason: parsed.data.reason,
  });

  if (!decision.allowed || !decision.nextStatus) {
    return jsonError(
      decision.statusCode ?? 403,
      decision.errorCode ?? "FORBIDDEN",
      decision.message ?? "Không được phép thực hiện thao tác này.",
      requestId
    );
  }

  const cleanReason = parsed.data.reason ? sanitizePlainText(parsed.data.reason, 1000) : null;
  const rating = resolvePolicyRatingStatus({
    criteriaVersion: assessment.cycle.criteriaVersion,
    lecturerIsSynthetic: assessment.lecturer.isSynthetic,
  });

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.lecturerSelfAssessment.updateMany({
      where: {
        id,
        version: parsed.data.expected_version,
        status: assessment.status,
      },
      data: {
        status: decision.nextStatus,
        ...(decision.nextStatus === "SUBMITTED" ? { submittedAt: new Date() } : {}),
        ...(decision.nextStatus === "FINALIZED"
          ? {
              finalizedAt: new Date(),
              finalizedById: auth.user.id,
              ratingStatus: rating.ratingStatus,
              computedRatingLabel: rating.computedRatingLabel,
            }
          : {}),
        version: { increment: 1 },
      },
    });
    if (res.count === 0) return null;

    await tx.evaluationApprovalEvent.create({
      data: {
        selfAssessmentId: id,
        actorId: auth.user.id,
        actorRole: decision.actorRole ?? "USER",
        action: parsed.data.action,
        fromStatus: assessment.status,
        toStatus: decision.nextStatus!,
        reason: cleanReason,
      },
    });

    return tx.lecturerSelfAssessment.findUnique({ where: { id } });
  });

  if (!updated) {
    return jsonError(
      409,
      "CONCURRENT_MODIFICATION",
      "Xung đột phiên bản: trạng thái hồ sơ đã thay đổi trước đó.",
      requestId
    );
  }

  await recordAuditLog({
    actorId: auth.user.id,
    action: `EVALUATION_${parsed.data.action}`,
    entityType: "LecturerSelfAssessment",
    entityId: id,
    scope: assessment.lecturer.departmentId ?? "ALL",
    redactedBefore: { status: assessment.status, version: assessment.version },
    redactedAfter: { status: updated.status, version: updated.version },
    requestId,
  });

  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    rating_status: updated.ratingStatus,
    version: updated.version,
  });
}
