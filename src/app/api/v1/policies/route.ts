import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { createPolicySchema, normalizeEmploymentCategory } from "@/services/workload/policy-schema";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const academicYearId = sp.get("academic_year_id")?.trim() || null;
  const status = sp.get("status")?.trim() || null;

  const rows = await prisma.policyVersion.findMany({
    where: {
      ...(semesterId ? { semesterId } : {}),
      ...(academicYearId ? { academicYearId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      semester: { include: { academicYear: true } },
      academicYear: true,
      creator: { select: { fullName: true } },
      approver: { select: { fullName: true } },
    },
    orderBy: [{ createdAt: "desc" }, { versionNo: "desc" }],
    take: 100,
  });

  return NextResponse.json(
    rows.map((p) => ({
      id: p.id,
      name: p.name,
      policy_type: p.policyType,
      scope_type: p.scopeType,
      academic_year_id: p.academicYearId,
      academic_year_code: p.academicYear?.code ?? p.semester?.academicYear.code ?? null,
      semester_id: p.semesterId,
      semester_code: p.semester?.code ?? null,
      employment_category: p.employmentCategory,
      version_no: p.versionNo,
      status: p.status,
      config: p.configJson,
      source_document: p.sourceDocument,
      effective_from: p.effectiveFrom?.toISOString().slice(0, 10) ?? null,
      effective_to: p.effectiveTo?.toISOString().slice(0, 10) ?? null,
      created_by: p.creator?.fullName ?? null,
      approved_by: p.approver?.fullName ?? null,
      approved_at: p.approvedAt?.toISOString() ?? null,
      archived_at: p.archivedAt?.toISOString() ?? null,
      superseded_by_id: p.supersededById,
      is_synthetic: p.isSynthetic,
      created_at: p.createdAt.toISOString(),
    }))
  );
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
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.ACADEMIC_STAFF])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền tạo chính sách định mức.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = createPolicySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Cấu hình chính sách không hợp lệ.", requestId, parsed.error.flatten());
  }

  const data = parsed.data;
  const normCategory =
    data.employment_category.trim().toUpperCase() === "ALL"
      ? "ALL"
      : normalizeEmploymentCategory(data.employment_category);

  let resolvedYearId = data.academic_year_id ?? null;
  if (data.semester_id) {
    const sem = await prisma.semester.findUnique({ where: { id: data.semester_id } });
    if (!sem) {
      return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
    }
    if (sem.status === "APPROVED" || sem.status === "ARCHIVED") {
      return jsonError(409, "SEMESTER_LOCKED", "Không thể tạo chính sách mới cho học kỳ đã chốt.", requestId);
    }
    resolvedYearId = sem.academicYearId;
  } else if (resolvedYearId) {
    const yr = await prisma.academicYear.findUnique({ where: { id: resolvedYearId } });
    if (!yr) {
      return jsonError(404, "ACADEMIC_YEAR_NOT_FOUND", "Không tìm thấy năm học.", requestId);
    }
  }

  const maxExisting = await prisma.policyVersion.aggregate({
    where: {
      scopeType: data.scope_type,
      semesterId: data.semester_id ?? null,
      academicYearId: resolvedYearId,
      employmentCategory: normCategory,
    },
    _max: { versionNo: true },
  });
  const nextVersion = (maxExisting._max.versionNo ?? 0) + 1;

  const created = await prisma.policyVersion.create({
    data: {
      name: data.name,
      policyType: "WORKLOAD_POLICY",
      scopeType: data.scope_type,
      academicYearId: resolvedYearId,
      semesterId: data.semester_id ?? null,
      employmentCategory: normCategory,
      versionNo: nextVersion,
      status: "DRAFT",
      configJson: data.config as object,
      sourceDocument: data.source_document,
      effectiveFrom: new Date(`${data.effective_from}T00:00:00Z`),
      effectiveTo: data.effective_to ? new Date(`${data.effective_to}T00:00:00Z`) : null,
      createdById: auth.user.id,
      isSynthetic: data.is_synthetic,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "POLICY_DRAFT_CREATED",
    entityType: "policy_version",
    entityId: created.id,
    scope: `POLICY:${created.scopeType}`,
    redactedAfter: {
      name: created.name,
      version_no: created.versionNo,
      employment_category: created.employmentCategory,
      source_document: created.sourceDocument,
    },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      name: created.name,
      status: created.status,
      version_no: created.versionNo,
      employment_category: created.employmentCategory,
      is_synthetic: created.isSynthetic,
    },
    { status: 201 }
  );
}
