import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AuthContext, recordAuditLog, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { detectScheduleConflicts } from "@/services/schedule/conflict-detector";
import {
  expandScheduleForSemester,
  ScheduleExceptionInput,
  toDateOnly,
} from "@/services/schedule/schedule-engine";

function parseDateOnlyUtc(dateStr: string): Date {
  return new Date(`${dateStr.trim().slice(0, 10)}T00:00:00.000Z`);
}
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";

export const coordinationRequestSchema = z.object({
  semester_id: z.string().uuid(),
  action_type: z.enum([
    "ADD_ASSIGNMENT",
    "CHANGE_LECTURER",
    "RESCHEDULE",
    "CANCEL_SESSION",
    "MAKEUP_SESSION",
    "CHANGE_ROOM",
  ]),
  assignment_id: z.string().uuid().nullable().optional(),
  expected_version: z.number().int().min(1).optional(),
  new_lecturer_id: z.string().uuid().nullable().optional(),
  new_room_code: z.string().trim().max(64).nullable().optional(),
  original_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  new_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  new_session_of_day: z.enum(["Sáng", "Chiều", "Tối"]).nullable().optional(),
  // Fields for ADD_ASSIGNMENT
  course_code: z.string().trim().max(32).optional(),
  course_name: z.string().trim().max(255).optional(),
  section_code: z.string().trim().max(64).optional(),
  class_code: z.string().trim().max(64).nullable().optional(),
  day_of_week: z.number().int().min(2).max(8).nullable().optional(),
  session_of_day: z.enum(["Sáng", "Chiều", "Tối"]).nullable().optional(),
  start_period: z.number().int().min(1).max(15).nullable().optional(),
  period_count: z.number().int().min(1).max(10).nullable().optional(),
  planned_periods: z.number().min(1).max(300).nullable().optional(),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  end_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  reason: z.string().trim().min(3, "Lý do điều phối tối thiểu 3 ký tự.").max(1000),
});

export type CoordinationRequestInput = z.infer<typeof coordinationRequestSchema>;

function assertScopeForAssignment(
  auth: AuthContext,
  assignmentDeptId: string | null,
  lecturerDeptId: string | null
): boolean {
  const deptIds = auth.authorizedDepartmentIds();
  if (deptIds === null) return true;
  if (lecturerDeptId && deptIds.includes(lecturerDeptId)) return true;
  if (assignmentDeptId && deptIds.includes(assignmentDeptId)) return true;
  return false;
}

