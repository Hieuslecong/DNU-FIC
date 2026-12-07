import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthContext, RoleCode } from "@/lib/auth";
import {
  AcademicWeekInput,
  AssignmentScheduleInput,
  expandScheduleForSemester,
  getTodayInHoChiMinh,
  ScheduleExceptionInput,
  ScheduledSession,
  toDateOnly,
} from "@/services/schedule/schedule-engine";
import { detectScheduleConflicts, DetectedConflict } from "@/services/schedule/conflict-detector";

export interface ResolvedSemesterScope {
  semester: {
    id: string;
    code: string;
    name: string;
    academicYearId: string;
    academicYearCode: string;
    startDate: string;
    endDate: string;
    status: string;
    isActive: boolean;
  } | null;
  weeks: AcademicWeekInput[];
  selectedWeek: AcademicWeekInput | null;
  todayIct: string;
  assignments: AssignmentScheduleInput[];
  sessions: ScheduledSession[];
  conflicts: DetectedConflict[];
  asOf: string;
}

export async function resolveTargetSemester(semesterId?: string | null) {
  const sem = semesterId
    ? await prisma.semester.findUnique({
        where: { id: semesterId },
        select: {
          id: true,
          code: true,
          name: true,
          academicYearId: true,
          startDate: true,
          endDate: true,
          status: true,
          isActive: true,
          academicYear: { select: { code: true } },
        },
      })
    : (await prisma.semester.findFirst({
        where: { isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          academicYearId: true,
          startDate: true,
          endDate: true,
          status: true,
          isActive: true,
          academicYear: { select: { code: true } },
        },
      })) ??
      (await prisma.semester.findFirst({
        orderBy: { startDate: "desc" },
        select: {
          id: true,
          code: true,
          name: true,
          academicYearId: true,
          startDate: true,
          endDate: true,
          status: true,
          isActive: true,
          academicYear: { select: { code: true } },
        },
      }));

  return sem;
}

export function selectActiveOrRequestedWeek(
  weeks: AcademicWeekInput[],
  requestedWeekNo: number | null,
  todayIct: string
): AcademicWeekInput | null {
  if (weeks.length === 0) return null;
  if (requestedWeekNo !== null) {
    const found = weeks.find((w) => w.weekNo === requestedWeekNo);
    if (found) return found;
  }
  const containingToday = weeks.find((w) => {
    const s = toDateOnly(w.startDate);
    const e = toDateOnly(w.endDate);
    return Boolean(s && e && todayIct >= s && todayIct <= e);
  });
  return containingToday ?? weeks[0];
}

