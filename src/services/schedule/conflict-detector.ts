import {
  AssignmentScheduleInput,
  ScheduledSession,
  toDateOnly,
} from "@/services/schedule/schedule-engine";
import { normalizeKeyPart, normalizeNameKey } from "@/services/import/excel-parser";

export type ConflictType =
  | "LECTURER_CONFLICT"
  | "ROOM_CONFLICT"
  | "CLASS_CONFLICT"
  | "INVALID_SCHEDULE_RULE"
  | "DUPLICATE_CANDIDATE";

export type ConflictCertainty = "DEFINITE_CONFLICT" | "POTENTIAL_CONFLICT";

export interface DetectedConflict {
  id: string;
  type: ConflictType;
  certainty: ConflictCertainty;
  severity: "ERROR" | "WARNING";
  date: string | null;
  weekNo: number | null;
  sessionOfDay: string | null;
  assignmentIds: string[];
  sourceRefs: Array<{ sheet: string; row: number; sectionCode: string; courseCode: string }>;
  lecturerNames: string[];
  roomCode: string | null;
  classCode: string | null;
  reason: string;
}

function periodsOverlap(a: ScheduledSession, b: ScheduledSession): boolean {
  if (a.startPeriod !== null && b.startPeriod !== null && a.periodCount > 0 && b.periodCount > 0) {
    const aEnd = a.startPeriod + a.periodCount - 1;
    const bEnd = b.startPeriod + b.periodCount - 1;
    return a.startPeriod <= bEnd && b.startPeriod <= aEnd;
  }
  return false;
}

function isVirtualRoom(roomCode: string | null): boolean {
  if (!roomCode) return true;
  const norm = normalizeNameKey(roomCode);
  return norm.includes("ONLINE") || norm.includes("TRUC TUYEN") || norm.includes("ZOOM") || norm === "";
}

function assessSlotCertainty(items: ScheduledSession[], isResolvedEntity: boolean): ConflictCertainty {
  if (!isResolvedEntity) return "POTENTIAL_CONFLICT";
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (periodsOverlap(items[i], items[j])) return "DEFINITE_CONFLICT";
    }
  }
  const totalPeriods = items.reduce((sum, s) => sum + (s.periodCount || 0), 0);
  // Morning / Afternoon session max 5 standard periods; >5 total guarantees overlap
  const sess = items[0]?.sessionOfDay ?? "";
  if ((sess === "Sáng" || sess === "Chiều") && totalPeriods > 5) {
    return "DEFINITE_CONFLICT";
  }
  return "POTENTIAL_CONFLICT";
}

function activeSessionsOnly(sessions: ScheduledSession[]): ScheduledSession[] {
  return sessions.filter((s) => s.status === "PLANNED" || s.status === "MAKEUP");
}

function groupIntoSlots(
  sessions: ScheduledSession[],
  keyFn: (s: ScheduledSession) => string | null
): Map<string, ScheduledSession[]> {
  const map = new Map<string, ScheduledSession[]>();
  for (const s of sessions) {
    const entityKey = keyFn(s);
    if (!entityKey || !s.sessionOfDay || s.sessionOfDay === "Chưa rõ") continue;
    const slotKey = `${s.date}|${s.sessionOfDay}|${entityKey}`;
    const arr = map.get(slotKey) ?? [];
    arr.push(s);
    map.set(slotKey, arr);
  }
  return map;
}

/**
 * Pure conflict detection across assignments & expanded sessions.
 * Never mutates, deletes, or rewrites underlying teaching assignments.
 */
