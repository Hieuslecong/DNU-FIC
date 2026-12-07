export const APP_TIMEZONE = "Asia/Ho_Chi_Minh";

export interface AcademicWeekInput {
  id: string;
  weekNo: number;
  startDate: Date | string;
  endDate: Date | string;
  label: string | null;
}

export interface AssignmentScheduleInput {
  id: string;
  semesterId: string;
  businessKey: string;
  courseSectionId: string;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  classCode: string | null;
  lecturerId: string | null;
  lecturerCodeRaw: string | null;
  lecturerNameRaw: string | null;
  departmentId: string | null;
  departmentCodeRaw: string | null;
  roomId: string | null;
  roomCode: string | null;
  buildingRaw: string | null;
  dayOfWeek: number | null; // 2=Mon .. 7=Sat, 8=Sun
  sessionOfDay: string | null; // Sáng / Chiều / Tối
  startPeriod: number | null;
  periodCount: number | null;
  plannedPeriods: number | null;
  startDate: Date | string | null;
  endDate: Date | string | null;
  phaseType: string; // THEORY, PRACTICE, COMBINED, UNSCHEDULED
  sourceSheet: string;
  sourceRow: number;
  status: string; // ACTIVE, INACTIVE_NOT_IN_FILE, ROLLED_BACK
  studentCount?: number | null;
  metadataJson?: unknown;
}

export interface ScheduleExceptionInput {
  id: string;
  semesterId: string;
  assignmentId: string | null;
  exceptionType: "HOLIDAY" | "CANCELLED" | "RESCHEDULED" | "MAKEUP" | string;
  originalDate: Date | string;
  newDate: Date | string | null;
  newSessionOfDay: string | null;
  newRoomCode?: string | null;
  reason: string | null;
}

export interface ScheduledSession {
  sessionId: string;
  assignmentId: string;
  semesterId: string;
  date: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh calendar
  dayOfWeek: number; // 2=Mon .. 7=Sat, 8=Sun
  weekNo: number | null;
  weekLabel: string | null;
  sessionOfDay: string; // Sáng | Chiều | Tối | Chưa rõ
  startPeriod: number | null;
  periodCount: number;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  classCode: string | null;
  lecturerId: string | null;
  lecturerCodeRaw: string | null;
  lecturerNameRaw: string | null;
  departmentCodeRaw: string | null;
  roomCode: string | null;
  buildingRaw: string | null;
  phaseType: string;
  sourceSheet: string;
  sourceRow: number;
  status: "PLANNED" | "CANCELLED" | "RESCHEDULED" | "MAKEUP";
  exceptionReason: string | null;
}

/**
 * Returns today's calendar date (YYYY-MM-DD) strictly in Asia/Ho_Chi_Minh timezone.
 */