export async function loadSemesterScheduleBundle(params: {
  auth: AuthContext;
  semesterId?: string | null;
  weekNo?: number | null;
  departmentIdFilter?: string | null;
  lecturerIdFilter?: string | null;
  onlyResolvedLecturers?: boolean;
  weekOnly?: boolean;
  skipConflicts?: boolean;
}): Promise<ResolvedSemesterScope> {
  const sem = await resolveTargetSemester(params.semesterId);
  const todayIct = getTodayInHoChiMinh();

  if (!sem) {
    return {
      semester: null,
      weeks: [],
      selectedWeek: null,
      todayIct,
      assignments: [],
      sessions: [],
      conflicts: [],
      asOf: new Date().toISOString(),
    };
  }

  const weeksRaw = await prisma.academicWeek.findMany({
    where: { semesterId: sem.id },
    select: { id: true, weekNo: true, startDate: true, endDate: true, label: true },
    orderBy: { weekNo: "asc" },
  });

  const weeks: AcademicWeekInput[] = weeksRaw.map((w) => ({
    id: w.id,
    weekNo: w.weekNo,
    startDate: toDateOnly(w.startDate) ?? "",
    endDate: toDateOnly(w.endDate) ?? "",
    label: w.label,
  }));

  const selectedWeek = selectActiveOrRequestedWeek(weeks, params.weekNo ?? null, todayIct);

  // Push exact RBAC & Department scope into PostgreSQL WHERE clause
  const deptIds = params.auth.authorizedDepartmentIds();
  const isSelfLecturerOnly =
    params.auth.roles.size === 1 && params.auth.roles.has(RoleCode.LECTURER);

  const andClauses: Prisma.TeachingAssignmentWhereInput[] = [
    { semesterId: sem.id },
    { status: "ACTIVE" },
  ];

  if (isSelfLecturerOnly) {
    if (!params.auth.user.lecturerId) {
      return {
        semester: {
          id: sem.id,
          code: sem.code,
          name: sem.name,
          academicYearId: sem.academicYearId,
          academicYearCode: sem.academicYear.code,
          startDate: toDateOnly(sem.startDate) ?? "",
          endDate: toDateOnly(sem.endDate) ?? "",
          status: sem.status,
          isActive: sem.isActive,
        },
        weeks,
        selectedWeek,
        todayIct,
        assignments: [],
        sessions: [],
        conflicts: [],
        asOf: new Date().toISOString(),
      };
    }
    andClauses.push({ lecturerId: params.auth.user.lecturerId });
  } else if (deptIds !== null) {
    const scopeOr: Prisma.TeachingAssignmentWhereInput[] = [];
    if (deptIds.length > 0) {
      scopeOr.push({ lecturer: { is: { departmentId: { in: deptIds } } } });
      scopeOr.push({
        AND: [
          { OR: [{ lecturerId: null }, { lecturer: { is: { departmentId: null } } }] },
          { departmentId: { in: deptIds } },
        ],
      });
    }
    if (params.auth.user.lecturerId) {
      scopeOr.push({ lecturerId: params.auth.user.lecturerId });
    }
    if (scopeOr.length === 0) {
      return {
        semester: {
          id: sem.id,
          code: sem.code,
          name: sem.name,
          academicYearId: sem.academicYearId,
          academicYearCode: sem.academicYear.code,
          startDate: toDateOnly(sem.startDate) ?? "",
          endDate: toDateOnly(sem.endDate) ?? "",
          status: sem.status,
          isActive: sem.isActive,
        },
        weeks,
        selectedWeek,
        todayIct,
        assignments: [],
        sessions: [],
        conflicts: [],
        asOf: new Date().toISOString(),
      };
    }
    andClauses.push({ OR: scopeOr });
  }

  if (params.departmentIdFilter && !isSelfLecturerOnly) {
    andClauses.push({
      OR: [
        { lecturer: { is: { departmentId: params.departmentIdFilter } } },
        { AND: [{ lecturerId: null }, { departmentId: params.departmentIdFilter }] },
      ],
    });
  }

  if (params.lecturerIdFilter) {
    andClauses.push({ lecturerId: params.lecturerIdFilter });
  } else if (params.onlyResolvedLecturers) {
    andClauses.push({ lecturerId: { not: null } });
  }

  const [assignmentsRaw, exceptionsRaw] = await Promise.all([
    prisma.teachingAssignment.findMany({
      where: { AND: andClauses },
      select: {
        id: true,
        semesterId: true,
        businessKey: true,
        courseSectionId: true,
        lecturerId: true,
        lecturerCodeRaw: true,
        lecturerNameRaw: true,
        departmentId: true,
        departmentCodeRaw: true,
        roomId: true,
        dayOfWeek: true,
        sessionOfDay: true,
        startPeriod: true,
        periodCount: true,
        plannedPeriods: true,
        startDate: true,
        endDate: true,
        phaseType: true,
        sourceSheet: true,
        sourceRow: true,
        status: true,
        metadataJson: true,
        courseSection: {
          select: {
            code: true,
            studentCount: true,
            course: { select: { code: true, name: true } },
            academicClass: { select: { code: true } },
          },
        },
        room: { select: { code: true, campus: true } },
        lecturer: { select: { id: true, departmentId: true } },
      },
      orderBy: [{ sourceRow: "asc" }],
    }),
    prisma.scheduleException.findMany({
      where: { semesterId: sem.id },
      select: {
        id: true,
        semesterId: true,
        assignmentId: true,
        exceptionType: true,
        originalDate: true,
        newDate: true,
        newSessionOfDay: true,
        reason: true,
        newRoom: { select: { code: true } },
      },
    }),
  ]);

  // Defense-in-depth RBAC scope verification
  const scopedRaw = assignmentsRaw.filter((a) => {
    if (isSelfLecturerOnly) {
      return Boolean(params.auth.user.lecturerId && a.lecturerId === params.auth.user.lecturerId);
    }
    if (deptIds !== null) {
      const effectiveDeptId = a.lecturer?.departmentId ?? a.departmentId;
      if (effectiveDeptId && deptIds.includes(effectiveDeptId)) {
        // allowed
      } else if (params.auth.user.lecturerId && a.lecturerId === params.auth.user.lecturerId) {
        // allowed
      } else {
        return false;
      }
    }
    if (params.departmentIdFilter) {
      const matchHome = a.lecturer?.departmentId === params.departmentIdFilter;
      const matchCourseDept = !a.lecturerId && a.departmentId === params.departmentIdFilter;
      if (!matchHome && !matchCourseDept) return false;
    }
    return true;
  });

  const assignments: AssignmentScheduleInput[] = scopedRaw.map((a) => ({
    id: a.id,
    semesterId: a.semesterId,
    businessKey: a.businessKey,
    courseSectionId: a.courseSectionId,
    courseCode: a.courseSection.course.code,
    courseName: a.courseSection.course.name,
    sectionCode: a.courseSection.code,
    classCode: a.courseSection.academicClass?.code ?? null,
    lecturerId: a.lecturerId,
    lecturerCodeRaw: a.lecturerCodeRaw,
    lecturerNameRaw: a.lecturerNameRaw,
    departmentId: a.departmentId,
    departmentCodeRaw: a.departmentCodeRaw,
    roomId: a.roomId,
    roomCode: a.room?.code ?? null,
    buildingRaw: a.room?.campus ?? null,
    dayOfWeek: a.dayOfWeek,
    sessionOfDay: a.sessionOfDay,
    startPeriod: a.startPeriod,
    periodCount: a.periodCount,
    plannedPeriods: a.plannedPeriods !== null ? Number(a.plannedPeriods) : null,
    startDate: a.startDate,
    endDate: a.endDate,
    phaseType: a.phaseType,
    sourceSheet: a.sourceSheet,
    sourceRow: a.sourceRow,
    status: a.status,
    studentCount: a.courseSection.studentCount,
    metadataJson: a.metadataJson,
  }));

  const exceptions: ScheduleExceptionInput[] = exceptionsRaw.map((ex) => ({
    id: ex.id,
    semesterId: ex.semesterId,
    assignmentId: ex.assignmentId,
    exceptionType: ex.exceptionType,
    originalDate: ex.originalDate,
    newDate: ex.newDate,
    newSessionOfDay: ex.newSessionOfDay,
    newRoomCode: ex.newRoom?.code ?? null,
    reason: ex.reason,
  }));

  const windowStartDate =
    params.weekOnly && selectedWeek ? toDateOnly(selectedWeek.startDate) : null;
  const windowEndDate =
    params.weekOnly && selectedWeek ? toDateOnly(selectedWeek.endDate) : null;

  const sessions = expandScheduleForSemester({
    assignments,
    weeks,
    exceptions,
    windowStartDate,
    windowEndDate,
  });
  const conflicts = params.skipConflicts ? [] : detectScheduleConflicts({ assignments, sessions });

  return {
    semester: {
      id: sem.id,
      code: sem.code,
      name: sem.name,
      academicYearId: sem.academicYearId,
      academicYearCode: sem.academicYear.code,
      startDate: toDateOnly(sem.startDate) ?? "",
      endDate: toDateOnly(sem.endDate) ?? "",
      status: sem.status,
      isActive: sem.isActive,
    },
    weeks,
    selectedWeek,
    todayIct,
    assignments,
    sessions,
    conflicts,
    asOf: new Date().toISOString(),
  };
}
