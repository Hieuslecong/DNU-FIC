import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const lecturerId = sp.get("lecturer_id")?.trim() || null;
  const semesterId = sp.get("semester_id")?.trim() || null;
  if (!lecturerId) {
    return jsonError(422, "VALIDATION_ERROR", "Cần cung cấp lecturer_id.", requestId);
  }

  const lec = await prisma.lecturer.findUnique({ where: { id: lecturerId } });
  if (!lec) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy giảng viên.", requestId);
  }

  const deptIds = auth.authorizedDepartmentIds();
  const isSelf = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) && auth.user.lecturerId === lec.id;
  if (
    !isSelf &&
    deptIds !== null &&
    (!lec.departmentId || !deptIds.includes(lec.departmentId)) &&
    auth.user.lecturerId !== lec.id
  ) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy giảng viên trong phạm vi.", requestId);
  }

  const history = await prisma.lecturerSemesterProfile.findMany({
    where: {
      lecturerId,
      ...(semesterId ? { semesterId } : {}),
    },
    include: {
      semester: { include: { academicYear: true } },
      verifier: { select: { fullName: true } },
      approver: { select: { fullName: true } },
    },
    orderBy: [{ semester: { startDate: "desc" } }, { version: "desc" }],
    take: 50,
  });

  return NextResponse.json(
    history.map((h) => ({
      id: h.id,
      semester_id: h.semesterId,
      semester_label: `${h.semester.academicYear.code} • ${h.semester.code}`,
      version: h.version,
      m1_status: h.m1Status,
      verification_status: h.verificationStatus,
      source_employment_raw: h.sourceEmploymentRaw,
      effective_from: h.effectiveFrom.toISOString().slice(0, 10),
      effective_to: h.effectiveTo?.toISOString().slice(0, 10) ?? null,
      evidence_ref: h.evidenceRef,
      notes: h.notes,
      verified_by: h.verifier?.fullName ?? null,
      approved_by: h.approver?.fullName ?? null,
      created_at: h.createdAt.toISOString(),
    }))
  );
}
