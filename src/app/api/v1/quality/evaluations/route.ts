import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolvePolicyRatingStatus } from "@/services/quality/evaluation-service";
import {
  canAccessLecturerQualityRecord,
  hasHrQualityReadPrivilege,
} from "@/services/quality/security-sanitizer";

const createAssessmentSchema = z.object({
  cycle_id: z.string().uuid(),
  lecturer_id: z.string().uuid(),
});

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!hasHrQualityReadPrivilege(auth)) {
    return jsonError(403, "FORBIDDEN", "Quản trị viên kỹ thuật không có quyền truy cập hồ sơ đánh giá nhân sự.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const cycleId = sp.get("cycle_id")?.trim() || null;
  const status = sp.get("status")?.trim() || null;
  const departmentId = sp.get("department_id")?.trim() || null;
  const lecturerId = sp.get("lecturer_id")?.trim() || null;

  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(403, "FORBIDDEN", "Không có quyền xem đánh giá ngoài khoa.", requestId);
  }

  const isSelfOnly = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
  const rows = await prisma.lecturerSelfAssessment.findMany({
    where: {
      ...(semesterId ? { semesterId } : {}),
      ...(cycleId ? { cycleId } : {}),
      ...(status ? { status } : {}),
      ...(lecturerId ? { lecturerId } : {}),
      ...(isSelfOnly
        ? { lecturerId: auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000" }
        : departmentId
          ? { lecturer: { departmentId } }
          : deptIds !== null
            ? { lecturer: { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } } }
            : {}),
    },
    include: {
      cycle: {
        select: { id: true, name: true, status: true, startDate: true, endDate: true, criteriaVersion: true },
      },
      semester: { select: { id: true, code: true, name: true } },
      lecturer: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          isSynthetic: true,
          department: { select: { id: true, name: true, code: true } },
        },
      },
      _count: { select: { reviews: true, evidences: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 100,
  });

  return NextResponse.json(
    rows.map((r) => {
      const rating = resolvePolicyRatingStatus({
        criteriaVersion: r.cycle.criteriaVersion,
        lecturerIsSynthetic: r.lecturer.isSynthetic,
      });
      return {
        id: r.id,
        cycle_id: r.cycleId,
        cycle_name: r.cycle.name,
        cycle_status: r.cycle.status,
        semester_id: r.semesterId,
        semester_code: r.semester.code,
        lecturer_id: r.lecturerId,
        employee_code: r.lecturer.employeeCode,
        lecturer_name: r.lecturer.fullName,
        department_name: r.lecturer.department?.name ?? null,
        status: r.status,
        rating_status: r.status === "FINALIZED" ? r.ratingStatus : rating.ratingStatus,
        computed_rating_label: r.computedRatingLabel,
        reviews_count: r._count.reviews,
        evidences_count: r._count.evidences,
        submitted_at: r.submittedAt?.toISOString() ?? null,
        finalized_at: r.finalizedAt?.toISOString() ?? null,
        updated_at: r.updatedAt.toISOString(),
        version: r.version,
        is_synthetic: r.isSynthetic,
      };
    })
  );
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = createAssessmentSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu khởi tạo tự đánh giá không hợp lệ.", requestId, parsed.error.flatten());
  }

  const [cycle, lecturer] = await Promise.all([
    prisma.evaluationCycle.findUnique({
      where: { id: parsed.data.cycle_id },
      include: { criteriaVersion: true },
    }),
    prisma.lecturer.findUnique({ where: { id: parsed.data.lecturer_id } }),
  ]);

  if (!cycle) {
    return jsonError(404, "CYCLE_NOT_FOUND", "Không tìm thấy đợt đánh giá.", requestId);
  }
  if (!lecturer) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy giảng viên.", requestId);
  }
  if (!canAccessLecturerQualityRecord(auth, lecturer.id, lecturer.departmentId)) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền khởi tạo hồ sơ cho giảng viên này.", requestId);
  }
  if (cycle.status === "ARCHIVED" || cycle.status === "FINALIZED") {
    return jsonError(409, "CYCLE_LOCKED", "Đợt đánh giá đã chốt hoặc lưu trữ.", requestId);
  }

  const existing = await prisma.lecturerSelfAssessment.findUnique({
    where: { cycleId_lecturerId: { cycleId: cycle.id, lecturerId: lecturer.id } },
  });
  if (existing) {
    return NextResponse.json({ id: existing.id, status: existing.status, version: existing.version });
  }

  const rating = resolvePolicyRatingStatus({
    criteriaVersion: cycle.criteriaVersion,
    lecturerIsSynthetic: lecturer.isSynthetic,
  });

  const created = await prisma.lecturerSelfAssessment.create({
    data: {
      cycleId: cycle.id,
      semesterId: cycle.semesterId,
      lecturerId: lecturer.id,
      status: "DRAFT",
      ratingStatus: rating.ratingStatus,
      computedRatingLabel: rating.computedRatingLabel,
      isSynthetic: cycle.isSynthetic || lecturer.isSynthetic,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SELF_ASSESSMENT_CREATED",
    entityType: "LecturerSelfAssessment",
    entityId: created.id,
    scope: lecturer.departmentId ?? "ALL",
    redactedAfter: { cycleId: cycle.id, lecturerId: lecturer.id, status: created.status },
    requestId,
  });

  return NextResponse.json(
    { id: created.id, status: created.status, version: created.version },
    { status: 201 }
  );
}