export function detectScheduleConflicts(params: {
  assignments: AssignmentScheduleInput[];
  sessions: ScheduledSession[];
}): DetectedConflict[] {
  const conflicts: DetectedConflict[] = [];
  const activeAssignments = params.assignments.filter((a) => a.status === "ACTIVE");

  // 1. Invalid schedule rules & unscheduled planned assignments
  for (const a of activeAssignments) {
    const start = toDateOnly(a.startDate);
    const end = toDateOnly(a.endDate);
    if (start && end && start > end) {
      conflicts.push({
        id: `INV_RANGE:${a.id}`,
        type: "INVALID_SCHEDULE_RULE",
        certainty: "DEFINITE_CONFLICT",
        severity: "ERROR",
        date: start,
        weekNo: null,
        sessionOfDay: a.sessionOfDay,
        assignmentIds: [a.id],
        sourceRefs: [
          { sheet: a.sourceSheet, row: a.sourceRow, sectionCode: a.sectionCode, courseCode: a.courseCode },
        ],
        lecturerNames: a.lecturerNameRaw ? [a.lecturerNameRaw] : [],
        roomCode: a.roomCode,
        classCode: a.classCode,
        reason: `Khoảng ngày không hợp lệ (${start} > ${end}) tại ${a.sourceSheet}#${a.sourceRow}.`,
      });
    } else if ((a.plannedPeriods ?? 0) > 0 && (!start || !end || !a.dayOfWeek || !a.sessionOfDay)) {
      conflicts.push({
        id: `INV_UNSCHED:${a.id}`,
        type: "INVALID_SCHEDULE_RULE",
        certainty: "POTENTIAL_CONFLICT",
        severity: "WARNING",
        date: start,
        weekNo: null,
        sessionOfDay: a.sessionOfDay,
        assignmentIds: [a.id],
        sourceRefs: [
          { sheet: a.sourceSheet, row: a.sourceRow, sectionCode: a.sectionCode, courseCode: a.courseCode },
        ],
        lecturerNames: a.lecturerNameRaw ? [a.lecturerNameRaw] : [],
        roomCode: a.roomCode,
        classCode: a.classCode,
        reason: `Phân công có ${a.plannedPeriods} tiết nhưng thiếu ngày/thứ/buổi hợp lệ để khai triển lịch.`,
      });
    }
  }

  // 2. Potential duplicate candidate assignments (identical slot & range for same section)
  const dupMap = new Map<string, AssignmentScheduleInput[]>();
  for (const a of activeAssignments) {
    const k = [
      a.courseCode,
      a.sectionCode,
      a.dayOfWeek ?? "",
      a.sessionOfDay ?? "",
      toDateOnly(a.startDate) ?? "",
      toDateOnly(a.endDate) ?? "",
    ].join("|");
    const arr = dupMap.get(k) ?? [];
    arr.push(a);
    dupMap.set(k, arr);
  }
  for (const [, group] of dupMap.entries()) {
    if (group.length > 1) {
      const a0 = group[0];
      conflicts.push({
        id: `DUP:${group.map((g) => g.id).join("+")}`,
        type: "DUPLICATE_CANDIDATE",
        certainty: "POTENTIAL_CONFLICT",
        severity: "WARNING",
        date: toDateOnly(a0.startDate),
        weekNo: null,
        sessionOfDay: a0.sessionOfDay,
        assignmentIds: group.map((g) => g.id),
        sourceRefs: group.map((g) => ({
          sheet: g.sourceSheet,
          row: g.sourceRow,
          sectionCode: g.sectionCode,
          courseCode: g.courseCode,
        })),
        lecturerNames: Array.from(new Set(group.map((g) => g.lecturerNameRaw).filter((x): x is string => Boolean(x)))),
        roomCode: a0.roomCode,
        classCode: a0.classCode,
        reason: `Có ${group.length} phân công cùng lớp học phần, thứ, buổi và khoảng ngày (nghi đồng giảng hoặc trùng lặp).`,
      });
    }
  }

  const active = activeSessionsOnly(params.sessions);

  // 3. Lecturer slot conflicts
  const lecSlots = groupIntoSlots(active, (s) => {
    if (s.lecturerId) return `ID:${s.lecturerId}`;
    if (s.lecturerCodeRaw) return `CODE:${normalizeKeyPart(s.lecturerCodeRaw)}`;
    if (s.lecturerNameRaw) return `NAME:${normalizeNameKey(s.lecturerNameRaw)}`;
    return null;
  });

  for (const [, slotItems] of lecSlots.entries()) {
    const distinctAssignments = new Set(slotItems.map((x) => x.assignmentId));
    if (distinctAssignments.size <= 1) continue;

    const s0 = slotItems[0];
    const hasStableIdentity = Boolean(s0.lecturerId || s0.lecturerCodeRaw);
    const certainty = assessSlotCertainty(slotItems, hasStableIdentity);

    conflicts.push({
      id: `LEC:${s0.date}:${s0.sessionOfDay}:${slotItems.map((x) => x.assignmentId).sort().join("+")}`,
      type: "LECTURER_CONFLICT",
      certainty,
      severity: certainty === "DEFINITE_CONFLICT" ? "ERROR" : "WARNING",
      date: s0.date,
      weekNo: s0.weekNo,
      sessionOfDay: s0.sessionOfDay,
      assignmentIds: Array.from(distinctAssignments),
      sourceRefs: slotItems.map((x) => ({
        sheet: x.sourceSheet,
        row: x.sourceRow,
        sectionCode: x.sectionCode,
        courseCode: x.courseCode,
      })),
      lecturerNames: Array.from(
        new Set(slotItems.map((x) => x.lecturerNameRaw).filter((x): x is string => Boolean(x)))
      ),
      roomCode: null,
      classCode: null,
      reason:
        certainty === "DEFINITE_CONFLICT"
          ? `Giảng viên ${s0.lecturerNameRaw ?? s0.lecturerCodeRaw} trùng lịch chắc chắn ngày ${s0.date} buổi ${s0.sessionOfDay}.`
          : `Nghi ngờ trùng lịch giảng viên ${s0.lecturerNameRaw ?? s0.lecturerCodeRaw} ngày ${s0.date} buổi ${s0.sessionOfDay} (chưa có khung giờ tiết cụ thể — D02).`,
    });
  }

  // 4. Room slot conflicts
  const roomSlots = groupIntoSlots(active, (s) =>
    isVirtualRoom(s.roomCode) ? null : normalizeKeyPart(s.roomCode)
  );
  for (const [, slotItems] of roomSlots.entries()) {
    const distinctSections = new Set(slotItems.map((x) => x.sectionCode));
    if (distinctSections.size <= 1) continue;

    const s0 = slotItems[0];
    const distinctCourses = new Set(slotItems.map((x) => x.courseCode));
    const certainty =
      distinctCourses.size === 1 ? "POTENTIAL_CONFLICT" : assessSlotCertainty(slotItems, true);

    conflicts.push({
      id: `ROOM:${s0.date}:${s0.sessionOfDay}:${s0.roomCode}:${slotItems.map((x) => x.assignmentId).sort().join("+")}`,
      type: "ROOM_CONFLICT",
      certainty,
      severity: certainty === "DEFINITE_CONFLICT" ? "ERROR" : "WARNING",
      date: s0.date,
      weekNo: s0.weekNo,
      sessionOfDay: s0.sessionOfDay,
      assignmentIds: Array.from(new Set(slotItems.map((x) => x.assignmentId))),
      sourceRefs: slotItems.map((x) => ({
        sheet: x.sourceSheet,
        row: x.sourceRow,
        sectionCode: x.sectionCode,
        courseCode: x.courseCode,
      })),
      lecturerNames: Array.from(
        new Set(slotItems.map((x) => x.lecturerNameRaw).filter((x): x is string => Boolean(x)))
      ),
      roomCode: s0.roomCode,
      classCode: null,
      reason:
        distinctCourses.size === 1
          ? `Phòng ${s0.roomCode} có ${distinctSections.size} lớp cùng mã môn ${s0.courseCode} ngày ${s0.date} (${s0.sessionOfDay}) — cần xác minh ghép lớp (D07).`
          : `Phòng ${s0.roomCode} bị xếp cho ${distinctSections.size} học phần khác nhau ngày ${s0.date} buổi ${s0.sessionOfDay}.`,
    });
  }

  // 5. Academic class slot conflicts
  const classSlots = groupIntoSlots(active, (s) =>
    s.classCode ? normalizeKeyPart(s.classCode) : null
  );
  for (const [, slotItems] of classSlots.entries()) {
    const distinctCourses = new Set(slotItems.map((x) => x.courseCode));
    if (distinctCourses.size <= 1) continue;

    const s0 = slotItems[0];
    const certainty = assessSlotCertainty(slotItems, true);
    conflicts.push({
      id: `CLASS:${s0.date}:${s0.sessionOfDay}:${s0.classCode}:${slotItems.map((x) => x.assignmentId).sort().join("+")}`,
      type: "CLASS_CONFLICT",
      certainty,
      severity: certainty === "DEFINITE_CONFLICT" ? "ERROR" : "WARNING",
      date: s0.date,
      weekNo: s0.weekNo,
      sessionOfDay: s0.sessionOfDay,
      assignmentIds: Array.from(new Set(slotItems.map((x) => x.assignmentId))),
      sourceRefs: slotItems.map((x) => ({
        sheet: x.sourceSheet,
        row: x.sourceRow,
        sectionCode: x.sectionCode,
        courseCode: x.courseCode,
      })),
      lecturerNames: Array.from(
        new Set(slotItems.map((x) => x.lecturerNameRaw).filter((x): x is string => Boolean(x)))
      ),
      roomCode: null,
      classCode: s0.classCode,
      reason: `Lớp ${s0.classCode} có ${distinctCourses.size} học phần khác nhau trùng buổi ${s0.sessionOfDay} ngày ${s0.date}.`,
    });
  }

  return conflicts;
}
