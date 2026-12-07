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

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const semesterId = req.nextUrl.searchParams.get("semester_id")?.trim() || null;
  if (!q) {
    return NextResponse.json([]);
  }

  const normQ = normalizeSearchText(q);
  const sem = semesterId
    ? await prisma.semester.findUnique({ where: { id: semesterId } })
    : (await prisma.semester.findFirst({ where: { isActive: true } })) ??
      (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  const deptIds = auth.authorizedDepartmentIds();
  const where: Prisma.LecturerWhereInput = {
    OR: [
      { searchName: { contains: normQ, mode: "insensitive" } },
      { employeeCode: { contains: q, mode: "insensitive" } },
    ],
  };

  if (deptIds !== null) {
    if (deptIds.length > 0) {
      where.departmentId = { in: deptIds };
    } else if (auth.user.lecturerId) {
      where.id = auth.user.lecturerId;
    } else {
      return NextResponse.json([]);
    }
  } else if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) && auth.user.lecturerId) {
    where.id = auth.user.lecturerId;
  }

  const lecturers = await prisma.lecturer.findMany({
    where,
    include: {
      department: true,
      semesterProfiles: sem ? { where: { semesterId: sem.id }, orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }] } : false,
    },
    orderBy: [{ fullName: "asc" }, { id: "asc" }],
    take: 15,
  });

  return NextResponse.json(
    lecturers.map((lec) => {
      const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
      const m1 = profiles[0]?.m1Status ?? "UNKNOWN";
      return {
        entity_type: "lecturer",
        id: lec.id,
        title: lec.fullName,
        subtitle: `${lec.employeeCode ?? "Chưa có mã"} • ${lec.department?.name ?? "Chưa gán khoa"}`,
        badge: m1,
        route: `/faculty/${lec.id}`,
      };
    })
  );
}
