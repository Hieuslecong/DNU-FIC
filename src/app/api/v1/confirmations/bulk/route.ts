import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";
import { buildScheduleEventKey } from "@/services/workload/workload-calculator";

const bulkConfirmSchema = z.object({
  semester_id: z.string().uuid(),
  week_no: z.number().int().min(1).max(60),
  lecturer_id: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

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
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xác nhận hàng loạt theo tuần.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = bulkConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu xác nhận hàng loạt không hợp lệ.", requestId, parsed.error.flatten());
  }

  const bundle = await loadSemesterScheduleBundle({
    auth,
    semesterId: parsed.data.semester_id,
    weekNo: parsed.data.week_no,
  });

  if (!bundle.semester) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }
  if (bundle.semester.status === "ARCHIVED") {
    return jsonError(409, "SEMESTER_LOCKED", "Học kỳ đã lưu trữ không thể xác nhận thêm.", requestId);
  }

  const assignmentMap = new Map(bundle.assignments.map((a) => [a.id, a]));
  const targetSessions = bundle.sessions.filter((s) => {
    if (s.weekNo !== parsed.data.week_no) return false;
    if (s.status !== "PLANNED" && s.status !== "MAKEUP") return false;
    if (parsed.data.lecturer_id && s.lecturerId !== parsed.data.lecturer_id) return false;
    return true;
  });

  if (targetSessions.length === 0) {
    return NextResponse.json({ confirmed_count: 0, message: "Không có buổi kế hoạch nào cần xác nhận trong tuần." });
  }

  const existingAll = await prisma.teachingConfirmation.findMany({
    where: { semesterId: bundle.semester.id },
  });
  const existingByKey = new Map(existingAll.map((c) => [c.eventKey, c]));

  let confirmedCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const s of targetSessions) {
      const a = assignmentMap.get(s.assignmentId);
      if (!a) continue;
      const isMakeup = s.status === "MAKEUP";
      const eventKey = buildScheduleEventKey(a.businessKey, s.date, isMakeup);
      const ex = existingByKey.get(eventKey);

      // Do not overwrite already CANCELLED or DISPUTED sessions in bulk confirm
      if (ex && (ex.status === "CANCELLED" || ex.status === "DISPUTED")) continue;

      const histEntry = {
        at: new Date().toISOString(),
        actor_id: auth.user.id,
        actor_name: auth.user.fullName,
        status: "CONFIRMED",
        actual_periods: s.periodCount,
        notes: parsed.data.notes ?? `Bulk confirm tuần ${parsed.data.week_no}`,
      };
      const prevHist = Array.isArray(ex?.revisionHistoryJson)
        ? (ex.revisionHistoryJson as Array<Record<string, unknown>>)
        : [];

      await tx.teachingConfirmation.upsert({
        where: { semesterId_eventKey: { semesterId: bundle.semester!.id, eventKey } },
        update: {
          actualPeriods: new Prisma.Decimal(s.periodCount),
          plannedPeriods: new Prisma.Decimal(s.periodCount),
          status: "CONFIRMED",
          confirmedById: auth.user.id,
          confirmedAt: new Date(),
          notes: parsed.data.notes ?? ex?.notes ?? `Xác nhận hàng loạt tuần ${parsed.data.week_no}`,
          revision: (ex?.revision ?? 0) + 1,
          revisionHistoryJson: [...prevHist, histEntry] as Prisma.InputJsonValue,
        },
        create: {
          semesterId: bundle.semester!.id,
          assignmentId: a.id,
          eventKey,
          sessionDate: new Date(`${s.date}T00:00:00Z`),
          sessionOfDay: s.sessionOfDay,
          lecturerId: s.lecturerId,
          plannedPeriods: new Prisma.Decimal(s.periodCount),
          actualPeriods: new Prisma.Decimal(s.periodCount),
          status: "CONFIRMED",
          confirmedById: auth.user.id,
          confirmedAt: new Date(),
          notes: parsed.data.notes ?? `Xác nhận hàng loạt tuần ${parsed.data.week_no}`,
          revision: 1,
          revisionHistoryJson: [histEntry] as Prisma.InputJsonValue,
        },
      });
      confirmedCount++;
    }
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "TEACHING_CONFIRMATION_BULK",
    entityType: "teaching_confirmation",
    entityId: bundle.semester.id,
    scope: `SEMESTER:${bundle.semester.code}:WEEK:${parsed.data.week_no}`,
    redactedAfter: { confirmed_count: confirmedCount, week_no: parsed.data.week_no },
    requestId,
  });

  return NextResponse.json({ confirmed_count: confirmedCount, week_no: parsed.data.week_no });
}
