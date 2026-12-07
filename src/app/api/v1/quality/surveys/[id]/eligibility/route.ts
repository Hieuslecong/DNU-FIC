import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canManageDepartmentQuality,
  generateRawSurveyToken,
  hashSensitiveIdentifier,
  hashSurveyToken,
} from "@/services/quality/security-sanitizer";
import {
  eligibilityImportSchema,
  recomputeSurveyAggregate,
} from "@/services/quality/survey-service";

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

  const parsed = eligibilityImportSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Danh sách sinh viên đủ điều kiện không hợp lệ.", requestId, parsed.error.flatten());
  }

  const campaign = await prisma.surveyCampaign.findUnique({ where: { id } });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }
  if (campaign.status === "CLOSED" || campaign.status === "ARCHIVED") {
    return jsonError(409, "CAMPAIGN_LOCKED", "Đợt khảo sát đã đóng hoặc lưu trữ.", requestId);
  }
  if (
    !canManageDepartmentQuality(auth, campaign.departmentId, [
      RoleCode.QA_OFFICER,
      RoleCode.FACULTY_LEAD,
      RoleCode.ACADEMIC_STAFF,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền cấp mã tham gia khảo sát cho đợt này.", requestId);
  }

  const issuedTokens: Array<{ student_code_masked: string; token: string }> = [];
  let duplicateSkipped = 0;

  for (const rawCode of parsed.data.student_codes) {
    const cleanCode = rawCode.trim();
    const studentHash = hashSensitiveIdentifier(cleanCode);
    const existing = await prisma.surveyParticipationEligibility.findUnique({
      where: {
        campaignId_studentCodeHash: {
          campaignId: campaign.id,
          studentCodeHash: studentHash,
        },
      },
    });
    if (existing) {
      duplicateSkipped += 1;
      continue;
    }

    const rawToken = generateRawSurveyToken();
    const tokenHash = hashSurveyToken(rawToken);
    await prisma.surveyParticipationEligibility.create({
      data: {
        campaignId: campaign.id,
        studentCodeHash: studentHash,
        tokenHash,
        status: "ELIGIBLE",
      },
    });

    const masked =
      cleanCode.length > 4
        ? `${cleanCode.slice(0, 2)}***${cleanCode.slice(-2)}`
        : "***";
    issuedTokens.push({ student_code_masked: masked, token: rawToken });
  }

  await recomputeSurveyAggregate(campaign.id);

  // Never log raw student codes or raw tokens in audit log
  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_ELIGIBILITY_ISSUED",
    entityType: "SurveyCampaign",
    entityId: campaign.id,
    scope: campaign.departmentId ?? "ALL",
    redactedAfter: { issued_count: issuedTokens.length, duplicate_skipped: duplicateSkipped },
    requestId,
  });

  return NextResponse.json(
    {
      campaign_id: campaign.id,
      issued_count: issuedTokens.length,
      duplicate_skipped: duplicateSkipped,
      issued_tokens: issuedTokens,
    },
    { status: 201 }
  );
}
