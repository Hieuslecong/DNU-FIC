import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const semesterId = req.nextUrl.searchParams.get("semester_id")?.trim() || null;
  const sem = semesterId
    ? await prisma.semester.findUnique({ where: { id: semesterId } })
    : (await prisma.semester.findFirst({ where: { isActive: true } })) ??
      (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  const lec = await prisma.lecturer.findUnique({
    where: { id },
    include: {
      department: true,
      unit: true,
      semesterProfiles: sem
        ? { where: { semesterId: sem.id }, orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }] }
        : false,
    },
  });

  if (!lec) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const deptIds = auth.authorizedDepartmentIds();
  let allowed = false;
  if (deptIds === null) {
    allowed = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER) ? auth.user.lecturerId === lec.id : true;
  } else {
    allowed = Boolean((lec.departmentId && deptIds.includes(lec.departmentId)) || auth.user.lecturerId === lec.id);
  }

  if (!allowed) {
    return jsonError(404, "LECTURER_NOT_FOUND", "Không tìm thấy hồ sơ giảng viên trong phạm vi cho phép.", requestId);
  }

  const profiles = Array.isArray(lec.semesterProfiles) ? lec.semesterProfiles : [];
  const profile = profiles[0] ?? null;

  return NextResponse.json({
    id: lec.id,
    employee_code: lec.employeeCode,
    full_name: lec.fullName,
    degree: lec.degree,
    specialization: lec.specialization,
    department_code: lec.department?.code ?? null,
    department_name: lec.department?.name ?? null,
    unit_name: lec.unit?.name ?? null,
    verified_status: lec.verifiedStatus,
    m1_status: profile?.m1Status ?? "UNKNOWN",
    source_employment_raw: profile?.sourceEmploymentRaw ?? null,
    fte: profile?.fte ? profile.fte.toString() : null,
    semester_id: sem?.id ?? null,
    assigned_periods: null,
    confirmed_periods: null,
    standard_hours_actual: null,
    standard_hours_forecast: null,
    target_hours: null,
    delta_hours: null,
    workload_status: "UNKNOWN",
    reason_codes: ["SCHEDULE_NOT_IMPORTED", "POLICY_MISSING", "CONFIRMATION_MISSING"],
    today_schedule_state: "NO_RECORD_UNKNOWN",
    next_session_state: "NO_RECORD_UNKNOWN",
    survey_state: "DISABLED_PENDING_D09",
    evaluation_state: "DRAFT_PENDING_D10",
    is_synthetic: lec.isSynthetic,
    version: lec.version,
    as_of: new Date().toISOString(),
  });
}
