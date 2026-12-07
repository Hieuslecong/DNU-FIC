import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createCycleSchema } from "@/services/quality/evaluation-service";
import { canManageDepartmentQuality, hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!hasHrQualityReadPrivilege(auth)) {
    return jsonError(403, "FORBIDDEN", "Không có quyền đọc danh sách đợt đánh giá.", requestId);
  }

  const semesterId = req.nextUrl.searchParams.get("semester_id")?.trim() || null;
  const deptIds = auth.authorizedDepartmentIds();

  const cycles = await prisma.evaluationCycle.findMany({
    where: {
      ...(semesterId ? { semesterId } : {}),
      ...(deptIds !== null
        ? {
            OR: [
              { departmentId: null },
              { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } },
            ],
          }
        : {}),
    },
    include: {
      semester: { include: { academicYear: true } },
      department: { select: { name: true, code: true } },
      criteriaVersion: { select: { id: true, name: true, versionNo: true, status: true, isOfficial: true } },
      _count: { select: { selfAssessments: true } },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return NextResponse.json(
    cycles.map((c) => ({
      id: c.id,
      name: c.name,
      semester_id: c.semesterId,
      semester_code: c.semester.code,
      academic_year_code: c.semester.academicYear.code,
      department_id: c.departmentId,
      department_name: c.department?.name ?? "Toàn trường / Toàn khoa",
      target_category: c.targetCategory,
      status: c.status,
      start_date: c.startDate.toISOString().slice(0, 10),
      end_date: c.endDate.toISOString().slice(0, 10),
      criteria_version: c.criteriaVersion
        ? {
            id: c.criteriaVersion.id,
            name: c.criteriaVersion.name,
            version_no: c.criteriaVersion.versionNo,
            status: c.criteriaVersion.status,
            is_official: c.criteriaVersion.isOfficial,
          }
        : null,
      assessments_count: c._count.selfAssessments,
      reviewer_roles: c.reviewerRolesJson,
      approver_roles: c.approverRolesJson,
      is_synthetic: c.isSynthetic,
      version: c.version,
    }))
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

  const parsed = createCycleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu đợt đánh giá không hợp lệ.", requestId, parsed.error.flatten());
  }

  const d = parsed.data;
  if (d.start_date > d.end_date) {
    return jsonError(422, "VALIDATION_ERROR", "Ngày bắt đầu phải <= ngày kết thúc.", requestId);
  }

  if (
    !canManageDepartmentQuality(auth, d.department_id ?? null, [
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.ACADEMIC_STAFF,
      RoleCode.QA_OFFICER,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền tạo đợt đánh giá trong phạm vi này.", requestId);
  }

  const semester = await prisma.semester.findUnique({ where: { id: d.semester_id } });
  if (!semester) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }

  const created = await prisma.evaluationCycle.create({
    data: {
      academicYearId: semester.academicYearId,
      semesterId: semester.id,
      departmentId: d.department_id ?? null,
      unitId: d.unit_id ?? null,
      criteriaVersionId: d.criteria_version_id ?? null,
      name: d.name,
      targetCategory: d.target_category,
      status: "DRAFT",
      startDate: new Date(`${d.start_date}T00:00:00Z`),
      endDate: new Date(`${d.end_date}T00:00:00Z`),
      reviewerRolesJson: d.reviewer_roles,
      approverRolesJson: d.approver_roles,
      retentionDays: d.retention_days,
      createdById: auth.user.id,
      isSynthetic: d.is_synthetic,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_CYCLE_CREATED",
    entityType: "EvaluationCycle",
    entityId: created.id,
    scope: d.department_id ?? "ALL",
    redactedAfter: { name: created.name, status: created.status, semesterId: semester.id },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      name: created.name,
      status: created.status,
      semester_id: created.semesterId,
    },
    { status: 201 }
  );
}
