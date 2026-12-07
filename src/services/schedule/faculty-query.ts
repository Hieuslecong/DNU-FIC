import { Prisma } from "@prisma/client";
import { AuthContext, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeSearchText } from "@/lib/vietnamese";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";

export interface FacultyDirectoryItem {
  id: string;
  employee_code: string | null;
  full_name: string;
  degree: string | null;
  specialization: string | null;
  department_id: string | null;
  department_code: string | null;
  department_name: string | null;
  unit_name: string | null;
  verified_status: string;
  m1_status: string;
  source_employment_raw: string | null;
  course_count: number;
  section_count: number;
  assigned_periods: number;
  week_periods: number;
  week_sessions: number;
  conflict_count: number;
  schedule_status: "HAS_SESSIONS" | "PLANNED_OTHER_WEEKS" | "NO_RECORD_UNKNOWN";
  needs_verification: boolean;
  standard_hours_forecast: null;
  target_hours: null;
  delta_hours: null;
  workload_status: "UNKNOWN";
  is_synthetic: boolean;
}

export async function queryFacultyDirectory(params: {
  auth: AuthContext;
  semesterId?: string | null;
  weekNo?: number | null;
  departmentId?: string | null;
  m1Status?: string | null;
  q?: string | null;
  sortBy?: string | null;
  sortDir?: string | null;
}) {
  const deptIds = params.auth.authorizedDepartmentIds();
  if (params.departmentId && deptIds !== null && !deptIds.includes(params.departmentId)) {
    return { forbidden: true as const, items: [] as FacultyDirectoryItem[], semester: null, selectedWeek: null, weeks: [], asOf: new Date().toISOString() };
  }

  const bundle = await loadSemesterScheduleBundle({
    auth: params.auth,
    semesterId: params.semesterId,
    weekNo: params.weekNo,
    departmentIdFilter: params.departmentId,
  });

  const where: Prisma.LecturerWhereInput = {};
  if (deptIds !== null) {
    if (deptIds.length > 0) {
      where.departmentId = params.departmentId ? params.departmentId : { in: deptIds };
    } else if (params.auth.user.lecturerId) {
      where.id = params.auth.user.lecturerId;
    } else {
      return {
        forbidden: false as const,
        items: [] as FacultyDirectoryItem[],
        semester: bundle.semester,
        selectedWeek: bundle.selectedWeek,
        weeks: bundle.weeks,
        asOf: bundle.asOf,
      };
    }
  } else if (params.auth.roles.size === 1 && params.auth.roles.has(RoleCode.LECTURER) && params.auth.user.lecturerId) {
    where.id = params.auth.user.lecturerId;
  } else if (params.departmentId) {
    where.departmentId = params.departmentId;
  }

  if (params.q) {
    const normQ = normalizeSearchText(params.q);
    where.OR = [
      { searchName: { contains: normQ, mode: "insensitive" } },
      { employeeCode: { contains: params.q, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.lecturer.findMany({
    where,
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      degree: true,
      specialization: true,
      departmentId: true,
      verifiedStatus: true,
      isSynthetic: true,
      department: { select: { code: true, name: true } },
      unit: { select: { name: true } },
      semesterProfiles: bundle.semester
        ? {
            where: { semesterId: bundle.semester.id },
            orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
            take: 1,
            select: { m1Status: true, sourceEmploymentRaw: true },
          }
        : false,
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
  });

  // Pre-aggregate assignments, week sessions, and conflicts per lecturerId
  const assignmentsByLec = new Map<string, typeof bundle.assignments>();
  for (const a of bundle.assignments) {
    if (!a.lecturerId) continue;
    const list = assignmentsByLec.get(a.lecturerId) ?? [];
    list.push(a);
    assignmentsByLec.set(a.lecturerId, list);
  }

  const weekNo = bundle.selectedWeek?.weekNo ?? null;
  const weekSessionsByLec = new Map<string, typeof bundle.sessions>();
  for (const s of bundle.sessions) {
    if (!s.lecturerId) continue;
    if (s.status !== "PLANNED" && s.status !== "MAKEUP") continue;
    if (weekNo !== null && s.weekNo !== weekNo) continue;
    const list = weekSessionsByLec.get(s.lecturerId) ?? [];
    list.push(s);
    weekSessionsByLec.set(s.lecturerId, list);
  }

  const conflictAssignmentIds = new Map<string, number>();
  for (const c of bundle.conflicts) {
    for (const aId of c.assignmentIds) {
      conflictAssignmentIds.set(aId, (conflictAssignmentIds.get(aId) ?? 0) + 1);
    }
  }

  let mapped: FacultyDirectoryItem[] = rows.map((lec) => {
    const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
    const profile = profiles[0] ?? null;
    const lecM1 = profile?.m1Status ?? "UNKNOWN";
    const lecAssignments = assignmentsByLec.get(lec.id) ?? [];
    const lecWeekSessions = weekSessionsByLec.get(lec.id) ?? [];

    const courseSet = new Set(lecAssignments.map((a) => a.courseCode));
    const sectionSet = new Set(lecAssignments.map((a) => a.sectionCode));
    const assignedPeriods = lecAssignments.reduce((sum, a) => sum + (a.plannedPeriods ?? 0), 0);
    const weekPeriods = lecWeekSessions.reduce((sum, s) => sum + (s.periodCount || 0), 0);
    const weekSessionsCount = lecWeekSessions.length;

    let conflictCount = 0;
    for (const a of lecAssignments) {
      if (conflictAssignmentIds.has(a.id)) conflictCount++;
    }

    const scheduleStatus: FacultyDirectoryItem["schedule_status"] =
      weekSessionsCount > 0
        ? "HAS_SESSIONS"
        : assignedPeriods > 0
          ? "PLANNED_OTHER_WEEKS"
          : "NO_RECORD_UNKNOWN";

    return {
      id: lec.id,
      employee_code: lec.employeeCode,
      full_name: lec.fullName,
      degree: lec.degree,
      specialization: lec.specialization,
      department_id: lec.departmentId,
      department_code: lec.department?.code ?? null,
      department_name: lec.department?.name ?? null,
      unit_name: lec.unit?.name ?? null,
      verified_status: lec.verifiedStatus,
      m1_status: lecM1,
      source_employment_raw: profile?.sourceEmploymentRaw ?? null,
      course_count: courseSet.size,
      section_count: sectionSet.size,
      assigned_periods: assignedPeriods,
      week_periods: weekPeriods,
      week_sessions: weekSessionsCount,
      conflict_count: conflictCount,
      schedule_status: scheduleStatus,
      needs_verification:
        lecM1 === "UNKNOWN" || lec.verifiedStatus !== "VERIFIED" || conflictCount > 0,
      standard_hours_forecast: null,
      target_hours: null,
      delta_hours: null,
      workload_status: "UNKNOWN",
      is_synthetic: lec.isSynthetic,
    };
  });

  if (params.m1Status) {
    mapped = mapped.filter((item) => item.m1_status === params.m1Status);
  }

  const dir = params.sortDir === "desc" ? -1 : 1;
  if (params.sortBy === "assigned_periods") {
    mapped.sort((a, b) => (a.assigned_periods - b.assigned_periods) * dir || a.full_name.localeCompare(b.full_name));
  } else if (params.sortBy === "week_periods") {
    mapped.sort((a, b) => (a.week_periods - b.week_periods) * dir || a.full_name.localeCompare(b.full_name));
  } else if (params.sortBy === "conflict_count") {
    mapped.sort((a, b) => (a.conflict_count - b.conflict_count) * dir || a.full_name.localeCompare(b.full_name));
  } else if (params.sortDir === "desc") {
    mapped.sort((a, b) => b.full_name.localeCompare(a.full_name));
  }

  return {
    forbidden: false as const,
    items: mapped,
    semester: bundle.semester,
    selectedWeek: bundle.selectedWeek,
    weeks: bundle.weeks,
    asOf: bundle.asOf,
  };
}
