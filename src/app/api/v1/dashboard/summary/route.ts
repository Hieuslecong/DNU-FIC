import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
