import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessLecturerQualityRecord,
  sanitizePlainText,
} from "@/services/quality/security-sanitizer";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reviewSchema = z.object({
  content: z.string().trim().min(3).max(4000),
  recommendation: z.enum(["COMMENT", "APPROVE", "REQUEST_REVISION", "REJECT"]).default("COMMENT"),
  status: z.enum(["DRAFT", "SUBMITTED"]).default("SUBMITTED"),
  evidence_ref: z.string().trim().max(255).nullable().optional(),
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

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Nội dung nhận xét không hợp lệ.", requestId, parsed.error.flatten());
  }

  const assessment = await prisma.lecturerSelfAssessment.findUnique({
    where: { id },
    include: { cycle: true, lecturer: true },
  });
  if (!assessment) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }
  if (assessment.status === "FINALIZED" || assessment.cycle.status === "ARCHIVED") {
    return jsonError(409, "ASSESSMENT_FINALIZED", "Hồ sơ đã FINALIZED không thể thêm hoặc sửa nhận xét.", requestId);
  }
  if (auth.user.lecturerId && auth.user.lecturerId === assessment.lecturerId) {
    return jsonError(403, "SELF_REVIEW_FORBIDDEN", "Không được phép tự viết nhận xét lãnh đạo cho hồ sơ của chính mình.", requestId);
  }

  const reviewerRoles = Array.isArray(assessment.cycle.reviewerRolesJson)
    ? assessment.cycle.reviewerRolesJson.map(String)
    : [RoleCode.DEPT_HEAD, RoleCode.FACULTY_LEAD];

  if (
    !auth.hasAnyRole([...reviewerRoles, RoleCode.DEPT_HEAD, RoleCode.FACULTY_LEAD]) ||
    !canAccessLecturerQualityRecord(auth, assessment.lecturerId, assessment.lecturer.departmentId)
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền nhận xét hồ sơ đánh giá trong khoa/bộ môn này.", requestId);
  }

  const reviewerRole = auth.roles.has(RoleCode.FACULTY_LEAD)
    ? RoleCode.FACULTY_LEAD
    : auth.roles.has(RoleCode.DEPT_HEAD)
      ? RoleCode.DEPT_HEAD
      : Array.from(auth.roles)[0] ?? RoleCode.DEPT_HEAD;

  const cleanContent = sanitizePlainText(parsed.data.content, 4000);
  if (cleanContent.length < 3) {
    return jsonError(422, "VALIDATION_ERROR", "Nội dung nhận xét sau làm sạch quá ngắn.", requestId);
  }

  const created = await prisma.$transaction(async (tx) => {
    const existingCount = await tx.evaluationReview.count({
      where: { selfAssessmentId: id, reviewerId: auth.user.id },
    });
    const rev = await tx.evaluationReview.create({
      data: {
        selfAssessmentId: id,
        reviewerId: auth.user.id,
        reviewerRole,
        content: cleanContent,
        recommendation: parsed.data.recommendation,
        status: parsed.data.status,
        evidenceRef: parsed.data.evidence_ref ? sanitizePlainText(parsed.data.evidence_ref, 255) : null,
        version: existingCount + 1,
      },
    });

    if (parsed.data.status === "SUBMITTED" && assessment.status === "SUBMITTED") {
      await tx.lecturerSelfAssessment.update({
        where: { id },
        data: { status: "UNDER_REVIEW", version: { increment: 1 } },
      });
    }

    return rev;
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_REVIEW_POSTED",
    entityType: "EvaluationReview",
    entityId: created.id,
    scope: assessment.lecturer.departmentId ?? "ALL",
    redactedAfter: { selfAssessmentId: id, reviewerRole, recommendation: created.recommendation, status: created.status },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      reviewer_role: created.reviewerRole,
      recommendation: created.recommendation,
      status: created.status,
      version: created.version,
    },
    { status: 201 }
  );
}
