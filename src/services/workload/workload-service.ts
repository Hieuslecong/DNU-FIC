import { AuthContext, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadSemesterScheduleBundle, ResolvedSemesterScope } from "@/services/schedule/semester-data";
import {
  buildScheduleEventKey,
  calculateLecturerWorkloads,
  ConfirmationRecordInput,
  LecturerWorkloadInput,
  LecturerWorkloadResult,
  PolicyRecordInput,
} from "@/services/workload/workload-calculator";
import { toDateOnly } from "@/services/schedule/schedule-engine";
import { addDec, DEC_ZERO, decToNumber, toDec } from "@/services/workload/decimal-math";
import { normalizeEmploymentCategory } from "@/services/workload/policy-schema";

export async function computeSemesterWorkloadReport(params: {
  auth: AuthContext;
  semesterId?: string | null;
  academicYearId?: string | null;
  weekNo?: number | null;
  departmentId?: string | null;
  m1Status?: string | null;
  statusFilter?: string | null;
  previewPolicy?: PolicyRecordInput | null;
  allowSyntheticPolicies?: boolean;
  preloadedBundle?: ResolvedSemesterScope | null;
  lecturerIdFilter?: string | null;
}) {
  let bundle = params.preloadedBundle ?? null;
  if (!bundle) {
    // If academicYearId specified without semesterId, resolve latest active semester in that academic year
    let targetSemesterId = params.semesterId ?? null;
    if (!targetSemesterId && params.academicYearId) {
      const semInYear =
        (await prisma.semester.findFirst({
          where: { academicYearId: params.academicYearId, isActive: true },
          select: { id: true },
        })) ??
        (await prisma.semester.findFirst({
          where: { academicYearId: params.academicYearId },
          orderBy: { startDate: "desc" },
          select: { id: true },
        }));
      if (semInYear) targetSemesterId = semInYear.id;
    }

    bundle = await loadSemesterScheduleBundle({
      auth: params.auth,
      semesterId: targetSemesterId,
      weekNo: params.weekNo ?? null,
      departmentIdFilter: params.departmentId ?? null,
      skipConflicts: true,
    });
  }

  if (!bundle.semester) {
    return {
      forbidden: false as const,
      semester: null,
      academic_year_id: null,
      weeks: [],
      selected_week: null,
      kpis: {
        total_assigned_periods: 0,
        total_scheduled_periods: 0,
        total_confirmed_periods: 0,
        total_planned_equivalent_hours: null as number | null,
        total_confirmed_equivalent_hours: null as number | null,
        under_target_count: 0,
        over_target_count: 0,
        over_max_limit_count: 0,
        incomplete_data_count: 0,
        policy_not_configured_count: 0,
        unverified_m1_count: 0,
      },
      items: [] as LecturerWorkloadResult[],
      charts: {
        stacked_by_category: [] as Array<{
          category: string;
          planned_periods: number;
          confirmed_periods: number;
          planned_hours: number;
          confirmed_hours: number;
        }>,
        weekly_trend: [] as Array<{
          week_no: number;
          planned_periods: number;
          confirmed_periods: number;
          cumulative_planned: number;
          cumulative_confirmed: number;
        }>,
        planned_vs_confirmed: [] as Array<{
          lecturer: string;
          planned_periods: number;
          confirmed_periods: number;
        }>,
      },
      as_of: bundle.asOf,
    };
  }

  const deptIds = params.auth.authorizedDepartmentIds();
  if (params.departmentId && deptIds !== null && !deptIds.includes(params.departmentId)) {
    return { forbidden: true as const };
  }

  const semRecord = bundle.semester;

  // Load scoped lecturers
  const lecWhere: Record<string, unknown> = {};
  if (params.lecturerIdFilter) {
    lecWhere.id = params.lecturerIdFilter;
  } else if (deptIds !== null) {
    if (deptIds.length > 0) lecWhere.departmentId = params.departmentId ?? { in: deptIds };
    else if (params.auth.user.lecturerId) lecWhere.id = params.auth.user.lecturerId;
    else lecWhere.id = "00000000-0000-0000-0000-000000000000";
  } else if (
    params.auth.roles.size === 1 &&
    params.auth.roles.has(RoleCode.LECTURER) &&
    params.auth.user.lecturerId
  ) {
    lecWhere.id = params.auth.user.lecturerId;
  } else if (params.departmentId) {
    lecWhere.departmentId = params.departmentId;
  }

  const [lecturersRaw, policiesRaw, confirmationsRaw] = await Promise.all([
    prisma.lecturer.findMany({
      where: lecWhere,
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        departmentId: true,
        isSynthetic: true,
        department: { select: { name: true } },
        semesterProfiles: {
          where: { semesterId: semRecord.id },
          orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
          take: 1,
          select: { m1Status: true, verificationStatus: true },
        },
        users: {
          select: {
            scopes: { select: { role: { select: { code: true } } } },
          },
        },
      },
      orderBy: [{ fullName: "asc" }],
    }),
    prisma.policyVersion.findMany({
      where: {
        OR: [{ semesterId: semRecord.id }, { academicYearId: semRecord.academicYearId }],
      },
      orderBy: [{ versionNo: "desc" }, { createdAt: "desc" }],
    }),
    prisma.teachingConfirmation.findMany({
      where: params.lecturerIdFilter
        ? { semesterId: semRecord.id, lecturerId: params.lecturerIdFilter }
        : { semesterId: semRecord.id },
      select: {
        id: true,
        eventKey: true,
        assignmentId: true,
        sessionDate: true,
        sessionOfDay: true,
        lecturerId: true,
        plannedPeriods: true,
        actualPeriods: true,
        status: true,
        linkedOriginalEventKey: true,
      },
    }),
  ]);

  const assignmentsWithCount = bundle.assignments.map((a) => ({
    ...a,
    studentCount: a.studentCount ?? null,
  }));

  const lecturerInputs: LecturerWorkloadInput[] = lecturersRaw.map((l) => {
    const profile = l.semesterProfiles[0] ?? null;
    const roleCodes = Array.from(
      new Set(l.users.flatMap((u) => u.scopes.map((sc) => sc.role.code)))
    );
    return {
      id: l.id,
      employeeCode: l.employeeCode,
      fullName: l.fullName,
      departmentId: l.departmentId,
      departmentName: l.department?.name ?? null,
      m1Status: profile?.m1Status ?? "UNKNOWN",
      verificationStatus: profile?.verificationStatus ?? "UNVERIFIED",
      roleCodes,
      isSynthetic: l.isSynthetic,
    };
  });

  const policyInputs: PolicyRecordInput[] = policiesRaw.map((p) => ({
    id: p.id,
    name: p.name,
    policyType: p.policyType,
    scopeType: p.scopeType,
    academicYearId: p.academicYearId,
    semesterId: p.semesterId,
    employmentCategory: p.employmentCategory,
    versionNo: p.versionNo,
    status: p.status,
    configJson: p.configJson,
    sourceDocument: p.sourceDocument,
    effectiveFrom: p.effectiveFrom,
    effectiveTo: p.effectiveTo,
    isSynthetic: p.isSynthetic,
  }));

  const confInputs: ConfirmationRecordInput[] = confirmationsRaw.map((c) => ({
    id: c.id,
    eventKey: c.eventKey,
    assignmentId: c.assignmentId,
    sessionDate: c.sessionDate,
    sessionOfDay: c.sessionOfDay,
    lecturerId: c.lecturerId,
    plannedPeriods: Number(c.plannedPeriods),
    actualPeriods: Number(c.actualPeriods),
    status: c.status,
    linkedOriginalEventKey: c.linkedOriginalEventKey,
  }));

  // Compute full-semester metrics for KPIs/charts and optional week filter
  const allResults = calculateLecturerWorkloads({
    lecturers: lecturerInputs,
    assignments: assignmentsWithCount,
    sessions: bundle.sessions,
    confirmations: confInputs,
    policies: policyInputs,
    semesterId: semRecord.id,
    academicYearId: semRecord.academicYearId,
    referenceDate: toDateOnly(semRecord.startDate) ?? bundle.todayIct,
    weekNoFilter: params.weekNo ?? null,
    includeDraftPreviewPolicy: params.previewPolicy ?? null,
    allowSyntheticPolicies: params.allowSyntheticPolicies ?? true,
  });

  let filtered = allResults;
  if (params.m1Status) {
    filtered = filtered.filter(
      (r) => normalizeEmploymentCategory(r.m1_status) === normalizeEmploymentCategory(params.m1Status)
    );
  }
  if (params.statusFilter) {
    filtered = filtered.filter((r) => r.workload_status === params.statusFilter);
  }

  // Exact Decimal summation for KPI totals
  let totalAssignedDec = DEC_ZERO;
  let totalScheduledDec = DEC_ZERO;
  let totalConfirmedDec = DEC_ZERO;
  let totalPlannedHoursDec = DEC_ZERO;
  let totalConfirmedHoursDec = DEC_ZERO;
  let hasAnyHours = false;

  for (const r of allResults) {
    totalAssignedDec = addDec(totalAssignedDec, toDec(r.assigned_periods));
    totalScheduledDec = addDec(totalScheduledDec, toDec(r.scheduled_periods));
    totalConfirmedDec = addDec(totalConfirmedDec, toDec(r.confirmed_periods));
    if (r.planned_equivalent_hours !== null) {
      hasAnyHours = true;
      totalPlannedHoursDec = addDec(totalPlannedHoursDec, toDec(r.planned_equivalent_hours));
    }
    if (r.confirmed_equivalent_hours !== null) {
      totalConfirmedHoursDec = addDec(totalConfirmedHoursDec, toDec(r.confirmed_equivalent_hours));
    }
  }

  // Chart 1: Stacked by M1 category
  const byCategoryMap = new Map<
    string,
    { category: string; planned_periods: number; confirmed_periods: number; planned_hours: number; confirmed_hours: number }
  >();
  for (const r of allResults) {
    const cat = normalizeEmploymentCategory(r.m1_status);
    const cur = byCategoryMap.get(cat) ?? {
      category: cat,
      planned_periods: 0,
      confirmed_periods: 0,
      planned_hours: 0,
      confirmed_hours: 0,
    };
    cur.planned_periods = decToNumber(addDec(toDec(cur.planned_periods), toDec(r.assigned_periods)), 2);
    cur.confirmed_periods = decToNumber(addDec(toDec(cur.confirmed_periods), toDec(r.confirmed_periods)), 2);
    cur.planned_hours = decToNumber(addDec(toDec(cur.planned_hours), toDec(r.planned_equivalent_hours ?? 0)), 2);
    cur.confirmed_hours = decToNumber(addDec(toDec(cur.confirmed_hours), toDec(r.confirmed_equivalent_hours ?? 0)), 2);
    byCategoryMap.set(cat, cur);
  }

  // Chart 2 & 3: Weekly trend & cumulative workload
  const confByEvent = new Map(confInputs.map((c) => [c.eventKey, c]));
  const assignmentMap = new Map(assignmentsWithCount.map((a) => [a.id, a]));
  const weekBuckets = new Map<number, { planned: bigint; confirmed: bigint }>();
  for (const w of bundle.weeks) {
    weekBuckets.set(w.weekNo, { planned: DEC_ZERO, confirmed: DEC_ZERO });
  }
  for (const s of bundle.sessions) {
    if (s.weekNo === null) continue;
    const isMakeup = s.status === "MAKEUP";
    const ek = buildScheduleEventKey(
      assignmentMap.get(s.assignmentId)?.businessKey ?? s.assignmentId,
      s.date,
      isMakeup
    );
    const conf = confByEvent.get(ek);
    const effStatus = conf?.status ?? s.status;
    if (effStatus === "CANCELLED" || effStatus === "RESCHEDULED") continue;

    const bucket = weekBuckets.get(s.weekNo) ?? { planned: DEC_ZERO, confirmed: DEC_ZERO };
    bucket.planned = addDec(bucket.planned, toDec(s.periodCount || 0));
    if (conf?.status === "CONFIRMED") {
      bucket.confirmed = addDec(bucket.confirmed, toDec(conf.actualPeriods));
    }
    weekBuckets.set(s.weekNo, bucket);
  }

  let cumPlanned = DEC_ZERO;
  let cumConfirmed = DEC_ZERO;
  const weeklyTrend = Array.from(weekBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([weekNo, b]) => {
      cumPlanned = addDec(cumPlanned, b.planned);
      cumConfirmed = addDec(cumConfirmed, b.confirmed);
      return {
        week_no: weekNo,
        planned_periods: decToNumber(b.planned, 2),
        confirmed_periods: decToNumber(b.confirmed, 2),
        cumulative_planned: decToNumber(cumPlanned, 2),
        cumulative_confirmed: decToNumber(cumConfirmed, 2),
      };
    });

  // Chart 4: Planned vs Confirmed top lecturers
  const plannedVsConfirmed = [...allResults]
    .sort((a, b) => b.assigned_periods - a.assigned_periods)
    .slice(0, 10)
    .map((r) => ({
      lecturer: r.full_name,
      planned_periods: r.assigned_periods,
      confirmed_periods: r.confirmed_periods,
    }));

  return {
    forbidden: false as const,
    semester: bundle.semester,
    academic_year_id: semRecord.academicYearId,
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
    kpis: {
      total_assigned_periods: decToNumber(totalAssignedDec, 2),
      total_scheduled_periods: decToNumber(totalScheduledDec, 2),
      total_confirmed_periods: decToNumber(totalConfirmedDec, 2),
      total_planned_equivalent_hours: hasAnyHours ? decToNumber(totalPlannedHoursDec, 2) : null,
      total_confirmed_equivalent_hours: hasAnyHours ? decToNumber(totalConfirmedHoursDec, 2) : null,
      under_target_count: allResults.filter((r) => r.workload_status === "UNDER_TARGET").length,
      over_target_count: allResults.filter((r) => r.workload_status === "OVER_TARGET").length,
      over_max_limit_count: allResults.filter((r) => r.workload_status === "OVER_MAX_LIMIT").length,
      incomplete_data_count: allResults.filter((r) => r.workload_status === "INCOMPLETE_DATA").length,
      policy_not_configured_count: allResults.filter(
        (r) => r.workload_status === "POLICY_NOT_CONFIGURED"
      ).length,
      unverified_m1_count: allResults.filter(
        (r) => normalizeEmploymentCategory(r.m1_status) === "UNKNOWN"
      ).length,
    },
    items: filtered,
    charts: {
      stacked_by_category: Array.from(byCategoryMap.values()),
      weekly_trend: weeklyTrend,
      planned_vs_confirmed: plannedVsConfirmed,
    },
    as_of: bundle.asOf,
  };
}