export async function previewCoordinationImpact(params: {
  auth: AuthContext;
  input: CoordinationRequestInput;
}) {
  const { auth, input } = params;
  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId: input.semester_id,
  });

  if (!bundle.semester) {
    return {
      status: 404 as const,
      code: "SEMESTER_NOT_FOUND",
      message: "Không tìm thấy học kỳ.",
    };
  }

  const targetAssignment = input.assignment_id
    ? bundle.assignments.find((a) => a.id === input.assignment_id) ?? null
    : null;

  if (input.action_type !== "ADD_ASSIGNMENT" && !targetAssignment) {
    return {
      status: 404 as const,
      code: "ASSIGNMENT_NOT_FOUND",
      message: "Không tìm thấy phân công giảng dạy trong phạm vi được phép.",
    };
  }

  let newLecturer: {
    id: string;
    fullName: string;
    employeeCode: string | null;
    departmentId: string | null;
  } | null = null;
  if (input.new_lecturer_id) {
    newLecturer = await prisma.lecturer.findUnique({
      where: { id: input.new_lecturer_id },
      select: { id: true, fullName: true, employeeCode: true, departmentId: true },
    });
    if (!newLecturer) {
      return {
        status: 404 as const,
        code: "LECTURER_NOT_FOUND",
        message: "Không tìm thấy giảng viên mới được chọn.",
      };
    }
  }

  const baselineConflicts = bundle.conflicts;
  const baselineIds = new Set(baselineConflicts.map((c) => c.id));

  // Load active ScheduleExceptions for simulation — NEVER auto-reschedule anything else
  const rawExceptions = await prisma.scheduleException.findMany({
    where: { semesterId: bundle.semester.id },
    include: { newRoom: { select: { code: true } } },
  });
  const simExceptions: ScheduleExceptionInput[] = rawExceptions.map((ex) => ({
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

  const simAssignments = bundle.assignments.map((a) => ({ ...a }));
  const simTargetId = targetAssignment?.id ?? "sim-new-assignment";

  if (input.action_type === "ADD_ASSIGNMENT") {
    const startD = input.start_date
      ? parseDateOnlyUtc(input.start_date)
      : parseDateOnlyUtc(bundle.semester.startDate);
    const endD = input.end_date
      ? parseDateOnlyUtc(input.end_date)
      : parseDateOnlyUtc(bundle.semester.endDate);
    simAssignments.push({
      id: simTargetId,
      semesterId: bundle.semester.id,
      businessKey: `SIM_${Date.now()}`,
      courseSectionId: "sim-section",
      courseCode: input.course_code || "SIM101",
      courseName: input.course_name || "Học phần điều phối bổ sung",
      sectionCode: input.section_code || "COORD-01",
      classCode: input.class_code ?? null,
      lecturerId: newLecturer?.id ?? null,
      lecturerCodeRaw: newLecturer?.employeeCode ?? null,
      lecturerNameRaw: newLecturer?.fullName ?? null,
      departmentId: newLecturer?.departmentId ?? null,
      departmentCodeRaw: null,
      roomId: null,
      roomCode: input.new_room_code ?? null,
      buildingRaw: null,
      dayOfWeek: input.day_of_week ?? 2,
      sessionOfDay: input.session_of_day ?? "Sáng",
      startPeriod: input.start_period ?? 1,
      periodCount: input.period_count ?? 3,
      plannedPeriods: input.planned_periods ?? 45,
      startDate: startD,
      endDate: endD,
      phaseType: "THEORY",
      sourceSheet: "INTERNAL_COORD",
      sourceRow: 0,
      status: "ACTIVE",
    });
  } else if (targetAssignment) {
    const idx = simAssignments.findIndex((a) => a.id === targetAssignment.id);
    if (input.action_type === "CHANGE_LECTURER" && newLecturer) {
      simAssignments[idx] = {
        ...simAssignments[idx],
        lecturerId: newLecturer.id,
        lecturerCodeRaw: newLecturer.employeeCode,
        lecturerNameRaw: newLecturer.fullName,
      };
    } else if (input.action_type === "CHANGE_ROOM") {
      simAssignments[idx] = {
        ...simAssignments[idx],
        roomCode: input.new_room_code ?? simAssignments[idx].roomCode,
      };
    } else if (input.action_type === "RESCHEDULE" && input.original_date && input.new_date) {
      simExceptions.push({
        id: "sim-exc-resched",
        semesterId: bundle.semester.id,
        assignmentId: targetAssignment.id,
        exceptionType: "RESCHEDULED",
        originalDate: input.original_date,
        newDate: input.new_date,
        newSessionOfDay: input.new_session_of_day ?? targetAssignment.sessionOfDay,
        newRoomCode: input.new_room_code ?? targetAssignment.roomCode,
        reason: input.reason,
      });
    } else if (input.action_type === "CANCEL_SESSION" && input.original_date) {
      simExceptions.push({
        id: "sim-exc-cancel",
        semesterId: bundle.semester.id,
        assignmentId: targetAssignment.id,
        exceptionType: "CANCELLED",
        originalDate: input.original_date,
        newDate: null,
        newSessionOfDay: null,
        newRoomCode: null,
        reason: input.reason,
      });
    } else if (input.action_type === "MAKEUP_SESSION" && input.new_date) {
      simExceptions.push({
        id: "sim-exc-makeup",
        semesterId: bundle.semester.id,
        assignmentId: targetAssignment.id,
        exceptionType: "MAKEUP",
        originalDate: input.new_date,
        newDate: input.new_date,
        newSessionOfDay: input.new_session_of_day ?? targetAssignment.sessionOfDay,
        newRoomCode: input.new_room_code ?? targetAssignment.roomCode,
        reason: input.reason,
      });
    }
  }

  const weekInputs = bundle.weeks.map((w) => ({
    id: w.id,
    weekNo: w.weekNo,
    startDate: w.startDate,
    endDate: w.endDate,
    label: w.label,
  }));

  const simSessions = expandScheduleForSemester({
    assignments: simAssignments,
    weeks: weekInputs,
    exceptions: simExceptions,
  });

  const afterConflicts = detectScheduleConflicts({
    assignments: simAssignments,
    sessions: simSessions,
  });

  const newConflicts = afterConflicts.filter((c) => !baselineIds.has(c.id));
  const targetRelatedConflicts = afterConflicts.filter(
    (c) =>
      c.assignmentIds.includes(simTargetId) ||
      (newLecturer && c.lecturerNames.includes(newLecturer.fullName))
  );

  // Compute planned-periods workload delta per affected lecturer
  const sumPeriodsFor = (list: typeof simAssignments, lecturerId: string | null) => {
    if (!lecturerId) return 0;
    return Math.round(
      list
        .filter((a) => a.status === "ACTIVE" && a.lecturerId === lecturerId)
        .reduce((acc, a) => acc + (a.plannedPeriods ?? 0), 0) * 100
    ) / 100;
  };

  const deltas: Array<{
    lecturer_id: string;
    lecturer_name: string;
    before_planned_periods: number;
    after_planned_periods: number;
    delta_planned_periods: number;
  }> = [];

  const affectedLecturerIds = new Set<string>();
  if (targetAssignment?.lecturerId) affectedLecturerIds.add(targetAssignment.lecturerId);
  if (newLecturer?.id) affectedLecturerIds.add(newLecturer.id);

  if (affectedLecturerIds.size > 0) {
    const lecs = await prisma.lecturer.findMany({
      where: { id: { in: Array.from(affectedLecturerIds) } },
      select: { id: true, fullName: true },
    });
    for (const l of lecs) {
      const before = sumPeriodsFor(bundle.assignments, l.id);
      let after = sumPeriodsFor(simAssignments, l.id);
      if (input.action_type === "CANCEL_SESSION" && targetAssignment?.lecturerId === l.id) {
        after = Math.max(0, Math.round((after - (targetAssignment.periodCount ?? 0)) * 100) / 100);
      } else if (input.action_type === "MAKEUP_SESSION" && targetAssignment?.lecturerId === l.id) {
        after = Math.round((after + (targetAssignment.periodCount ?? 0)) * 100) / 100;
      }
      deltas.push({
        lecturer_id: l.id,
        lecturer_name: l.fullName,
        before_planned_periods: before,
        after_planned_periods: after,
        delta_planned_periods: Math.round((after - before) * 100) / 100,
      });
    }
  }

  return {
    status: 200 as const,
    preview: {
      semester_id: bundle.semester.id,
      semester_code: bundle.semester.code,
      action_type: input.action_type,
      sync_status: "INTERNAL_ONLY_UNSYNCED",
      baseline_conflict_count: baselineConflicts.length,
      after_conflict_count: afterConflicts.length,
      newly_introduced_conflicts: newConflicts,
      target_related_conflicts: targetRelatedConflicts,
      workload_deltas: deltas,
      note: "Chức năng chỉ tính toán trước tác động lịch & tiết kế hoạch nội bộ (INTERNAL_ONLY_UNSYNCED), không tự động xếp lại lịch và không quy đổi giờ chuẩn D05.",
    },
  };
}

export async function applyCoordinationRequest(params: {
  auth: AuthContext;
  input: CoordinationRequestInput;
  requestId: string;
}) {
  const { auth, input, requestId } = params;

  const semester = await prisma.semester.findUnique({ where: { id: input.semester_id } });
  if (!semester) {
    return {
      status: 404 as const,
      code: "SEMESTER_NOT_FOUND",
      message: "Không tìm thấy học kỳ.",
    };
  }

  // Validate action-specific parameters
  if (input.action_type === "CHANGE_LECTURER" && !input.new_lecturer_id) {
    return {
      status: 422 as const,
      code: "VALIDATION_ERROR",
      message: "Thiếu new_lecturer_id cho thao tác đổi giảng viên.",
    };
  }
  if (input.action_type === "CHANGE_ROOM" && !input.new_room_code) {
    return {
      status: 422 as const,
      code: "VALIDATION_ERROR",
      message: "Thiếu new_room_code cho thao tác đổi phòng.",
    };
  }
  if (input.action_type === "RESCHEDULE" && (!input.original_date || !input.new_date)) {
    return {
      status: 422 as const,
      code: "VALIDATION_ERROR",
      message: "Thao tác dời buổi yêu cầu cả original_date và new_date.",
    };
  }
  if (input.action_type === "CANCEL_SESSION" && !input.original_date) {
    return {
      status: 422 as const,
      code: "VALIDATION_ERROR",
      message: "Thao tác hủy buổi yêu cầu original_date.",
    };
  }
  if (input.action_type === "MAKEUP_SESSION" && !input.new_date) {
    return {
      status: 422 as const,
      code: "VALIDATION_ERROR",
      message: "Thao tác thêm buổi bù yêu cầu new_date.",
    };
  }

  const previewRes = await previewCoordinationImpact({ auth, input });
  if ("code" in previewRes) {
    return previewRes;
  }

  // Execute transactionally with optimistic concurrency and TeachingConfirmation preservation
  const txResult = await prisma.$transaction(async (tx) => {
    let existingAssignment: Awaited<ReturnType<typeof tx.teachingAssignment.findUnique>> & {
      lecturer?: { departmentId: string | null } | null;
      room?: { code: string } | null;
    } | null = null;

    if (input.action_type !== "ADD_ASSIGNMENT") {
      if (!input.assignment_id) {
        return {
          status: 422 as const,
          code: "VALIDATION_ERROR",
          message: "Thiếu assignment_id cho thao tác điều phối.",
        };
      }
      existingAssignment = await tx.teachingAssignment.findUnique({
        where: { id: input.assignment_id },
        include: {
          lecturer: { select: { departmentId: true } },
          room: { select: { code: true } },
        },
      });
      if (!existingAssignment || existingAssignment.semesterId !== semester.id) {
        return {
          status: 404 as const,
          code: "ASSIGNMENT_NOT_FOUND",
          message: "Không tìm thấy phân công giảng dạy trong học kỳ.",
        };
      }
      if (
        !assertScopeForAssignment(
          auth,
          existingAssignment.departmentId,
          existingAssignment.lecturer?.departmentId ?? null
        )
      ) {
        return {
          status: 403 as const,
          code: "FORBIDDEN_SCOPE",
          message: "Bạn không có quyền điều phối phân công thuộc khoa/bộ môn khác.",
        };
      }
      if (
        input.expected_version !== undefined &&
        existingAssignment.version !== input.expected_version
      ) {
        return {
          status: 409 as const,
          code: "OPTIMISTIC_LOCK_CONFLICT",
          message: `Phân công đã bị cập nhật bởi người khác (phiên bản hiện tại: ${existingAssignment.version}, bạn gửi: ${input.expected_version}). Vui lòng tải lại trước khi lưu.`,
        };
      }
    }

    let resolvedRoomId: string | null = existingAssignment?.roomId ?? null;
    if (input.new_room_code) {
      const cleanRoom = input.new_room_code.trim().toUpperCase();
      const room = await tx.room.upsert({
        where: { code: cleanRoom },
        update: {},
        create: { code: cleanRoom },
      });
      resolvedRoomId = room.id;
    }

    let beforeJson: Prisma.InputJsonValue | undefined = undefined;
    let afterJson: Prisma.InputJsonValue = {};
    let finalAssignmentId = existingAssignment?.id ?? null;
    let preservedConfirmationsCount = 0;

    if (existingAssignment) {
      // Never overwrite CONFIRMED TeachingConfirmation records
      preservedConfirmationsCount = await tx.teachingConfirmation.count({
        where: { assignmentId: existingAssignment.id, status: "CONFIRMED" },
      });
      beforeJson = {
        assignment_id: existingAssignment.id,
        version: existingAssignment.version,
        lecturer_id: existingAssignment.lecturerId,
        room_code: existingAssignment.room?.code ?? null,
        preserved_confirmed_sessions: preservedConfirmationsCount,
      };
    }

    if (input.action_type === "ADD_ASSIGNMENT") {
      const courseCode = (input.course_code || "COORD01").trim().toUpperCase();
      const sectionCode = (input.section_code || `INTERNAL-${Date.now()}`).trim();
      let newLec: {
        id: string;
        employeeCode: string | null;
        fullName: string;
        departmentId: string | null;
      } | null = null;
      if (input.new_lecturer_id) {
        newLec = await tx.lecturer.findUnique({
          where: { id: input.new_lecturer_id },
          select: { id: true, employeeCode: true, fullName: true, departmentId: true },
        });
        if (!newLec) {
          return {
            status: 404 as const,
            code: "LECTURER_NOT_FOUND",
            message: "Không tìm thấy giảng viên được chỉ định.",
          };
        }
        const deptIds = auth.authorizedDepartmentIds();
        if (deptIds !== null && (!newLec.departmentId || !deptIds.includes(newLec.departmentId))) {
          return {
            status: 403 as const,
            code: "FORBIDDEN_SCOPE",
            message: "Không được thêm phân công cho giảng viên ngoài phạm vi khoa quản lý.",
          };
        }
      }

      const courseName = input.course_name || `Học phần điều phối ${courseCode}`;
      const course = await tx.course.upsert({
        where: { code: courseCode },
        update: {},
        create: {
          code: courseCode,
          name: courseName,
          credits: 3,
          departmentId: newLec?.departmentId ?? null,
        },
      });

      const section = await tx.courseSection.upsert({
        where: {
          semesterId_code: {
            semesterId: semester.id,
            code: sectionCode,
          },
        },
        update: {},
        create: {
          semesterId: semester.id,
          code: sectionCode,
          name: courseName,
          courseId: course.id,
        },
      });

      const startD = input.start_date ? parseDateOnlyUtc(input.start_date) : semester.startDate;
      const endD = input.end_date ? parseDateOnlyUtc(input.end_date) : semester.endDate;
      const createdAssign = await tx.teachingAssignment.create({
        data: {
          semesterId: semester.id,
          businessKey: `COORD|${semester.code}|${courseCode}|${sectionCode}|${Date.now()}`,
          courseSectionId: section.id,
          lecturerId: newLec?.id ?? null,
          lecturerCodeRaw: newLec?.employeeCode ?? null,
          lecturerNameRaw: newLec?.fullName ?? null,
          departmentId: newLec?.departmentId ?? null,
          roomId: resolvedRoomId,
          dayOfWeek: input.day_of_week ?? 2,
          sessionOfDay: input.session_of_day ?? "Sáng",
          startPeriod: input.start_period ?? 1,
          periodCount: input.period_count ?? 3,
          plannedPeriods: input.planned_periods ?? 45,
          startDate: startD,
          endDate: endD,
          phaseType: "THEORY",
          sourceSheet: "INTERNAL_COORD",
          sourceRow: 0,
          isManuallyEdited: true,
          status: "ACTIVE",
        },
      });
      finalAssignmentId = createdAssign.id;
      afterJson = {
        assignment_id: createdAssign.id,
        course_code: courseCode,
        section_code: sectionCode,
        lecturer_id: createdAssign.lecturerId,
        planned_periods: Number(createdAssign.plannedPeriods ?? 0),
        version: createdAssign.version,
      };
    } else if (existingAssignment) {
      if (input.action_type === "CHANGE_LECTURER") {
        const newLec = await tx.lecturer.findUnique({
          where: { id: input.new_lecturer_id! },
          select: { id: true, employeeCode: true, fullName: true, departmentId: true },
        });
        if (!newLec) {
          return {
            status: 404 as const,
            code: "LECTURER_NOT_FOUND",
            message: "Không tìm thấy giảng viên mới.",
          };
        }
        const updated = await tx.teachingAssignment.update({
          where: { id: existingAssignment.id },
          data: {
            lecturerId: newLec.id,
            lecturerCodeRaw: newLec.employeeCode,
            lecturerNameRaw: newLec.fullName,
            isManuallyEdited: true,
            version: { increment: 1 },
          },
        });
        afterJson = {
          lecturer_id: updated.lecturerId,
          lecturer_name: updated.lecturerNameRaw,
          version: updated.version,
          preserved_confirmed_sessions: preservedConfirmationsCount,
        };
      } else if (input.action_type === "CHANGE_ROOM") {
        const updated = await tx.teachingAssignment.update({
          where: { id: existingAssignment.id },
          data: {
            roomId: resolvedRoomId,
            isManuallyEdited: true,
            version: { increment: 1 },
          },
        });
        afterJson = {
          room_id: updated.roomId,
          room_code: input.new_room_code?.trim().toUpperCase() ?? null,
          version: updated.version,
        };
      } else {
        // RESCHEDULE | CANCEL_SESSION | MAKEUP_SESSION -> ScheduleException + bump version
        const origDate =
          input.action_type === "MAKEUP_SESSION"
            ? parseDateOnlyUtc(input.new_date!)
            : parseDateOnlyUtc(input.original_date!);
        const newDate =
          input.action_type === "CANCEL_SESSION" ? null : parseDateOnlyUtc(input.new_date!);
        const excType =
          input.action_type === "RESCHEDULE"
            ? "RESCHEDULED"
            : input.action_type === "CANCEL_SESSION"
              ? "CANCELLED"
              : "MAKEUP";

        const exc = await tx.scheduleException.create({
          data: {
            semesterId: semester.id,
            assignmentId: existingAssignment.id,
            exceptionType: excType,
            originalDate: origDate,
            newDate,
            newSessionOfDay:
              input.action_type === "CANCEL_SESSION"
                ? null
                : input.new_session_of_day ?? existingAssignment.sessionOfDay,
            newRoomId: input.new_room_code ? resolvedRoomId : existingAssignment.roomId,
            reason: input.reason,
            createdById: auth.user.id,
          },
        });

        const updated = await tx.teachingAssignment.update({
          where: { id: existingAssignment.id },
          data: {
            isManuallyEdited: true,
            version: { increment: 1 },
          },
        });

        afterJson = {
          exception_id: exc.id,
          exception_type: excType,
          original_date: toDateOnly(origDate),
          new_date: newDate ? toDateOnly(newDate) : null,
          new_session_of_day: exc.newSessionOfDay,
          new_room_code: input.new_room_code?.trim().toUpperCase() ?? existingAssignment.room?.code ?? null,
          version: updated.version,
          preserved_confirmed_sessions: preservedConfirmationsCount,
        };
      }
    }

    const coord = await tx.scheduleCoordinationRequest.create({
      data: {
        semesterId: semester.id,
        assignmentId: finalAssignmentId,
        actionType: input.action_type,
        status: "APPLIED_INTERNAL",
        syncStatus: "INTERNAL_ONLY_UNSYNCED",
        beforeJson,
        afterJson,
        conflictSummaryJson: {
          baseline_conflicts: previewRes.preview.baseline_conflict_count,
          after_conflicts: previewRes.preview.after_conflict_count,
          new_conflicts_count: previewRes.preview.newly_introduced_conflicts.length,
        },
        workloadDeltaJson: {
          deltas: previewRes.preview.workload_deltas,
        },
        reason: input.reason,
        sourceRef: existingAssignment
          ? `${existingAssignment.sourceSheet}#${existingAssignment.sourceRow}`
          : "INTERNAL_COORD",
        expectedVersion: input.expected_version ?? existingAssignment?.version ?? 1,
        actorId: auth.user.id,
        approvedById: auth.user.id,
      },
    });

    return { status: 201 as const, coordination: coord };
  });

  if ("code" in txResult) {
    return txResult;
  }

  await recordAuditLog({
    actorId: auth.user.id,
    action: `COORDINATION_${input.action_type}`,
    entityType: "ScheduleCoordinationRequest",
    entityId: txResult.coordination.id,
    scope: auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD])
      ? "ALL"
      : (auth.authorizedDepartmentIds() ?? []).join(",") || "DEPT",
    redactedBefore: (txResult.coordination.beforeJson as Record<string, unknown>) ?? null,
    redactedAfter: txResult.coordination.afterJson as Record<string, unknown>,
    requestId,
  });

  return {
    status: 201 as const,
    coordination: txResult.coordination,
    preview: previewRes.preview,
  };
}

