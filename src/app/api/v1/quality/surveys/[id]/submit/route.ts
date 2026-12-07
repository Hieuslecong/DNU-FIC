import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashSurveyToken } from "@/services/quality/security-sanitizer";
import {
  recomputeSurveyAggregate,
  sanitizeAnswerText,
  submitSurveySchema,
} from "@/services/quality/survey-service";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();

  // If browser cookie is present, still enforce CSRF origin; allow token-only non-cookie clients cleanly
  if (req.cookies.size > 0 && !verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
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

  const parsed = submitSurveySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Phản hồi khảo sát không hợp lệ.", requestId, parsed.error.flatten());
  }

  const campaign = await prisma.surveyCampaign.findUnique({
    where: { id },
    include: { formVersion: { include: { questions: true } } },
  });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }

  const now = new Date();
  if (campaign.status !== "OPEN" || now < campaign.openAt || now > campaign.closeAt) {
    return jsonError(409, "CAMPAIGN_NOT_OPEN", "Đợt khảo sát hiện không trong thời gian tiếp nhận phản hồi.", requestId);
  }

  const questionMap = new Map(campaign.formVersion.questions.map((q) => [q.id, q]));
  const seenQuestions = new Set<string>();
  const sanitizedAnswers: Array<{
    questionId: string;
    likertValue: number | null;
    choiceValuesJson: string[];
    textValue: string | null;
    moderationStatus: string;
    redactedText: string | null;
  }> = [];

  for (const ans of parsed.data.answers) {
    const q = questionMap.get(ans.question_id);
    if (!q || seenQuestions.has(q.id)) continue;
    seenQuestions.add(q.id);

    if (q.questionType === "LIKERT_5") {
      if (typeof ans.likert_value !== "number" || ans.likert_value < 1 || ans.likert_value > 5) {
        return jsonError(422, "INVALID_LIKERT_VALUE", `Câu hỏi ${q.code} yêu cầu giá trị Likert 1–5.`, requestId);
      }
      sanitizedAnswers.push({
        questionId: q.id,
        likertValue: ans.likert_value,
        choiceValuesJson: [],
        textValue: null,
        moderationStatus: "APPROVED_REDACTED",
        redactedText: null,
      });
    } else if (q.questionType === "SINGLE_CHOICE" || q.questionType === "MULTIPLE_CHOICE") {
      const choices = (ans.choice_values ?? []).map(String);
      if (q.isRequired && choices.length === 0) {
        return jsonError(422, "REQUIRED_ANSWER_MISSING", `Câu hỏi ${q.code} bắt buộc chọn ít nhất 1 phương án.`, requestId);
      }
      if (q.questionType === "SINGLE_CHOICE" && choices.length > 1) {
        return jsonError(422, "SINGLE_CHOICE_ONLY", `Câu hỏi ${q.code} chỉ được chọn 1 phương án.`, requestId);
      }
      sanitizedAnswers.push({
        questionId: q.id,
        likertValue: null,
        choiceValuesJson: choices,
        textValue: null,
        moderationStatus: "APPROVED_REDACTED",
        redactedText: null,
      });
    } else {
      const cleaned = sanitizeAnswerText(ans.text_value);
      if (q.isRequired && !cleaned) {
        return jsonError(422, "REQUIRED_ANSWER_MISSING", `Câu hỏi ${q.code} không được để trống.`, requestId);
      }
      sanitizedAnswers.push({
        questionId: q.id,
        likertValue: null,
        choiceValuesJson: [],
        textValue: cleaned,
        moderationStatus: "PENDING",
        redactedText: null,
      });
    }
  }

  for (const q of campaign.formVersion.questions) {
    if (q.isRequired && !seenQuestions.has(q.id)) {
      return jsonError(422, "REQUIRED_QUESTION_OMITTED", `Thiếu câu trả lời bắt buộc cho mã ${q.code}.`, requestId);
    }
  }

  const tokenHash = hashSurveyToken(parsed.data.token);
  const submittedDateUtc = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);

  const txOutcome = await prisma.$transaction(async (tx) => {
    const claimed = await tx.surveyParticipationEligibility.updateMany({
      where: {
        campaignId: campaign.id,
        tokenHash,
        status: "ELIGIBLE",
      },
      data: {
        status: "SUBMITTED",
        submittedAt: now,
      },
    });

    if (claimed.count === 0) {
      const existingToken = await tx.surveyParticipationEligibility.findUnique({
        where: { tokenHash },
        select: { campaignId: true, status: true },
      });
      if (!existingToken || existingToken.campaignId !== campaign.id) {
        return { ok: false as const, status: 403, code: "INVALID_TOKEN", message: "Mã tham gia khảo sát không hợp lệ cho đợt này." };
      }
      if (existingToken.status === "SUBMITTED") {
        return { ok: false as const, status: 409, code: "TOKEN_ALREADY_USED", message: "Mã tham gia khảo sát đã được sử dụng trước đó (chống gửi trùng)." };
      }
      return { ok: false as const, status: 403, code: "TOKEN_REVOKED", message: "Mã tham gia khảo sát đã bị thu hồi." };
    }

    // Write unlinked SurveyResponse containing ZERO student/token/IP identifiers
    await tx.surveyResponse.create({
      data: {
        campaignId: campaign.id,
        semesterId: campaign.semesterId,
        courseSectionId: campaign.courseSectionId,
        lecturerId: campaign.lecturerId,
        submittedDate: submittedDateUtc,
        isValid: true,
        isSynthetic: campaign.isSynthetic,
        answers: {
          create: sanitizedAnswers.map((a) => ({
            questionId: a.questionId,
            likertValue: a.likertValue,
            choiceValuesJson: a.choiceValuesJson,
            textValue: a.textValue,
            moderationStatus: a.moderationStatus,
            redactedText: a.redactedText,
          })),
        },
      },
    });

    const agg = await recomputeSurveyAggregate(campaign.id, tx);
    return { ok: true as const, aggregate: agg };
  });

  if (!txOutcome.ok) {
    return jsonError(txOutcome.status, txOutcome.code, txOutcome.message, requestId);
  }

  return NextResponse.json(
    {
      accepted: true,
      campaign_id: campaign.id,
      valid_response_count: txOutcome.aggregate?.validResponseCount ?? 1,
      publish_state: txOutcome.aggregate?.publishState ?? "WITHHELD_SMALL_SAMPLE",
    },
    { status: 201 }
  );
}
