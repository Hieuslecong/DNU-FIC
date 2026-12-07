import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { buildScheduleEventKey } from "@/services/workload/workload-calculator";

const confirmationMutationSchema = z.object({
  semester_id: z.string().uuid(),
  assignment_id: z.string().uuid(),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  session_of_day: z.string().trim().min(1).max(32),
  is_makeup: z.boolean().default(false),
  linked_original_event_key: z.string().trim().max(512).nullable().optional(),
  planned_periods: z.number().min(0).max(20),
  actual_periods: z.number().min(0).max(20),
  status: z.enum(["PLANNED", "PENDING_CONFIRMATION", "CONFIRMED", "CANCELLED", "RESCHEDULED", "DISPUTED"]),
  expected_revision: z.number().int().min(0).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  evidence_ref: z.string().trim().max(255).nullable().optional(),
});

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
  const lecturerId = sp.get("lecturer_id")?.trim() || null;

  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId,
    weekNo,
  });

  if (!bundle.semester) {
    return NextResponse.json({ items: [], as_of: bundle.asOf });
  }

  const confirmations = await prisma.teachingConfirmation.findMany({
    where: { semesterId: bundle.semester.id },
    include: { confirmedBy: { select: { fullName: true } } },
  });
  const confByKey = new Map(confirmations.map((c) => [c.eventKey, c]));
  const assignmentById = new Map(bundle.assignments.map((a) => [a.id, a]));

  const filteredSessions = bundle.sessions.filter((s) => {
    if (weekNo !== null && s.weekNo !== weekNo) return false;
    if (lecturerId && s.lecturerId !== lecturerId) return false;
    return true;
  });

  return NextResponse.json({
    semester_id: bundle.semester.id,
    items: filteredSessions.map((s) => {
      const a = assignmentById.get(s.assignmentId);
      const isMakeup = s.status === "MAKEUP";
      const eventKey = buildScheduleEventKey(a?.businessKey ?? s.assignmentId, s.date, isMakeup);
      const conf = confByKey.get(eventKey);
      return {
        event_key: eventKey,
        assignment_id: s.assignmentId,
        lecturer_id: s.lecturerId,
        lecturer_name: s.lecturerNameRaw,
        course_code: s.courseCode,
        course_name: s.courseName,
        section_code: s.sectionCode,
        session_date: s.date,
        week_no: s.weekNo,
        session_of_day: s.sessionOfDay,
        is_makeup: isMakeup,
        planned_periods: conf ? Number(conf.plannedPeriods) : s.periodCount,
        actual_periods: conf ? Number(conf.actualPeriods) : 0,
        status: conf?.status ?? s.status,
        notes: conf?.notes ?? s.exceptionReason ?? null,
        evidence_ref: conf?.evidenceRef ?? null,
        confirmed_by: conf?.confirmedBy?.fullName ?? null,
        confirmed_at: conf?.confirmedAt?.toISOString() ?? null,
        revision: conf?.revision ?? 0,
      };
    }),
    as_of: bundle.asOf,
  });
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (
    !auth.hasAnyRole([
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.DEPT_HEAD,
      RoleCode.ACADEMIC_STAFF,
      RoleCode.LECTURER,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền cập nhật xác nhận buổi dạy.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = confirmationMutationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu xác nhận không hợp lệ.", requestId, parsed.error.flatten());
  }

  const data = parsed.data;
  const assignment = await prisma.teachingAssignment.findUnique({
    where: { id: data.assignment_id },
    include: { semester: true, lecturer: { select: { id: true, departmentId: true } } },
  });

  if (!assignment || assignment.semesterId !== data.semester_id) {
    return jsonError(404, "ASSIGNMENT_NOT_FOUND", "Không tìm thấy phân công trong học kỳ.", requestId);
  }
  if (assignment.semester.status === "ARCHIVED") {
    return jsonError(409, "SEMESTER_LOCKED", "Học kỳ đã lưu trữ không thể sửa xác nhận.", requestId);
  }

  // Scope check
  const deptIds = auth.authorizedDepartmentIds();
  const isSelfOnly = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
  if (isSelfOnly) {
    if (!auth.user.lecturerId || assignment.lecturerId !== auth.user.lecturerId) {
      return jsonError(403, "FORBIDDEN", "Giảng viên chỉ được gửi xác nhận cho lịch của chính mình.", requestId);
    }
    if (data.status === "CONFIRMED") {
      return jsonError(403, "FORBIDDEN_CONFIRM_SELF", "Giảng viên không thể tự duyệt CONFIRMED; cần cán bộ quản lý phê duyệt.", requestId);
    }
  } else if (deptIds !== null) {
    const targetDeptId = assignment.lecturer?.departmentId ?? assignment.departmentId;
    if (!targetDeptId || !deptIds.includes(targetDeptId)) {
      return jsonError(403, "FORBIDDEN_DEPARTMENT_SCOPE", "Không được phép xác nhận ngoài phạm vi khoa.", requestId);
    }
  }

  // Over-planned periods guard: requires explicit reason AND manager approval role
  if (data.actual_periods > data.planned_periods) {
    if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.DEPT_HEAD])) {
      return jsonError(
        403,
        "FORBIDDEN_OVER_PLANNED",
        "Chỉ TECH_ADMIN, FACULTY_LEAD hoặc DEPT_HEAD mới được phê duyệt vượt số tiết kế hoạch.",
        requestId
      );
    }
    if (!data.notes || data.notes.trim().length < 5) {
      return jsonError(
        422,
        "MISSING_OVER_PLANNED_REASON",
        "Xác nhận vượt số tiết kế hoạch bắt buộc phải có lý do (>= 5 ký tự).",
        requestId
      );
    }
  }

  const eventKey = buildScheduleEventKey(assignment.businessKey, data.session_date, data.is_makeup);
  const existing = await prisma.teachingConfirmation.findUnique({
    where: { semesterId_eventKey: { semesterId: data.semester_id, eventKey } },
  });

  if (data.expected_revision !== undefined && (existing?.revision ?? 0) !== data.expected_revision) {
    return jsonError(
      409,
      "CONCURRENT_MODIFICATION",
      "Xác nhận buổi dạy vừa được cập nhật bởi phiên khác. Vui lòng tải lại trước khi lưu.",
      requestId
    );
  }

  const historyEntry = {
    at: new Date().toISOString(),
    actor_id: auth.user.id,
    actor_name: auth.user.fullName,
    status: data.status,
    actual_periods: data.actual_periods,
    notes: data.notes ?? null,
  };
  const prevHistory = Array.isArray(existing?.revisionHistoryJson)
    ? (existing.revisionHistoryJson as Array<Record<string, unknown>>)
    : [];

  const saved = await prisma.teachingConfirmation.upsert({
    where: { semesterId_eventKey: { semesterId: data.semester_id, eventKey } },
    update: {
      actualPeriods: new Prisma.Decimal(data.actual_periods),
      plannedPeriods: new Prisma.Decimal(data.planned_periods),
      status: data.status,
      linkedOriginalEventKey: data.linked_original_event_key ?? null,
      confirmedById: auth.user.id,
      confirmedAt: new Date(),
      notes: data.notes ?? null,
      evidenceRef: data.evidence_ref ?? null,
      revision: (existing?.revision ?? 0) + 1,
      revisionHistoryJson: [...prevHistory, historyEntry] as Prisma.InputJsonValue,
    },
    create: {
      semesterId: data.semester_id,
      assignmentId: assignment.id,
      eventKey,
      sessionDate: new Date(`${data.session_date}T00:00:00Z`),
      sessionOfDay: data.session_of_day,
      lecturerId: assignment.lecturerId,
      plannedPeriods: new Prisma.Decimal(data.planned_periods),
      actualPeriods: new Prisma.Decimal(data.actual_periods),
      status: data.status,
      linkedOriginalEventKey: data.linked_original_event_key ?? null,
      confirmedById: auth.user.id,
      confirmedAt: new Date(),
      notes: data.notes ?? null,
      evidenceRef: data.evidence_ref ?? null,
      revision: 1,
      revisionHistoryJson: [historyEntry] as Prisma.InputJsonValue,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "TEACHING_CONFIRMATION_UPDATED",
    entityType: "teaching_confirmation",
    entityId: saved.id,
    scope: `SEMESTER:${assignment.semester.code}`,
    redactedBefore: existing
      ? { status: existing.status, actual_periods: Number(existing.actualPeriods), revision: existing.revision }
      : null,
    redactedAfter: { status: saved.status, actual_periods: Number(saved.actualPeriods), revision: saved.revision },
    requestId,
  });

  return NextResponse.json({
    id: saved.id,
    event_key: saved.eventKey,
    status: saved.status,
    planned_periods: Number(saved.plannedPeriods),
    actual_periods: Number(saved.actualPeriods),
    revision: saved.revision,
  });
}
