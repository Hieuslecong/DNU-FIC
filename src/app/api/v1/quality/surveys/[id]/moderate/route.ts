import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canManageDepartmentQuality,
  sanitizePlainText,
} from "@/services/quality/security-sanitizer";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const moderateSchema = z.object({
  answer_id: z.string().uuid(),
  moderation_status: z.enum(["APPROVED_REDACTED", "HIDDEN"]),
  redacted_text: z.string().max(2000).nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }

  const campaign = await prisma.surveyCampaign.findUnique({ where: { id } });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }
  if (
    !canManageDepartmentQuality(auth, campaign.departmentId, [
      RoleCode.QA_OFFICER,
      RoleCode.FACULTY_LEAD,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Chỉ QA hoặc Ban lãnh đạo khoa mới có quyền kiểm duyệt phản hồi tự do.", requestId);
  }

  const rows = await prisma.surveyAnswer.findMany({
    where: {
      response: { campaignId: id },
      question: { questionType: "FREE_TEXT" },
      textValue: { not: null },
    },
    include: { question: { select: { code: true, prompt: true } } },
    orderBy: [{ moderationStatus: "asc" }],
  });

  return NextResponse.json(
    rows.map((r) => ({
      answer_id: r.id,
      question_code: r.question.code,
      question_prompt: r.question.prompt,
      text_value: r.textValue,
      redacted_text: r.redactedText,
      moderation_status: r.moderationStatus,
    }))
  );
}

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
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = moderateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Yêu cầu kiểm duyệt không hợp lệ.", requestId, parsed.error.flatten());
  }

  const campaign = await prisma.surveyCampaign.findUnique({ where: { id } });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }
  if (
    !canManageDepartmentQuality(auth, campaign.departmentId, [
      RoleCode.QA_OFFICER,
      RoleCode.FACULTY_LEAD,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Không có quyền kiểm duyệt khảo sát.", requestId);
  }

  const ans = await prisma.surveyAnswer.findFirst({
    where: { id: parsed.data.answer_id, response: { campaignId: id } },
  });
  if (!ans) {
    return jsonError(404, "ANSWER_NOT_FOUND", "Không tìm thấy câu trả lời tự do trong đợt khảo sát này.", requestId);
  }

  const redacted =
    parsed.data.moderation_status === "APPROVED_REDACTED"
      ? sanitizePlainText(parsed.data.redacted_text ?? ans.textValue ?? "", 2000)
      : null;

  const updated = await prisma.surveyAnswer.update({
    where: { id: ans.id },
    data: {
      moderationStatus: parsed.data.moderation_status,
      redactedText: redacted,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_FREETEXT_MODERATED",
    entityType: "SurveyAnswer",
    entityId: updated.id,
    scope: campaign.departmentId ?? "ALL",
    redactedAfter: { moderationStatus: updated.moderationStatus },
    requestId,
  });

  return NextResponse.json({
    answer_id: updated.id,
    moderation_status: updated.moderationStatus,
    redacted_text: updated.redactedText,
  });
}
