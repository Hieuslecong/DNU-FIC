import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeSearchText } from "@/lib/vietnamese";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const m1Status = sp.get("m1_status")?.trim() || null;
  const q = sp.get("q")?.trim() || null;
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("page_size") ?? "25") || 25));

  const sem = semesterId
    ? await prisma.semester.findUnique({ where: { id: semesterId } })
    : (await prisma.semester.findFirst({ where: { isActive: true } })) ??
      (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  const where: Prisma.LecturerWhereInput = {};
  const deptIds = auth.authorizedDepartmentIds();

  if (deptIds !== null) {
    if (deptIds.length > 0) {
      where.departmentId = { in: deptIds };
    } else if (auth.user.lecturerId) {
      where.id = auth.user.lecturerId;
    } else {
      return NextResponse.json({
        items: [],
        total: 0,
        page,
        page_size: pageSize,
        as_of: new Date().toISOString(),
      });
    }
  } else if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) && auth.user.lecturerId) {
    where.id = auth.user.lecturerId;
  }

  if (q) {
    const normQ = normalizeSearchText(q);
    where.OR = [
      { searchName: { contains: normQ, mode: "insensitive" } },
      { employeeCode: { contains: q, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.lecturer.findMany({
    where,
    include: {
      department: true,
      unit: true,
      semesterProfiles: sem
        ? { where: { semesterId: sem.id }, orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }] }
        : false,
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
  });

  const mapped = rows
    .map((lec) => {
      const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
      const profile = profiles[0] ?? null;
      const lecM1 = profile?.m1Status ?? "UNKNOWN";
      return {
        id: lec.id,
        employee_code: lec.employeeCode,
        full_name: lec.fullName,
        degree: lec.degree,
        specialization: lec.specialization,
        department_id: lec.departmentId,
        department_code: lec.department?.code ?? null,
        department_name: lec.department?.name ?? null,
        unit_name: lec.unit?.name ?? null,
        verified_status: lec.verifiedStatus,
        m1_status: lecM1,
        source_employment_raw: profile?.sourceEmploymentRaw ?? null,
        assigned_periods: null,
        standard_hours_forecast: null,
        target_hours: null,
        delta_hours: null,
        workload_status: "UNKNOWN",
        is_synthetic: lec.isSynthetic,
      };
    })
    .filter((item) => (!m1Status ? true : item.m1_status === m1Status));

  const total = mapped.length;
  const start = (page - 1) * pageSize;
  const items = mapped.slice(start, start + pageSize);

  return NextResponse.json({
    items,
    total,
    page,
    page_size: pageSize,
    as_of: new Date().toISOString(),
  });
}