export async function listCoordinationRequests(params: {
  auth: AuthContext;
  semesterId?: string | null;
  assignmentId?: string | null;
  lecturerId?: string | null;
  limit?: number;
}) {
  const deptIds = params.auth.authorizedDepartmentIds();
  const rows = await prisma.scheduleCoordinationRequest.findMany({
    where: {
      ...(params.semesterId ? { semesterId: params.semesterId } : {}),
      ...(params.assignmentId ? { assignmentId: params.assignmentId } : {}),
      ...(params.lecturerId
        ? {
            assignment: {
              lecturerId: params.lecturerId,
            },
          }
        : {}),
      ...(deptIds !== null
        ? {
            OR: [
              { assignmentId: null, actorId: params.auth.user.id },
              { assignment: { departmentId: { in: deptIds } } },
              { assignment: { lecturer: { departmentId: { in: deptIds } } } },
            ],
          }
        : {}),
    },
    include: {
      actor: { select: { fullName: true } },
      assignment: {
        include: {
          courseSection: {
            select: {
              code: true,
              course: { select: { code: true } },
            },
          },
          lecturer: { select: { fullName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(params.limit ?? 30, 1), 100),
  });

  return rows.map((r) => ({
    id: r.id,
    semester_id: r.semesterId,
    assignment_id: r.assignmentId,
    action_type: r.actionType,
    status: r.status,
    sync_status: r.syncStatus,
    sync_label: "Nội bộ (Chưa đồng bộ hệ thống đào tạo)",
    course_code: r.assignment?.courseSection.course.code ?? null,
    section_code: r.assignment?.courseSection.code ?? null,
    lecturer_name: r.assignment?.lecturer?.fullName ?? null,
    reason: r.reason,
    actor_name: r.actor?.fullName ?? null,
    before_json: r.beforeJson,
    after_json: r.afterJson,
    conflict_summary: r.conflictSummaryJson,
    workload_delta: r.workloadDeltaJson,
    created_at: r.createdAt.toISOString(),
  }));
}
