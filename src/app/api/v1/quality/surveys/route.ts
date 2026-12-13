import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSurveyCampaignSchema } from "@/services/quality/survey-service";
import {
  canManageDepartmentQuality,
  hasHrQualityReadPrivilege,
} from "@/services/quality/security-sanitizer";

const patchCampaignSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"]),
});

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!hasHrQualityReadPrivilege(auth)) {
    return jsonError(403, "FORBIDDEN", "Quản trị viên kỹ thuật không có quyền xem dữ liệu khảo sát chi tiết.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const lecturerId = sp.get("lecturer_id")?.trim() || null;
  const departmentId = sp.get("department_id")?.trim() || null;

  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(403, "FORBIDDEN", "Không có quyền xem khảo sát ngoài khoa.", requestId);
  }

  const isSelfOnly = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
  const campaigns = await prisma.surveyCampaign.findMany({
    where: {
      ...(semesterId ? { semesterId } : {}),
      ...(lecturerId ? { lecturerId } : {}),
      ...(isSelfOnly
        ? { lecturerId: auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000" }
        : departmentId
          ? { lecturer: { departmentId } }
          : deptIds !== null
            ? { lecturer: { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } } }
            : {}),
    },
    include: {
      semester: { select: { id: true, code: true, name: true } },
      courseSection: { include: { course: true } },
      lecturer: {
        select: {
          id: true,
          fullName: true,
          employeeCode: true,
          department: { select: { name: true } },
        },
      },
      formVersion: { select: { id: true, name: true, versionNo: true, isOfficial: true } },
      aggregate: true,
    },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
  });

  return NextResponse.json(
    campaigns.map((c) => {
      const validCount = c.aggregate?.validResponseCount ?? 0;
      const eligibleCount = c.aggregate?.eligibleCount ?? 0;
      const publishState =
        c.aggregate?.publishState ??
        (validCount >= c.minResponsesToPublish ? "PUBLISHED" : "WITHHELD_SMALL_SAMPLE");

      const summaryObj =
        publishState === "PUBLISHED" && c.aggregate?.summaryJson && typeof c.aggregate.summaryJson === "object"
          ? (c.aggregate.summaryJson as Record<string, unknown>)
          : null;

      return {
        id: c.id,
        name: c.name,
        status: c.status,
        semester_id: c.semesterId,
        semester_code: c.semester.code,
        course_section_id: c.courseSectionId,
        course_code: c.courseSection.course.code,
        course_name: c.courseSection.course.name,
        section_code: c.courseSection.code,
        lecturer_id: c.lecturerId,
        lecturer_name: c.lecturer.fullName,
        employee_code: c.lecturer.employeeCode,
        department_name: c.lecturer.department?.name ?? null,
        form_version: {
          id: c.formVersion.id,
          name: c.formVersion.name,
          version_no: c.formVersion.versionNo,
          is_official: c.formVersion.isOfficial,
        },
        min_responses_to_publish: c.minResponsesToPublish,
        valid_response_count: validCount,
        eligible_count: eligibleCount,
        publish_state: publishState,
        average_score: typeof summaryObj?.overall_average === "number" ? summaryObj.overall_average : null,
        rating_label: typeof summaryObj?.rating_label === "string" ? summaryObj.rating_label : null,
        employment_type: typeof summaryObj?.employment_type === "string" ? summaryObj.employment_type : null,
        student_feedback:
          typeof summaryObj?.student_feedback_verbatim === "string"
            ? summaryObj.student_feedback_verbatim
            : null,
        faculty_summary:
          summaryObj?.faculty_appendix_summary && typeof summaryObj.faculty_appendix_summary === "object"
            ? summaryObj.faculty_appendix_summary
            : null,
        open_at: c.openAt.toISOString(),
        close_at: c.closeAt.toISOString(),
        is_synthetic: c.isSynthetic,
      };
    })
  );
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = createSurveyCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu đợt khảo sát không hợp lệ.", requestId, parsed.error.flatten());
  }

  const d = parsed.data;
  if (d.open_at >= d.close_at) {
    return jsonError(422, "VALIDATION_ERROR", "Thời điểm mở phải trước thời điểm đóng.", requestId);
  }

  const [lecturer, section, form] = await Promise.all([
    prisma.lecturer.findUnique({ where: { id: d.lecturer_id } }),
    prisma.courseSection.findUnique({ where: { id: d.course_section_id } }),
    prisma.surveyFormVersion.findUnique({ where: { id: d.form_version_id } }),
  ]);

  if (!lecturer || !section || !form) {
    return jsonError(404, "REFERENCE_NOT_FOUND", "Không tìm thấy giảng viên, lớp học phần hoặc bộ câu hỏi.", requestId);
  }
  if (section.semesterId !== d.semester_id) {
    return jsonError(422, "SEMESTER_MISMATCH", "Lớp học phần không thuộc học kỳ đang chọn.", requestId);
  }
  if (form.status !== "APPROVED") {
    return jsonError(409, "FORM_NOT_APPROVED", "Bộ câu hỏi khảo sát phải được phê duyệt trước khi mở đợt.", requestId);
  }

  if (
    !canManageDepartmentQuality(auth, lecturer.departmentId, [
      RoleCode.QA_OFFICER,
      RoleCode.FACULTY_LEAD,
      RoleCode.ACADEMIC_STAFF,
      RoleCode.TECH_ADMIN,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Không có quyền tạo đợt khảo sát cho giảng viên ngoài phạm vi.", requestId);
  }

  const created = await prisma.surveyCampaign.create({
    data: {
      semesterId: d.semester_id,
      courseSectionId: d.course_section_id,
      lecturerId: d.lecturer_id,
      departmentId: lecturer.departmentId,
      formVersionId: d.form_version_id,
      name: d.name,
      status: "DRAFT",
      minResponsesToPublish: d.min_responses_to_publish,
      retentionDays: d.retention_days,
      openAt: new Date(d.open_at),
      closeAt: new Date(d.close_at),
      createdById: auth.user.id,
      isSynthetic: d.is_synthetic || lecturer.isSynthetic,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_CAMPAIGN_CREATED",
    entityType: "SurveyCampaign",
    entityId: created.id,
    scope: lecturer.departmentId ?? "ALL",
    redactedAfter: { lecturerId: lecturer.id, courseSectionId: section.id, status: created.status },
    requestId,
  });

  return NextResponse.json(
    { id: created.id, name: created.name, status: created.status },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }
  const parsed = patchCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Cập nhật trạng thái khảo sát không hợp lệ.", requestId, parsed.error.flatten());
  }

  const campaign = await prisma.surveyCampaign.findUnique({ where: { id: parsed.data.id } });
  if (!campaign) {
    return jsonError(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy đợt khảo sát.", requestId);
  }

  if (
    !canManageDepartmentQuality(auth, campaign.departmentId, [
      RoleCode.QA_OFFICER,
      RoleCode.FACULTY_LEAD,
      RoleCode.TECH_ADMIN,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Không có quyền đổi trạng thái đợt khảo sát này.", requestId);
  }

  const updated = await prisma.surveyCampaign.update({
    where: { id: campaign.id },
    data: { status: parsed.data.status, version: { increment: 1 } },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_CAMPAIGN_STATUS_CHANGED",
    entityType: "SurveyCampaign",
    entityId: campaign.id,
    scope: campaign.departmentId ?? "ALL",
    redactedBefore: { status: campaign.status },
    redactedAfter: { status: updated.status },
    requestId,
  });

  return NextResponse.json({ id: updated.id, status: updated.status });
}
