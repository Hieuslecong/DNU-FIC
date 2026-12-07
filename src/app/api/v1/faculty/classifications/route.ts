import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { normalizeEmploymentCategory } from "@/services/workload/policy-schema";

const classificationItemSchema = z.object({
  lecturer_id: z.string().uuid(),
  m1_status: z.string().trim().min(2).max(32),
  verification_status: z.enum(["UNVERIFIED", "VERIFIED", "APPROVED"]).default("VERIFIED"),
  fte: z.number().min(0).max(2).nullable().optional(),
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  effective_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  evidence_ref: z.string().trim().max(255).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const bulkClassificationSchema = z.object({
  semester_id: z.string().uuid(),
  items: z.array(classificationItemSchema).min(1).max(200),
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
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền phân loại giảng viên.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = bulkClassificationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu phân loại không hợp lệ.", requestId, parsed.error.flatten());
  }

  const semester = await prisma.semester.findUnique({ where: { id: parsed.data.semester_id } });
  if (!semester) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }
  if (semester.status === "APPROVED" || semester.status === "ARCHIVED") {
    return jsonError(
      409,
      "SEMESTER_LOCKED",
      "Không thể ghi đè phân loại giảng viên của học kỳ đã chốt.",
      requestId
    );
  }

  const lecturerIds = Array.from(new Set(parsed.data.items.map((i) => i.lecturer_id)));
  const lecturers = await prisma.lecturer.findMany({
    where: { id: { in: lecturerIds } },
    select: { id: true, departmentId: true, fullName: true },
  });
  const lecMap = new Map(lecturers.map((l) => [l.id, l]));

  if (lecturers.length !== lecturerIds.length) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Một hoặc nhiều giảng viên không tồn tại.", requestId);
  }

  const deptIds = auth.authorizedDepartmentIds();
  if (deptIds !== null) {
    const allowedSet = new Set(deptIds);
    const outOfScope = lecturers.some((l) => !l.departmentId || !allowedSet.has(l.departmentId));
    if (outOfScope) {
      return jsonError(403, "FORBIDDEN_DEPARTMENT_SCOPE", "Không được phép cập nhật giảng viên ngoài khoa.", requestId);
    }
  }

  const canApprove = auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD]);
  for (const item of parsed.data.items) {
    if (item.verification_status === "APPROVED" && !canApprove) {
      return jsonError(403, "FORBIDDEN_APPROVAL", "Chỉ TECH_ADMIN hoặc FACULTY_LEAD mới được duyệt APPROVED.", requestId);
    }
    if (item.effective_from && item.effective_to && item.effective_from > item.effective_to) {
      return jsonError(422, "INVALID_DATE_RANGE", "effective_from phải <= effective_to.", requestId);
    }
  }

  const categories = await prisma.employmentCategory.findMany();
  const catByCode = new Map(categories.map((c) => [c.code.toUpperCase(), c.id]));

  const updated = await prisma.$transaction(async (tx) => {
    const results: Array<{ lecturer_id: string; m1_status: string; version: number }> = [];

    for (const item of parsed.data.items) {
      const normM1 = normalizeEmploymentCategory(item.m1_status);
      const catId = catByCode.get(normM1) ?? catByCode.get(item.m1_status.toUpperCase()) ?? null;

      const latest = await tx.lecturerSemesterProfile.findFirst({
        where: { lecturerId: item.lecturer_id, semesterId: semester.id },
        orderBy: [{ version: "desc" }],
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      const created = await tx.lecturerSemesterProfile.create({
        data: {
          lecturerId: item.lecturer_id,
          semesterId: semester.id,
          categoryId: catId,
          sourceEmploymentRaw: latest?.sourceEmploymentRaw ?? null,
          m1Status: normM1,
          verificationStatus: item.verification_status,
          fte: item.fte !== null && item.fte !== undefined ? item.fte : latest?.fte ?? null,
          effectiveFrom: item.effective_from
            ? new Date(`${item.effective_from}T00:00:00Z`)
            : semester.startDate,
          effectiveTo: item.effective_to
            ? new Date(`${item.effective_to}T00:00:00Z`)
            : semester.endDate,
          source: item.evidence_ref ? `MANUAL_EVIDENCE:${item.evidence_ref}` : "MANUAL_CLASSIFICATION",
          evidenceRef: item.evidence_ref ?? null,
          notes: item.notes ?? null,
          verifiedBy: auth.user.id,
          approvedBy: item.verification_status === "APPROVED" ? auth.user.id : null,
          approvedAt: item.verification_status === "APPROVED" ? new Date() : null,
          version: nextVersion,
        },
      });

      if (item.verification_status === "VERIFIED" || item.verification_status === "APPROVED") {
        await tx.lecturer.update({
          where: { id: item.lecturer_id },
          data: { verifiedStatus: "VERIFIED" },
        });
      }

      results.push({
        lecturer_id: item.lecturer_id,
        m1_status: created.m1Status,
        version: created.version,
      });
    }

    return results;
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: parsed.data.items.length > 1 ? "FACULTY_CLASSIFICATION_BULK" : "FACULTY_CLASSIFICATION_UPDATED",
    entityType: "lecturer_semester_profile",
    entityId: semester.id,
    scope: `SEMESTER:${semester.code}`,
    redactedAfter: {
      count: updated.length,
      lecturers: updated.map((u) => ({ ...u, name: lecMap.get(u.lecturer_id)?.fullName ?? null })),
    },
    requestId,
  });

  return NextResponse.json({ updated_count: updated.length, items: updated });
}
