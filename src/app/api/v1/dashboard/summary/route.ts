import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { addDaysDateOnly, toDateOnly } from "@/services/schedule/schedule-engine";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw && Number.isFinite(Number(weekNoRaw)) ? Number(weekNoRaw) : null;
  const departmentId = sp.get("department_id")?.trim() || null;

  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền truy cập dashboard ngoài khoa.", requestId);
  }

  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId,
    weekNo,
    departmentIdFilter: departmentId,
  });

  // Scoped lecturer M1 counts
  const lecWhere: Record<string, unknown> = {};
  if (deptIds !== null) {
    if (deptIds.length > 0) lecWhere.departmentId = departmentId ?? { in: deptIds };
    else if (auth.user.lecturerId) lecWhere.id = auth.user.lecturerId;
    else lecWhere.id = "00000000-0000-0000-0000-000000000000";
  } else if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) && auth.user.lecturerId) {
    lecWhere.id = auth.user.lecturerId;
  } else if (departmentId) {
    lecWhere.departmentId = departmentId;
  }

  const lecturers = await prisma.lecturer.findMany({
    where: lecWhere,
    select: {
      id: true,
      semesterProfiles: bundle.semester
        ? {
            where: { semesterId: bundle.semester.id },
            orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
            take: 1,
            select: { m1Status: true },
          }
        : false,
    },
  });

  const verifiedM1Count = lecturers.filter((l) => {
    const profiles = Array.isArray(l.semesterProfiles) ? l.semesterProfiles : [];
    return profiles[0]?.m1Status === "VERIFIED_M1";
  }).length;

  const assignedLecturerKeys = new Set<string>();
  for (const a of bundle.assignments) {
    if (a.lecturerId) assignedLecturerKeys.add(`ID:${a.lecturerId}`);
    else if (a.lecturerCodeRaw) assignedLecturerKeys.add(`CODE:${a.lecturerCodeRaw}`);
    else if (a.lecturerNameRaw) assignedLecturerKeys.add(`NAME:${a.lecturerNameRaw}`);
  }

  const weekStart = toDateOnly(bundle.selectedWeek?.startDate) ?? bundle.semester?.startDate ?? bundle.todayIct;
  const weekDays = Array.from({ length: 7 }, (_, i) => ({
    date: addDaysDateOnly(weekStart, i),
    label: i === 6 ? "CN" : `T${i + 2}`,
  }));
  const weekEnd = weekDays[6].date;

  const activeWeekSessions = bundle.sessions.filter(
    (s) => (s.status === "PLANNED" || s.status === "MAKEUP") && s.date >= weekStart && s.date <= weekEnd
  );

  const weekPlannedPeriods = activeWeekSessions.reduce((sum, s) => sum + (s.periodCount || 0), 0);
  const dailyDistribution = weekDays.map((d) => {
    const daySessions = activeWeekSessions.filter((s) => s.date === d.date);
    return {
      date: d.date,
      day_label: d.label,
      planned_periods: daySessions.reduce((sum, s) => sum + (s.periodCount || 0), 0),
      sessions: daySessions.length,
    };
  });

  const unresolvedAssignmentsCount = bundle.assignments.filter((a) => !a.lecturerId).length;
  const pendingBatchesCount = bundle.semester
    ? await prisma.importBatch.count({
        where: { semesterId: bundle.semester.id, status: "PREVIEW_READY" },
      })
    : 0;

  const workloadReport = bundle.semester
    ? await computeSemesterWorkloadReport({
        auth,
        semesterId: bundle.semester.id,
        departmentId,
        preloadedBundle: bundle,
      })
    : null;
  const wkKpis = workloadReport && !workloadReport.forbidden ? workloadReport.kpis : null;
  const unverifiedM1Count = wkKpis?.unverified_m1_count ?? Math.max(0, lecturers.length - verifiedM1Count);
  const policyMissingCount = wkKpis?.policy_not_configured_count ?? 0;

  // 1. Cơ cấu nhân sự theo phân loại M1
  const m1Buckets: Record<string, number> = {
    VERIFIED_M1: 0,
    VISITING: 0,
    OTHER_CORE: 0,
    UNKNOWN: 0,
  };
  for (const l of lecturers) {
    const profiles = Array.isArray(l.semesterProfiles) ? l.semesterProfiles : [];
    const status = profiles[0]?.m1Status ?? "UNKNOWN";
    if (status === "VERIFIED_M1") m1Buckets.VERIFIED_M1 += 1;
    else if (status === "VISITING") m1Buckets.VISITING += 1;
    else if (status === "OTHER_CORE" || status === "OTHER_PERMANENT") m1Buckets.OTHER_CORE += 1;
    else m1Buckets.UNKNOWN += 1;
  }
  const personnelBreakdown = [
    { key: "VERIFIED_M1", label: "Cơ hữu M1", count: m1Buckets.VERIFIED_M1, color: "#059669" },
    { key: "VISITING", label: "Thỉnh giảng", count: m1Buckets.VISITING, color: "#EA580C" },
    { key: "OTHER_CORE", label: "Cơ hữu khác", count: m1Buckets.OTHER_CORE, color: "#2563EB" },
    { key: "UNKNOWN", label: "Chưa xác minh", count: m1Buckets.UNKNOWN, color: "#64748B" },
  ].filter((item) => item.count > 0);

  // 2. Phân bổ trạng thái định mức giảng dạy
  const workloadItems = workloadReport && !workloadReport.forbidden ? workloadReport.items : [];
  const wlBuckets: Record<string, number> = {
    ON_TARGET: 0,
    UNDER_TARGET: 0,
    OVER_TARGET: 0,
    OVER_MAX_LIMIT: 0,
    INCOMPLETE_DATA: 0,
    POLICY_NOT_CONFIGURED: 0,
  };
  for (const item of workloadItems) {
    wlBuckets[item.workload_status] = (wlBuckets[item.workload_status] ?? 0) + 1;
  }
  const workloadStatusBreakdown = [
    { key: "ON_TARGET", label: "Đạt định mức", count: wlBuckets.ON_TARGET, color: "#059669" },
    { key: "UNDER_TARGET", label: "Chưa đủ định mức", count: wlBuckets.UNDER_TARGET, color: "#D97706" },
    { key: "OVER_TARGET", label: "Vượt định mức", count: wlBuckets.OVER_TARGET, color: "#2563EB" },
    { key: "OVER_MAX_LIMIT", label: "Vượt trần tối đa", count: wlBuckets.OVER_MAX_LIMIT, color: "#DC2626" },
    { key: "INCOMPLETE_DATA", label: "Thiếu dữ liệu M1", count: wlBuckets.INCOMPLETE_DATA, color: "#64748B" },
    { key: "POLICY_NOT_CONFIGURED", label: "Chưa cấu hình QĐ", count: wlBuckets.POLICY_NOT_CONFIGURED, color: "#94A3B8" },
  ].filter((item) => item.count > 0);

  // 3. Tổng hợp khảo sát sinh viên (tôn trọng quyền RBAC chất lượng)
  const lecturerIds = lecturers.map((l) => l.id);
  const lecturerSurveyMap = new Map<string, { average_score: number | null; rating_label: string | null }>();
  let surveySummary: {
    total_campaigns: number;
    published_count: number;
    average_score: number | null;
    completion_rate: number | null;
    completed_responses: number | null;
    pending_responses: number | null;
    rating_breakdown: Array<{ label: string; count: number; color: string }>;
  } | null = null;

  if (bundle.semester && lecturerIds.length > 0 && hasHrQualityReadPrivilege(auth)) {
    const campaigns = await prisma.surveyCampaign.findMany({
      where: {
        semesterId: bundle.semester.id,
        lecturerId: { in: lecturerIds },
      },
      select: {
        lecturerId: true,
        minResponsesToPublish: true,
        aggregate: {
          select: {
            validResponseCount: true,
            publishState: true,
            summaryJson: true,
          },
        },
      },
    });

    let publishedCount = 0;
    let scoreSum = 0;
    let scoreCount = 0;
    let excellent = 0;
    let good = 0;
    let fair = 0;
    let completionRate: number | null = null;
    let completedResponses: number | null = null;
    let pendingResponses: number | null = null;

    for (const c of campaigns) {
      const validCount = c.aggregate?.validResponseCount ?? 0;
      const publishState =
        c.aggregate?.publishState ??
        (validCount >= c.minResponsesToPublish ? "PUBLISHED" : "WITHHELD_SMALL_SAMPLE");
      if (publishState !== "PUBLISHED") continue;
      publishedCount += 1;

      const summaryObj =
        c.aggregate?.summaryJson && typeof c.aggregate.summaryJson === "object"
          ? (c.aggregate.summaryJson as Record<string, unknown>)
          : null;
      const avg = typeof summaryObj?.overall_average === "number" ? summaryObj.overall_average : null;
      const ratingLabel = typeof summaryObj?.rating_label === "string" ? summaryObj.rating_label : null;

      if (avg !== null) {
        scoreSum += avg;
        scoreCount += 1;
      }
      if (ratingLabel) {
        const lower = ratingLabel.toLowerCase();
        if (lower.includes("xuất sắc")) excellent += 1;
        else if (lower.includes("giỏi")) good += 1;
        else if (lower.includes("khá")) fair += 1;
      }

      if (completionRate === null && summaryObj?.faculty_appendix_summary && typeof summaryObj.faculty_appendix_summary === "object") {
        const fas = summaryObj.faculty_appendix_summary as Record<string, unknown>;
        const app1 = fas.appendix1 && typeof fas.appendix1 === "object" ? (fas.appendix1 as Record<string, unknown>) : null;
        if (app1) {
          if (typeof app1.response_rate_percent === "number") completionRate = app1.response_rate_percent;
          if (typeof app1.completed_total === "number") completedResponses = app1.completed_total;
          if (typeof app1.pending_total === "number") pendingResponses = app1.pending_total;
        }
      }

      if (!lecturerSurveyMap.has(c.lecturerId) || avg !== null) {
        lecturerSurveyMap.set(c.lecturerId, {
          average_score: avg,
          rating_label: ratingLabel,
        });
      }
    }

    surveySummary = {
      total_campaigns: campaigns.length,
      published_count: publishedCount,
      average_score: scoreCount > 0 ? Number((scoreSum / scoreCount).toFixed(2)) : null,
      completion_rate: completionRate,
      completed_responses: completedResponses,
      pending_responses: pendingResponses,
      rating_breakdown: [
        { label: "Xuất sắc", count: excellent, color: "#059669" },
        { label: "Giỏi", count: good, color: "#2563EB" },
        { label: "Khá", count: fair, color: "#D97706" },
      ],
    };
  }

  // 4. Top 10 giảng viên theo giờ quy đổi / tiết kế hoạch
  const topLecturersWorkload = [...workloadItems]
    .sort((a, b) => {
      const ha = a.planned_equivalent_hours ?? -1;
      const hb = b.planned_equivalent_hours ?? -1;
      if (hb !== ha) return hb - ha;
      return b.scheduled_periods - a.scheduled_periods;
    })
    .slice(0, 10)
    .map((item) => {
      const sv = lecturerSurveyMap.get(item.lecturer_id);
      const completionPct =
        item.planned_equivalent_hours !== null && item.adjusted_target !== null && item.adjusted_target > 0
          ? Math.round((item.planned_equivalent_hours / item.adjusted_target) * 100)
          : null;
      return {
        lecturer_id: item.lecturer_id,
        employee_code: item.employee_code,
        full_name: item.full_name,
        m1_status: item.m1_status,
        scheduled_periods: item.scheduled_periods,
        planned_equivalent_hours: item.planned_equivalent_hours,
        adjusted_target: item.adjusted_target,
        workload_status: item.workload_status,
        completion_pct: completionPct,
        survey_average: sv?.average_score ?? null,
        survey_rating: sv?.rating_label ?? null,
      };
    });

  // 5. Xu hướng tiết giảng theo tuần trong học kỳ
  const activeSemesterSessions = bundle.sessions.filter(
    (s) => s.status === "PLANNED" || s.status === "MAKEUP"
  );
  const weeklyTrend = [...bundle.weeks]
    .sort((a, b) => a.weekNo - b.weekNo)
    .map((w) => {
      const wStart = toDateOnly(w.startDate);
      const wEnd = toDateOnly(w.endDate);
      const inWeek =
        wStart && wEnd
          ? activeSemesterSessions.filter((s) => s.date >= wStart && s.date <= wEnd)
          : [];
      return {
        week_no: w.weekNo,
        label: `T${w.weekNo}`,
        planned_periods: inWeek.reduce((sum, s) => sum + (s.periodCount || 0), 0),
        sessions: inWeek.length,
      };
    });

  return NextResponse.json({
    semester: bundle.semester,
    weeks: bundle.weeks.map((w) => ({
      week_no: w.weekNo,
      start_date: w.startDate,
      end_date: w.endDate,
      label: w.label,
    })),
    selected_week: bundle.selectedWeek
      ? {
          week_no: bundle.selectedWeek.weekNo,
          start_date: bundle.selectedWeek.startDate,
          end_date: bundle.selectedWeek.endDate,
          label: bundle.selectedWeek.label,
        }
      : null,
    today_date_ict: bundle.todayIct,
    kpis: {
      total_directory_lecturers: lecturers.length,
      assigned_lecturers_count: assignedLecturerKeys.size,
      verified_m1_count: verifiedM1Count,
      week_planned_periods: weekPlannedPeriods,
      week_planned_sessions: activeWeekSessions.length,
      conflicts_count: bundle.conflicts.length,
      unresolved_assignments_count: unresolvedAssignmentsCount,
    },
    workload_kpis: wkKpis,
    daily_distribution: dailyDistribution,
    personnel_breakdown: personnelBreakdown,
    workload_status_breakdown: workloadStatusBreakdown,
    survey_summary: surveySummary,
    top_lecturers_workload: topLecturersWorkload,
    weekly_trend: weeklyTrend,
    conflicts: bundle.conflicts.slice(0, 25),
    pending_tasks: [
      ...(bundle.conflicts.length > 0
        ? [
            {
              id: "task-conflicts",
              title: "Xác minh xung đột lịch giảng dạy / phòng học",
              count: bundle.conflicts.length,
              severity: bundle.conflicts.some((c) => c.certainty === "DEFINITE_CONFLICT") ? "HIGH" : "MEDIUM",
              route: "/schedule",
            },
          ]
        : []),
      ...(unresolvedAssignmentsCount > 0
        ? [
            {
              id: "task-unresolved-lec",
              title: "Đối chiếu mã giảng viên chưa khớp danh mục nhân sự (D03)",
              count: unresolvedAssignmentsCount,
              severity: "MEDIUM",
              route: "/faculty",
            },
          ]
        : []),
      ...(unverifiedM1Count > 0
        ? [
            {
              id: "task-unverified-m1",
              title: "Giảng viên chưa xác minh phân loại M1 (D04)",
              count: unverifiedM1Count,
              severity: "MEDIUM",
              route: "/faculty?m1_status=UNKNOWN",
            },
          ]
        : []),
      ...(policyMissingCount > 0
        ? [
            {
              id: "task-policy-missing",
              title: "Hồ sơ thiếu chính sách quy đổi giờ chuẩn (D05)",
              count: policyMissingCount,
              severity: "MEDIUM",
              route: "/settings",
            },
          ]
        : []),
      ...(wkKpis && (wkKpis.under_target_count > 0 || wkKpis.over_target_count > 0)
        ? [
            {
              id: "task-target-alert",
              title: `Cảnh báo định mức (${wkKpis.under_target_count} thiếu / ${wkKpis.over_target_count} vượt)`,
              count: wkKpis.under_target_count + wkKpis.over_target_count,
              severity: wkKpis.over_max_limit_count > 0 ? "HIGH" : "MEDIUM",
              route: "/workload",
            },
          ]
        : []),
      ...(pendingBatchesCount > 0
        ? [
            {
              id: "task-pending-import",
              title: "Batch import Excel đang chờ phê duyệt áp dụng",
              count: pendingBatchesCount,
              severity: "HIGH",
              route: "/settings",
            },
          ]
        : []),
    ],
    as_of: bundle.asOf,
  });
}
