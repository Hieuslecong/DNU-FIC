import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập để lấy ngữ cảnh làm việc.", requestId);
  }

  const activeSem =
    (await prisma.semester.findFirst({ where: { isActive: true } })) ??
    (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  const deptIds = auth.authorizedDepartmentIds();
  const departments = await prisma.department.findMany({
    where: deptIds === null ? undefined : deptIds.length > 0 ? { id: { in: deptIds } } : { id: "00000000-0000-0000-0000-000000000000" },
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true },
  });

  return NextResponse.json({
    user: {
      id: auth.user.id,
      username: auth.user.username,
      email: auth.user.email,
      full_name: auth.user.fullName,
      is_synthetic: auth.user.isSynthetic,
      lecturer_id: auth.user.lecturerId,
      roles: Array.from(auth.roles).sort(),
      scopes: auth.scopes.map((s) => ({
        role_code: s.roleCode,
        role_name: s.roleName,
        scope_type: s.scopeType,
        department_id: s.departmentId,
        department_code: s.departmentCode,
        unit_id: s.unitId,
      })),
    },
    active_semester_id: activeSem?.id ?? null,
    active_semester_code: activeSem?.code ?? null,
    departments,
    policy_status: {
      D01_academic_calendar: "PROVISIONAL",
      D02_period_slots: "UNKNOWN",
      D04_m1_official_list: "UNKNOWN",
      D05_workload_policy: "UNKNOWN",
      D09_survey_publication: "DISABLED",
      D10_evaluation_lock: "DISABLED",
    },
  });
}
