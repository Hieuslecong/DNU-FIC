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
        include: { academicYear: true },
      })
    : (await prisma.semester.findFirst({
        where: { isActive: true },
        include: { academicYear: true },
      })) ??
      (await prisma.semester.findFirst({
        orderBy: { startDate: "desc" },
        include: { academicYear: true },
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

  const [weeksRaw, assignmentsRaw, exceptionsRaw] = await Promise.all([
    prisma.academicWeek.findMany({
      where: { semesterId: sem.id },
      orderBy: { weekNo: "asc" },
    }),
    prisma.teachingAssignment.findMany({
      where: { semesterId: sem.id, status: "ACTIVE" },
      include: {
        courseSection: {
          include: {
            course: true,
            academicClass: true,
          },
        },
        room: true,
        lecturer: {
          select: { id: true, departmentId: true },
        },
      },
      orderBy: [{ sourceRow: "asc" }],
    }),
    prisma.scheduleException.findMany({
      where: { semesterId: sem.id },
      include: { newRoom: true },
    }),
  ]);

  const weeks: AcademicWeekInput[] = weeksRaw.map((w) => ({
    id: w.id,
    weekNo: w.weekNo,
    startDate: toDateOnly(w.startDate) ?? "",
    endDate: toDateOnly(w.endDate) ?? "",
    label: w.label,
  }));

  const selectedWeek = selectActiveOrRequestedWeek(weeks, params.weekNo ?? null, todayIct);

  // Enforce RBAC & Department scope on loaded assignments
  const deptIds = params.auth.authorizedDepartmentIds();
  const isSelfLecturerOnly =
    params.auth.roles.size === 1 && params.auth.roles.has(RoleCode.LECTURER);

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

  const sessions = expandScheduleForSemester({ assignments, weeks, exceptions });
  const conflicts = detectScheduleConflicts({ assignments, sessions });

  return {
    semester: {
      id: sem.id,
      code: sem.code,
      name: sem.name,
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