export function getTodayInHoChiMinh(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Extracts YYYY-MM-DD from either a date-only string or a Prisma @db.Date UTC-midnight Date
 * without allowing local timezone offsets to shift the calendar day.
 */
export function toDateOnly(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") {
    const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, "0");
  const d = String(value.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes DNU dayOfWeek (2=Mon .. 7=Sat, 8=Sun) for a date-only YYYY-MM-DD string.
 */
export function getDnuWeekdayFromDateOnly(dateOnly: string): number {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return utcDay === 0 ? 8 : utcDay + 1;
}

export function addDaysDateOnly(dateOnly: string, days: number): string {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toDateOnly(dt)!;
}

export function listDatesInRangeMatchingWeekday(
  startDateOnly: string | null,
  endDateOnly: string | null,
  dnuWeekday: number | null
): string[] {
  if (!startDateOnly || !endDateOnly || !dnuWeekday) return [];
  if (startDateOnly > endDateOnly) return [];
  const targetJsDay = dnuWeekday === 8 ? 0 : dnuWeekday - 1;
  if (targetJsDay < 0 || targetJsDay > 6) return [];

  const [sy, sm, sd] = startDateOnly.split("-").map(Number);
  const [ey, em, ed] = endDateOnly.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  const offsetDays = (targetJsDay - cur.getUTCDay() + 7) % 7;
  if (offsetDays > 0) {
    cur.setUTCDate(cur.getUTCDate() + offsetDays);
  }

  const result: string[] = [];
  while (cur <= end && result.length < 366) {
    result.push(toDateOnly(cur)!);
    cur.setUTCDate(cur.getUTCDate() + 7);
  }
  return result;
}

function findAcademicWeek(
  dateOnly: string,
  weeks: Array<{ weekNo: number; label: string | null; start: string; end: string }>
): { weekNo: number | null; weekLabel: string | null } {
  for (const w of weeks) {
    if (dateOnly >= w.start && dateOnly <= w.end) {
      return { weekNo: w.weekNo, weekLabel: w.label };
    }
  }
  return { weekNo: null, weekLabel: null };
}

function resolvePhaseDateWindows(assignment: AssignmentScheduleInput): Array<{
  start: string | null;
  end: string | null;
  phase: string;
}> {
  const meta = (assignment.metadataJson ?? {}) as {
    theory?: { startDate?: string | null; endDate?: string | null };
    practice?: { startDate?: string | null; endDate?: string | null };
  };

  if (assignment.phaseType === "COMBINED" && meta.theory?.startDate && meta.practice?.startDate) {
    return [
      {
        start: meta.theory.startDate,
        end: meta.theory.endDate ?? meta.theory.startDate,
        phase: "THEORY",
      },
      {
        start: meta.practice.startDate,
        end: meta.practice.endDate ?? meta.practice.startDate,
        phase: "PRACTICE",
      },
    ];
  }

  return [
    {
      start: toDateOnly(assignment.startDate),
      end: toDateOnly(assignment.endDate),
      phase: assignment.phaseType,
    },
  ];
}

/**
 * Expands active TeachingAssignments + ScheduleExceptions into calendar sessions.
 * Strictly preserves D01/D02/D06: never promotes past sessions to COMPLETED/ACTUAL.
 */
export function expandScheduleForSemester(params: {
  assignments: AssignmentScheduleInput[];
  weeks: AcademicWeekInput[];
  exceptions?: ScheduleExceptionInput[];
  windowStartDate?: string | null;
  windowEndDate?: string | null;
}): ScheduledSession[] {
  const winStart = params.windowStartDate ?? null;
  const winEnd = params.windowEndDate ?? null;
  const normalizedWeeks = params.weeks
    .map((w) => ({
      weekNo: w.weekNo,
      label: w.label,
      start: toDateOnly(w.startDate) ?? "",
      end: toDateOnly(w.endDate) ?? "",
    }))
    .filter((w) => Boolean(w.start && w.end))
    .sort((a, b) => a.weekNo - b.weekNo);

  const exceptions = params.exceptions ?? [];
  const globalHolidays = new Map<string, ScheduleExceptionInput>();
  const exceptionsByAssignmentDate = new Map<string, ScheduleExceptionInput[]>();
  const makeupByAssignment = new Map<string, ScheduleExceptionInput[]>();
  const rescheduledIntoWindowByAssignment = new Map<string, ScheduleExceptionInput[]>();

  for (const ex of exceptions) {
    const origDate = toDateOnly(ex.originalDate);
    if (!ex.assignmentId && ex.exceptionType === "HOLIDAY" && origDate) {
      globalHolidays.set(origDate, ex);
    } else if (ex.assignmentId) {
      if (ex.exceptionType === "MAKEUP") {
        const list = makeupByAssignment.get(ex.assignmentId) ?? [];
        list.push(ex);
        makeupByAssignment.set(ex.assignmentId, list);
      } else if (origDate) {
        const k = `${ex.assignmentId}|${origDate}`;
        const list = exceptionsByAssignmentDate.get(k) ?? [];
        list.push(ex);
        exceptionsByAssignmentDate.set(k, list);

        if (ex.exceptionType === "RESCHEDULED" && (winStart || winEnd)) {
          const targetDate = toDateOnly(ex.newDate);
          const origOutside =
            Boolean(winStart && origDate < winStart) || Boolean(winEnd && origDate > winEnd);
          const targetInside =
            Boolean(targetDate) &&
            (!winStart || targetDate! >= winStart) &&
            (!winEnd || targetDate! <= winEnd);
          if (origOutside && targetInside) {
            const list2 = rescheduledIntoWindowByAssignment.get(ex.assignmentId) ?? [];
            list2.push(ex);
            rescheduledIntoWindowByAssignment.set(ex.assignmentId, list2);
          }
        }
      }
    }
  }

  const sessions: ScheduledSession[] = [];

  for (const a of params.assignments) {
    if (a.status !== "ACTIVE") continue;

    const windows = resolvePhaseDateWindows(a);
    const seenDatesForAssignment = new Set<string>();

    for (const win of windows) {
      let rangeStart = win.start;
      let rangeEnd = win.end;
      if (winStart && rangeStart && rangeStart < winStart) rangeStart = winStart;
      if (winEnd && rangeEnd && rangeEnd > winEnd) rangeEnd = winEnd;
      const dates = listDatesInRangeMatchingWeekday(rangeStart, rangeEnd, a.dayOfWeek);
      for (const dateOnly of dates) {
        if (seenDatesForAssignment.has(dateOnly)) continue;
        seenDatesForAssignment.add(dateOnly);

        const weekInfo = findAcademicWeek(dateOnly, normalizedWeeks);
        const holiday = globalHolidays.get(dateOnly);
        const rowExceptions = exceptionsByAssignmentDate.get(`${a.id}|${dateOnly}`) ?? [];

        let status: ScheduledSession["status"] = "PLANNED";
        let exceptionReason: string | null = null;

        if (holiday) {
          status = "CANCELLED";
          exceptionReason = holiday.reason ?? "Ngày nghỉ theo lịch nhà trường";
        }

        const cancelEx = rowExceptions.find((e) => e.exceptionType === "CANCELLED");
        if (cancelEx) {
          status = "CANCELLED";
          exceptionReason = cancelEx.reason ?? "Buổi học được hủy";
        }

        const reschedEx = rowExceptions.find((e) => e.exceptionType === "RESCHEDULED");
        if (reschedEx) {
          status = "RESCHEDULED";
          exceptionReason = reschedEx.reason ?? "Đã đổi sang lịch dạy bù";

          const targetDate = toDateOnly(reschedEx.newDate);
          if (targetDate) {
            const targetWeek = findAcademicWeek(targetDate, normalizedWeeks);
            sessions.push({
              sessionId: `${a.id}:${targetDate}:MAKEUP`,
              assignmentId: a.id,
              semesterId: a.semesterId,
              date: targetDate,
              dayOfWeek: getDnuWeekdayFromDateOnly(targetDate),
              weekNo: targetWeek.weekNo,
              weekLabel: targetWeek.weekLabel,
              sessionOfDay: reschedEx.newSessionOfDay ?? a.sessionOfDay ?? "Chưa rõ",
              startPeriod: a.startPeriod,
              periodCount: a.periodCount ?? 0,
              courseCode: a.courseCode,
              courseName: a.courseName,
              sectionCode: a.sectionCode,
              classCode: a.classCode,
              lecturerId: a.lecturerId,
              lecturerCodeRaw: a.lecturerCodeRaw,
              lecturerNameRaw: a.lecturerNameRaw,
              departmentCodeRaw: a.departmentCodeRaw,
              roomCode: reschedEx.newRoomCode ?? a.roomCode,
              buildingRaw: a.buildingRaw,
              phaseType: win.phase,
              sourceSheet: a.sourceSheet,
              sourceRow: a.sourceRow,
              status: "MAKEUP",
              exceptionReason: reschedEx.reason ?? `Dạy bù từ ngày ${dateOnly}`,
            });
          }
        }

        sessions.push({
          sessionId: `${a.id}:${dateOnly}`,
          assignmentId: a.id,
          semesterId: a.semesterId,
          date: dateOnly,
          dayOfWeek: a.dayOfWeek ?? getDnuWeekdayFromDateOnly(dateOnly),
          weekNo: weekInfo.weekNo,
          weekLabel: weekInfo.weekLabel,
          sessionOfDay: a.sessionOfDay ?? "Chưa rõ",
          startPeriod: a.startPeriod,
          periodCount: a.periodCount ?? 0,
          courseCode: a.courseCode,
          courseName: a.courseName,
          sectionCode: a.sectionCode,
          classCode: a.classCode,
          lecturerId: a.lecturerId,
          lecturerCodeRaw: a.lecturerCodeRaw,
          lecturerNameRaw: a.lecturerNameRaw,
          departmentCodeRaw: a.departmentCodeRaw,
          roomCode: a.roomCode,
          buildingRaw: a.buildingRaw,
          phaseType: win.phase,
          sourceSheet: a.sourceSheet,
          sourceRow: a.sourceRow,
          status,
          exceptionReason,
        });
      }
    }

    // Standalone MAKEUP exceptions & RESCHEDULED sessions moving into requested window
    for (const mk of makeupByAssignment.get(a.id) ?? []) {
      const targetDate = toDateOnly(mk.newDate ?? mk.originalDate);
      if (!targetDate) continue;
      if (winStart && targetDate < winStart) continue;
      if (winEnd && targetDate > winEnd) continue;
      const targetWeek = findAcademicWeek(targetDate, normalizedWeeks);
      sessions.push({
        sessionId: `${a.id}:${targetDate}:MAKEUP:${mk.id}`,
        assignmentId: a.id,
        semesterId: a.semesterId,
        date: targetDate,
        dayOfWeek: getDnuWeekdayFromDateOnly(targetDate),
        weekNo: targetWeek.weekNo,
        weekLabel: targetWeek.weekLabel,
        sessionOfDay: mk.newSessionOfDay ?? a.sessionOfDay ?? "Chưa rõ",
        startPeriod: a.startPeriod,
        periodCount: a.periodCount ?? 0,
        courseCode: a.courseCode,
        courseName: a.courseName,
        sectionCode: a.sectionCode,
        classCode: a.classCode,
        lecturerId: a.lecturerId,
        lecturerCodeRaw: a.lecturerCodeRaw,
        lecturerNameRaw: a.lecturerNameRaw,
        departmentCodeRaw: a.departmentCodeRaw,
        roomCode: mk.newRoomCode ?? a.roomCode,
        buildingRaw: a.buildingRaw,
        phaseType: a.phaseType,
        sourceSheet: a.sourceSheet,
        sourceRow: a.sourceRow,
        status: "MAKEUP",
        exceptionReason: mk.reason ?? "Buổi dạy bù bổ sung",
      });
    }
    for (const resEx of rescheduledIntoWindowByAssignment.get(a.id) ?? []) {
      const origDate = toDateOnly(resEx.originalDate) ?? "";
      const targetDate = toDateOnly(resEx.newDate);
      if (!targetDate) continue;
      const targetWeek = findAcademicWeek(targetDate, normalizedWeeks);
      sessions.push({
        sessionId: `${a.id}:${targetDate}:MAKEUP`,
        assignmentId: a.id,
        semesterId: a.semesterId,
        date: targetDate,
        dayOfWeek: getDnuWeekdayFromDateOnly(targetDate),
        weekNo: targetWeek.weekNo,
        weekLabel: targetWeek.weekLabel,
        sessionOfDay: resEx.newSessionOfDay ?? a.sessionOfDay ?? "Chưa rõ",
        startPeriod: a.startPeriod,
        periodCount: a.periodCount ?? 0,
        courseCode: a.courseCode,
        courseName: a.courseName,
        sectionCode: a.sectionCode,
        classCode: a.classCode,
        lecturerId: a.lecturerId,
        lecturerCodeRaw: a.lecturerCodeRaw,
        lecturerNameRaw: a.lecturerNameRaw,
        departmentCodeRaw: a.departmentCodeRaw,
        roomCode: resEx.newRoomCode ?? a.roomCode,
        buildingRaw: a.buildingRaw,
        phaseType: a.phaseType,
        sourceSheet: a.sourceSheet,
        sourceRow: a.sourceRow,
        status: "MAKEUP",
        exceptionReason: resEx.reason ?? `Dạy bù từ ngày ${origDate}`,
      });
    }
  }

  sessions.sort((x, y) => {
    if (x.date !== y.date) return x.date < y.date ? -1 : 1;
    if (x.sessionOfDay !== y.sessionOfDay) return x.sessionOfDay < y.sessionOfDay ? -1 : 1;
    return x.sectionCode < y.sectionCode ? -1 : x.sectionCode > y.sectionCode ? 1 : 0;
  });

  return sessions;
}
