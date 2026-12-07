import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  resolvePolicyRatingStatus,
  updateSelfAssessmentSchema,
} from "@/services/quality/evaluation-service";
import {
  canAccessLecturerQualityRecord,
  sanitizePlainText,
} from "@/services/quality/security-sanitizer";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";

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
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  const assessment = await prisma.lecturerSelfAssessment.findUnique({
    where: { id },
    include: {
      cycle: { include: { criteriaVersion: true } },
      semester: { include: { academicYear: true } },
      lecturer: {
        include: {
          department: true,
          unit: true,
          semesterProfiles: {
            orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
          },
        },
      },
      reviews: {
        include: { reviewer: { select: { id: true, fullName: true } } },
        orderBy: [{ createdAt: "desc" }],
      },
      approvalEvents: {
        include: { actor: { select: { id: true, fullName: true } } },
        orderBy: [{ createdAt: "desc" }],
      },
      evidences: {
        include: { uploadedBy: { select: { id: true, fullName: true } } },
        orderBy: [{ createdAt: "desc" }],
      },
      improvementPlans: {
        orderBy: [{ updatedAt: "desc" }],
      },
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
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền đọc hồ sơ đánh giá nhân sự này.", requestId);
  }

  // Confirmed Stage 4 teaching summary (read-only live calculation)
  const workloadReport = await computeSemesterWorkloadReport({
    auth,
    semesterId: assessment.semesterId,
    allowSyntheticPolicies: assessment.lecturer.isSynthetic,
  });
  const workloadRow = workloadReport?.items?.find((i) => i.lecturer_id === assessment.lecturerId) ?? null;

  // Publishable surveys for this lecturer in this semester
  const aggregates = await prisma.surveyAggregate.findMany({
    where: {
      semesterId: assessment.semesterId,
      lecturerId: assessment.lecturerId,
    },
    include: {
      campaign: {
        include: {
          courseSection: { include: { course: true } },
        },
      },
    },
  });

  const rating = resolvePolicyRatingStatus({
    criteriaVersion: assessment.cycle.criteriaVersion,
    lecturerIsSynthetic: assessment.lecturer.isSynthetic,
  });

  const semProfile = assessment.lecturer.semesterProfiles.find(
    (p) => p.semesterId === assessment.semesterId
  );

  return NextResponse.json({
    id: assessment.id,
    status: assessment.status,
    version: assessment.version,
    rating_status: assessment.status === "FINALIZED" ? assessment.ratingStatus : rating.ratingStatus,
    computed_rating_label: assessment.computedRatingLabel,
    submitted_at: assessment.submittedAt?.toISOString() ?? null,
    finalized_at: assessment.finalizedAt?.toISOString() ?? null,
    is_synthetic: assessment.isSynthetic,
    cycle: {
      id: assessment.cycle.id,
      name: assessment.cycle.name,
      status: assessment.cycle.status,
      start_date: assessment.cycle.startDate.toISOString().slice(0, 10),
      end_date: assessment.cycle.endDate.toISOString().slice(0, 10),
      reviewer_roles: assessment.cycle.reviewerRolesJson,
      approver_roles: assessment.cycle.approverRolesJson,
      criteria_version: assessment.cycle.criteriaVersion
        ? {
            id: assessment.cycle.criteriaVersion.id,
            name: assessment.cycle.criteriaVersion.name,
            version_no: assessment.cycle.criteriaVersion.versionNo,
            status: assessment.cycle.criteriaVersion.status,
            is_official: assessment.cycle.criteriaVersion.isOfficial,
          }
        : null,
    },
    semester: {
      id: assessment.semester.id,
      code: assessment.semester.code,
      name: assessment.semester.name,
      academic_year_code: assessment.semester.academicYear.code,
    },
    lecturer: {
      id: assessment.lecturer.id,
      employee_code: assessment.lecturer.employeeCode,
      full_name: assessment.lecturer.fullName,
      degree: assessment.lecturer.degree,
      specialization: assessment.lecturer.specialization,
      department_name: assessment.lecturer.department?.name ?? null,
      unit_name: assessment.lecturer.unit?.name ?? null,
      m1_status: semProfile?.m1Status ?? "UNKNOWN",
    },
    confirmed_teaching: workloadRow
      ? {
          assigned_periods: workloadRow.assigned_periods,
          scheduled_periods: workloadRow.scheduled_periods,
          confirmed_periods: workloadRow.confirmed_periods,
          confirmed_equivalent_hours: workloadRow.confirmed_equivalent_hours,
          adjusted_target: workloadRow.adjusted_target,
          workload_status: workloadRow.workload_status,
        }
      : {
          assigned_periods: 0,
          scheduled_periods: 0,
          confirmed_periods: 0,
          confirmed_equivalent_hours: null,
          adjusted_target: null,
          workload_status: "POLICY_NOT_CONFIGURED",
        },
    self_assessment: {
      teaching_summary: assessment.teachingSummary,
      research_activities: assessment.researchActivities,
      student_supervision: assessment.studentSupervision,
      curriculum_development: assessment.curriculumDevelopment,
      assigned_tasks: assessment.assignedTasks,
      achievements: assessment.achievements,
      limitations: assessment.limitations,
      improvement_proposals: assessment.improvementProposals,
    },
    survey_results: aggregates.map((agg) => ({
      campaign_id: agg.campaignId,
      campaign_name: agg.campaign.name,
      course_code: agg.campaign.courseSection.course.code,
      course_name: agg.campaign.courseSection.course.name,
      section_code: agg.campaign.courseSection.code,
      valid_response_count: agg.validResponseCount,
      eligible_count: agg.eligibleCount,
      publish_state: agg.publishState,
      summary: agg.publishState === "PUBLISHED" ? agg.summaryJson : null,
    })),
    reviews: assessment.reviews.map((rev) => ({
      id: rev.id,
      reviewer_id: rev.reviewerId,
      reviewer_name: rev.reviewer.fullName,
      reviewer_role: rev.reviewerRole,
      content: sanitizePlainText(rev.content),
      recommendation: rev.recommendation,
      status: rev.status,
      evidence_ref: rev.evidenceRef,
      version: rev.version,
      created_at: rev.createdAt.toISOString(),
      updated_at: rev.updatedAt.toISOString(),
    })),
    evidences: assessment.evidences.map((ev) => ({
      id: ev.id,
      title: ev.title,
      category: ev.category,
      reference_url: ev.referenceUrl,
      file_name: ev.fileName,
      mime_type: ev.mimeType,
      file_size_bytes: ev.fileSizeBytes,
      notes: ev.notes,
      uploaded_by: ev.uploadedBy.fullName,
      created_at: ev.createdAt.toISOString(),
    })),
    improvement_plan: assessment.improvementPlans[0]
      ? {
          id: assessment.improvementPlans[0].id,
          target_semester_id: assessment.improvementPlans[0].targetSemesterId,
          goals: assessment.improvementPlans[0].goals,
          actions: assessment.improvementPlans[0].actions,
          support_needed: assessment.improvementPlans[0].supportNeeded,
          updated_at: assessment.improvementPlans[0].updatedAt.toISOString(),
        }
      : null,
    approval_history: assessment.approvalEvents.map((ev) => ({
      id: ev.id,
      actor_name: ev.actor.fullName,
      actor_role: ev.actorRole,
      action: ev.action,
      from_status: ev.fromStatus,
      to_status: ev.toStatus,
      reason: ev.reason,
      created_at: ev.createdAt.toISOString(),
    })),
  });
}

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
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = updateSelfAssessmentSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Nội dung tự đánh giá không hợp lệ.", requestId, parsed.error.flatten());
  }

  const existing = await prisma.lecturerSelfAssessment.findUnique({
    where: { id },
    include: { lecturer: true, cycle: true },
  });
  if (!existing) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  if (existing.status === "FINALIZED" || existing.cycle.status === "FINALIZED" || existing.cycle.status === "ARCHIVED") {
    return jsonError(409, "ASSESSMENT_FINALIZED", "Hồ sơ đã FINALIZED, không thể chỉnh sửa trực tiếp.", requestId);
  }

  const isOwner = Boolean(auth.user.lecturerId && auth.user.lecturerId === existing.lecturerId);
  const isAuthorizedLead =
    auth.hasAnyRole([RoleCode.FACULTY_LEAD, RoleCode.DEPT_HEAD]) &&
    canAccessLecturerQualityRecord(auth, existing.lecturerId, existing.lecturer.departmentId);

  if (!isOwner && !isAuthorizedLead) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền chỉnh sửa bản tự đánh giá này.", requestId);
  }

  if (isOwner && !isAuthorizedLead && !["DRAFT", "REVISION_REQUESTED"].includes(existing.status)) {
    return jsonError(
      409,
      "ASSESSMENT_SUBMITTED",
      "Hồ sơ đã nộp chờ duyệt không thể tự sửa trừ khi được yêu cầu bổ sung (REVISION_REQUESTED).",
      requestId
    );
  }

  const d = parsed.data;
  const txResult = await prisma.$transaction(async (tx) => {
    const upd = await tx.lecturerSelfAssessment.updateMany({
      where: { id, version: d.expected_version, status: { not: "FINALIZED" } },
      data: {
        ...(d.teaching_summary !== undefined ? { teachingSummary: sanitizePlainText(d.teaching_summary) } : {}),
        ...(d.research_activities !== undefined ? { researchActivities: sanitizePlainText(d.research_activities) } : {}),
        ...(d.student_supervision !== undefined ? { studentSupervision: sanitizePlainText(d.student_supervision) } : {}),
        ...(d.curriculum_development !== undefined
          ? { curriculumDevelopment: sanitizePlainText(d.curriculum_development) }
          : {}),
        ...(d.assigned_tasks !== undefined ? { assignedTasks: sanitizePlainText(d.assigned_tasks) } : {}),
        ...(d.achievements !== undefined ? { achievements: sanitizePlainText(d.achievements) } : {}),
        ...(d.limitations !== undefined ? { limitations: sanitizePlainText(d.limitations) } : {}),
        ...(d.improvement_proposals !== undefined
          ? { improvementProposals: sanitizePlainText(d.improvement_proposals) }
          : {}),
        version: { increment: 1 },
      },
    });
    if (upd.count === 0) {
      return null;
    }

    if (d.improvement_plan) {
      const existingPlan = await tx.improvementPlan.findFirst({ where: { selfAssessmentId: id } });
      if (existingPlan) {
        await tx.improvementPlan.update({
          where: { id: existingPlan.id },
          data: {
            targetSemesterId: d.improvement_plan.target_semester_id ?? null,
            goals: sanitizePlainText(d.improvement_plan.goals, 2000),
            actions: sanitizePlainText(d.improvement_plan.actions, 4000),
            supportNeeded: d.improvement_plan.support_needed
              ? sanitizePlainText(d.improvement_plan.support_needed, 2000)
              : null,
          },
        });
      } else {
        await tx.improvementPlan.create({
          data: {
            selfAssessmentId: id,
            targetSemesterId: d.improvement_plan.target_semester_id ?? null,
            goals: sanitizePlainText(d.improvement_plan.goals, 2000),
            actions: sanitizePlainText(d.improvement_plan.actions, 4000),
            supportNeeded: d.improvement_plan.support_needed
              ? sanitizePlainText(d.improvement_plan.support_needed, 2000)
              : null,
            createdById: auth.user.id,
          },
        });
      }
    }

    return tx.lecturerSelfAssessment.findUnique({ where: { id } });
  });

  if (!txResult) {
    return jsonError(
      409,
      "CONCURRENT_MODIFICATION",
      "Xung đột phiên bản (Optimistic Concurrency): hồ sơ đã được cập nhật bởi phiên khác.",
      requestId
    );
  }

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SELF_ASSESSMENT_SAVED",
    entityType: "LecturerSelfAssessment",
    entityId: id,
    scope: existing.lecturer.departmentId ?? "ALL",
    redactedAfter: { version: txResult.version, status: txResult.status },
    requestId,
  });

  return NextResponse.json({
    id: txResult.id,
    status: txResult.status,
    version: txResult.version,
    updated_at: txResult.updatedAt.toISOString(),
  });
}
