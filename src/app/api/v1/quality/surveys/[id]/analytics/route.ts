import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canAccessLecturerQualityRecord } from "@/services/quality/security-sanitizer";
import { recomputeSurveyAggregate } from "@/services/quality/survey-service";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const campaign = await prisma.surveyCampaign.findUnique({
    where: { id },
    include: {
      semester: true,
      courseSection: { include: { course: true } },
      lecturer: { include: { department: true } },
      formVersion: true,
      aggregate: true,
    },
  });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }

  if (
    !canAccessLecturerQualityRecord(
      auth,
      campaign.lecturerId,
      campaign.lecturer.departmentId
    )
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xem kết quả khảo sát ngoài phạm vi cho phép.", requestId);
  }

  const agg = campaign.aggregate ?? (await recomputeSurveyAggregate(campaign.id));
  const validCount = agg?.validResponseCount ?? 0;
  const eligibleCount = agg?.eligibleCount ?? 0;
  const publishState = agg?.publishState ?? "WITHHELD_SMALL_SAMPLE";

  // Small-sample disclosure prevention: return ZERO analytics & ZERO free-text when suppressed
  if (publishState !== "PUBLISHED") {
    return NextResponse.json({
      campaign: {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        semester_code: campaign.semester.code,
        course_code: campaign.courseSection.course.code,
        section_code: campaign.courseSection.code,
        lecturer_id: campaign.lecturerId,
        lecturer_name: campaign.lecturer.fullName,
        is_official_form: campaign.formVersion.isOfficial,
      },
      publish_state: "WITHHELD_SMALL_SAMPLE",
      valid_response_count: validCount,
      eligible_count: eligibleCount,
      min_responses_to_publish: campaign.minResponsesToPublish,
      summary: null,
      moderated_comments: [],
      notice: `Số mẫu hợp lệ (${validCount}) nhỏ hơn ngưỡng tối thiểu (${campaign.minResponsesToPublish}) nên kết quả chi tiết bị ẩn để bảo vệ tính ẩn danh.`,
    });
  }

  const approvedAnswers = await prisma.surveyAnswer.findMany({
    where: {
      response: { campaignId: campaign.id, isValid: true },
      question: { questionType: "FREE_TEXT" },
      moderationStatus: "APPROVED_REDACTED",
    },
    include: { question: { select: { code: true, groupCode: true } } },
    orderBy: [{ id: "asc" }],
  });

  // Historical comparison across semesters for the same lecturer (published only)
  const historyAggs = await prisma.surveyAggregate.findMany({
    where: {
      lecturerId: campaign.lecturerId,
      publishState: "PUBLISHED",
    },
    include: { semester: { select: { code: true, startDate: true } } },
    orderBy: { semester: { startDate: "asc" } },
  });

  const summaryObj =
    agg?.summaryJson && typeof agg.summaryJson === "object"
      ? (agg.summaryJson as Record<string, unknown>)
      : null;

  const fallbackPdfComments =
    approvedAnswers.length === 0 && typeof summaryObj?.student_feedback_verbatim === "string" && summaryObj.student_feedback_verbatim.trim()
      ? [
          {
            id: `${campaign.id}-pdf-2c`,
            question_code: "Q23_1",
            group_code: "BẢNG 2C (PDF)",
            text: summaryObj.student_feedback_verbatim,
          },
        ]
      : [];

  return NextResponse.json({
    campaign: {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      semester_code: campaign.semester.code,
      course_code: campaign.courseSection.course.code,
      section_code: campaign.courseSection.code,
      lecturer_id: campaign.lecturerId,
      lecturer_name: campaign.lecturer.fullName,
      is_official_form: campaign.formVersion.isOfficial,
    },
    publish_state: "PUBLISHED",
    valid_response_count: validCount,
    eligible_count: eligibleCount,
    min_responses_to_publish: campaign.minResponsesToPublish,
    summary: agg?.summaryJson ?? null,
    moderated_comments:
      approvedAnswers.length > 0
        ? approvedAnswers.map((a) => ({
            id: a.id,
            question_code: a.question.code,
            group_code: a.question.groupCode,
            text: a.redactedText,
          }))
        : fallbackPdfComments,
    semester_trend: historyAggs.map((h) => ({
      semester_code: h.semester.code,
      valid_response_count: h.validResponseCount,
      summary: h.summaryJson,
    })),
    // Explicit notice: average score is NEVER used alone to rank faculty
    ranking_disabled: true,
    can_moderate: auth.hasAnyRole([RoleCode.QA_OFFICER, RoleCode.FACULTY_LEAD]),
  });
}
