import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { buildScheduleEventKey } from "@/services/workload/workload-calculator";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";
import { hasHrQualityReadPrivilege, sanitizePlainText } from "@/services/quality/security-sanitizer";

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
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const semesterId = req.nextUrl.searchParams.get("semester_id")?.trim() || null;
  const weekNoRaw = req.nextUrl.searchParams.get("week_no")?.trim();
  const requestedWeekNo = weekNoRaw && Number.isFinite(Number(weekNoRaw)) ? Number(weekNoRaw) : null;

  // Check lecturer existence & RBAC scope first before loading semester assignments
  const lecMeta = await prisma.lecturer.findUnique({
    where: { id },
    select: { id: true, departmentId: true },
  });
  if (!lecMeta) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const deptIds = auth.authorizedDepartmentIds();
  let allowed = false;
  if (deptIds === null) {
    allowed = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) ? auth.user.lecturerId === lecMeta.id : true;
  } else {
    allowed = Boolean((lecMeta.departmentId && deptIds.includes(lecMeta.departmentId)) || auth.user.lecturerId === lecMeta.id);
  }
  if (!allowed) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId,
    weekNo: requestedWeekNo,
    departmentIdFilter: lecMeta.departmentId ?? undefined,
  });

  const lec = await prisma.lecturer.findUnique({
    where: { id },
    include: {
      department: true,
      unit: true,
      semesterProfiles: bundle.semester
        ? {
            where: { semesterId: bundle.semester.id },
            orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
          }
        : false,
    },
  });

  if (!lec) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
  const profile = profiles[0] ?? null;

  const lecAssignments = bundle.assignments.filter((a) => a.lecturerId === lec.id);
  const lecAssignmentIds = new Set(lecAssignments.map((a) => a.id));
  const assignmentById = new Map(lecAssignments.map((a) => [a.id, a]));
  const lecConflicts = bundle.conflicts.filter((c) =>
    c.assignmentIds.some((aid) => lecAssignmentIds.has(aid))
  );

  const confirmations = bundle.semester
    ? await prisma.teachingConfirmation.findMany({
        where: { semesterId: bundle.semester.id, lecturerId: lec.id },
      })
    : [];
  const confByKey = new Map(confirmations.map((c) => [c.eventKey, c]));

  const lecSessions = bundle.sessions
    .filter((s) => s.lecturerId === lec.id)
    .map((s) => {
      const a = assignmentById.get(s.assignmentId);
      const eventKey = a ? buildScheduleEventKey(a.businessKey, s.date, s.status === "MAKEUP") : null;
      const conf = eventKey ? confByKey.get(eventKey) : undefined;
      return {
        ...s,
        event_key: eventKey,
        confirmation_status: conf?.status ?? "PENDING_CONFIRMATION",
        actual_periods: conf ? Number(conf.actualPeriods) : null,
      };
    });

  const selectedWeekNo = bundle.selectedWeek?.weekNo ?? null;

  const workloadReport = bundle.semester
    ? await computeSemesterWorkloadReport({
        auth,
        semesterId: bundle.semester.id,
        weekNo: selectedWeekNo,
        allowSyntheticPolicies: lec.isSynthetic,
        preloadedBundle: bundle,
        lecturerIdFilter: lec.id,
      })
    : null;
  const workloadRow = workloadReport?.items?.find((item) => item.lecturer_id === lec.id) ?? null;

  // Stage 5: Quality summary (Survey Aggregates + Evaluation status; TECH_ADMIN blocked from HR commentary)
  const canReadQuality = hasHrQualityReadPrivilege(auth);
  const [surveyAggregates, latestAssessment] =
    bundle.semester && canReadQuality
      ? await Promise.all([
          prisma.surveyAggregate.findMany({
            where: { semesterId: bundle.semester.id, lecturerId: lec.id },
            include: { campaign: { include: { courseSection: { include: { course: true } } } } },
          }),
          prisma.lecturerSelfAssessment.findFirst({
            where: { semesterId: bundle.semester.id, lecturerId: lec.id },
            include: {
              cycle: { select: { id: true, name: true, status: true } },
              reviews: {
                include: { reviewer: { select: { fullName: true } } },
                orderBy: { createdAt: "desc" },
              },
              improvementPlans: { orderBy: { updatedAt: "desc" }, take: 1 },
            },
            orderBy: { updatedAt: "desc" },
          }),
        ])
      : [[], null];
  const todaySessions = lecSessions.filter((s) => s.date === bundle.todayIct);
  const weekSessions = lecSessions.filter(
    (s) => (selectedWeekNo !== null ? s.weekNo === selectedWeekNo : true)
  );
  const activeWeekSessions = weekSessions.filter(
    (s) => s.status === "PLANNED" || s.status === "MAKEUP"
  );
  const activeAllSessions = lecSessions.filter(
    (s) => s.status === "PLANNED" || s.status === "MAKEUP"
  );

  const assignedPeriodsTotal = lecAssignments.reduce((sum, a) => sum + (a.plannedPeriods ?? 0), 0);
  const weekPlannedPeriods = activeWeekSessions.reduce((sum, s) => sum + (s.periodCount || 0), 0);

  const weeklyBreakdownMap = new Map<number, { week_no: number; label: string | null; sessions: number; planned_periods: number }>();
  for (const w of bundle.weeks) {
    weeklyBreakdownMap.set(w.weekNo, {
      week_no: w.weekNo,
      label: w.label,
      sessions: 0,
      planned_periods: 0,
    });
  }
  for (const s of activeAllSessions) {
    if (s.weekNo === null) continue;
    const entry = weeklyBreakdownMap.get(s.weekNo) ?? {
      week_no: s.weekNo,
      label: s.weekLabel,
      sessions: 0,
      planned_periods: 0,
    };
    entry.sessions += 1;
    entry.planned_periods += s.periodCount || 0;
    weeklyBreakdownMap.set(s.weekNo, entry);
  }

  const courseDepts = Array.from(
    new Set(lecAssignments.map((a) => a.departmentCodeRaw).filter((x): x is string => Boolean(x)))
  );
  const courses = Array.from(new Set(lecAssignments.map((a) => a.courseCode)));
  const sections = Array.from(new Set(lecAssignments.map((a) => a.sectionCode)));

  return NextResponse.json({
    id: lec.id,
    employee_code: lec.employeeCode,
    full_name: lec.fullName,
    degree: lec.degree,
    specialization: lec.specialization,
    department_id: lec.departmentId,
    department_code: lec.department?.code ?? null,
    department_name: lec.department?.name ?? null,
    unit_name: lec.unit?.name ?? null,
    course_departments: courseDepts,
    verified_status: lec.verifiedStatus,
    m1_status: profile?.m1Status ?? "UNKNOWN",
    verification_status: profile?.verificationStatus ?? "UNVERIFIED",
    classification_history: profiles.map((p) => ({
      id: p.id,
      version: p.version,
      m1_status: p.m1Status,
      verification_status: p.verificationStatus,
      effective_from: p.effectiveFrom instanceof Date ? p.effectiveFrom.toISOString().slice(0, 10) : String(p.effectiveFrom),
      effective_to: p.effectiveTo instanceof Date ? p.effectiveTo.toISOString().slice(0, 10) : p.effectiveTo ? String(p.effectiveTo) : null,
      evidence_ref: p.evidenceRef,
      notes: p.notes,
      approved_at: p.approvedAt instanceof Date ? p.approvedAt.toISOString() : null,
    })),
    source_employment_raw: profile?.sourceEmploymentRaw ?? null,
    fte: profile?.fte ? profile.fte.toString() : null,
    semester_id: bundle.semester?.id ?? null,
    semester_code: bundle.semester?.code ?? null,
    selected_week_no: selectedWeekNo,
    weeks: bundle.weeks.map((w) => ({
      week_no: w.weekNo,
      start_date: w.startDate,
      end_date: w.endDate,
      label: w.label,
    })),
    today_date_ict: bundle.todayIct,
    course_count: courses.length,
    section_count: sections.length,
    assigned_periods: assignedPeriodsTotal,
    scheduled_periods: workloadRow?.scheduled_periods ?? activeAllSessions.reduce((sum, s) => sum + (s.periodCount || 0), 0),
    week_planned_periods: weekPlannedPeriods,
    week_sessions_count: activeWeekSessions.length,
    total_sessions_count: activeAllSessions.length,
    confirmed_periods: workloadRow?.confirmed_periods ?? 0,
    planned_equivalent_hours: workloadRow?.planned_equivalent_hours ?? null,
    confirmed_equivalent_hours: workloadRow?.confirmed_equivalent_hours ?? null,
    standard_hours_actual: workloadRow?.confirmed_equivalent_hours ?? null,
    standard_hours_forecast: workloadRow?.planned_equivalent_hours ?? null,
    target_hours: workloadRow?.adjusted_target ?? null,
    adjusted_target: workloadRow?.adjusted_target ?? null,
    max_permitted_hours: workloadRow?.max_permitted_hours ?? null,
    remaining_workload: workloadRow?.remaining_workload ?? null,
    projected_surplus: workloadRow?.projected_surplus ?? null,
    confirmed_surplus: workloadRow?.confirmed_surplus ?? null,
    delta_hours: workloadRow?.confirmed_surplus ?? null,
    policy_version_id: workloadRow?.policy_version_id ?? null,
    policy_name: workloadRow?.policy_name ?? null,
    policy_version_no: workloadRow?.policy_version_no ?? null,
    workload_status: workloadRow?.workload_status ?? "POLICY_NOT_CONFIGURED",
    reason_codes: workloadRow?.reason_codes ?? [
      ...(lecAssignments.length === 0 ? ["SCHEDULE_NOT_IMPORTED"] : []),
      "POLICY_MISSING_D05",
    ],
    today_schedule_state: todaySessions.length > 0 ? "SCHEDULED" : "NO_RECORD_UNKNOWN",
    today_sessions: todaySessions,
    week_sessions: weekSessions,
    all_sessions: lecSessions,
    assignments: lecAssignments.map((a) => ({
      id: a.id,
      course_code: a.courseCode,
      course_name: a.courseName,
      section_code: a.sectionCode,
      class_code: a.classCode,
      room_code: a.roomCode,
      building: a.buildingRaw,
      day_of_week: a.dayOfWeek,
      session_of_day: a.sessionOfDay,
      period_count: a.periodCount,
      planned_periods: a.plannedPeriods,
      phase_type: a.phaseType,
      start_date: a.startDate instanceof Date ? a.startDate.toISOString().slice(0, 10) : a.startDate,
      end_date: a.endDate instanceof Date ? a.endDate.toISOString().slice(0, 10) : a.endDate,
      source_sheet: a.sourceSheet,
      source_row: a.sourceRow,
    })),
    weekly_breakdown: Array.from(weeklyBreakdownMap.values()),
    conflicts: lecConflicts,
    survey_state:
      surveyAggregates.length === 0
        ? "DISABLED_PENDING_D09"
        : surveyAggregates.some((a) => a.publishState === "PUBLISHED")
          ? "PUBLISHED"
          : "WITHHELD_SMALL_SAMPLE",
    survey_results: surveyAggregates.map((a) => ({
      campaign_id: a.campaignId,
      campaign_name: a.campaign.name,
      course_code: a.campaign.courseSection.course.code,
      section_code: a.campaign.courseSection.code,
      valid_response_count: a.validResponseCount,
      eligible_count: a.eligibleCount,
      publish_state: a.publishState,
      summary: a.publishState === "PUBLISHED" ? a.summaryJson : null,
    })),
    evaluation_state: latestAssessment?.status ?? "DRAFT_PENDING_D10",
    evaluation_summary: latestAssessment
      ? {
          id: latestAssessment.id,
          cycle_name: latestAssessment.cycle.name,
          status: latestAssessment.status,
          rating_status: latestAssessment.ratingStatus,
          computed_rating_label: latestAssessment.computedRatingLabel,
          teaching_summary: latestAssessment.teachingSummary,
          achievements: latestAssessment.achievements,
          reviews: latestAssessment.reviews.map((rev) => ({
            id: rev.id,
            reviewer_name: rev.reviewer.fullName,
            reviewer_role: rev.reviewerRole,
            recommendation: rev.recommendation,
            content: sanitizePlainText(rev.content),
            created_at: rev.createdAt.toISOString(),
          })),
          improvement_plan: latestAssessment.improvementPlans[0]
            ? {
                goals: latestAssessment.improvementPlans[0].goals,
                actions: latestAssessment.improvementPlans[0].actions,
              }
            : null,
        }
      : null,
    is_synthetic: lec.isSynthetic,
    version: lec.version,
    as_of: bundle.asOf,
  });
}
