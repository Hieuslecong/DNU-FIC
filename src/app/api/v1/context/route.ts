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
  const [departments, academicYears, policyCount, verifiedM1Count, publishedSurveyCount, openEvalCount] = await Promise.all([
    prisma.department.findMany({
      where: deptIds === null ? undefined : deptIds.length > 0 ? { id: { in: deptIds } } : { id: "00000000-0000-0000-0000-000000000000" },
      orderBy: { name: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.academicYear.findMany({
      orderBy: { startDate: "desc" },
      select: { id: true, code: true, startDate: true, endDate: true },
    }),
    activeSem
      ? prisma.policyVersion.count({
          where: {
            policyType: "WORKLOAD",
            status: "APPROVED",
            isSynthetic: false,
            OR: [{ semesterId: activeSem.id }, { academicYearId: activeSem.academicYearId }],
          },
        })
      : Promise.resolve(0),
    activeSem
      ? prisma.lecturerSemesterProfile.count({
          where: { semesterId: activeSem.id, verificationStatus: "VERIFIED" },
        })
      : Promise.resolve(0),
    activeSem
      ? prisma.surveyAggregate.count({
          where: { semesterId: activeSem.id, publishState: "PUBLISHED" },
        })
      : Promise.resolve(0),
    activeSem
      ? prisma.evaluationCycle.count({
          where: { semesterId: activeSem.id, status: "OPEN", isSynthetic: false },
        })
      : Promise.resolve(0),
  ]);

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
    academic_years: academicYears.map((y) => ({
      id: y.id,
      code: y.code,
      name: `Năm học ${y.code}`,
      start_date: y.startDate.toISOString().slice(0, 10),
      end_date: y.endDate.toISOString().slice(0, 10),
      status: "ACTIVE",
    })),
    policy_status: {
      D01_academic_calendar: activeSem ? "CONFIGURED" : "PROVISIONAL",
      D02_period_slots: "STANDARD_DNU",
      D04_m1_official_list: verifiedM1Count > 0 ? "CONFIGURED" : "UNKNOWN",
      D05_workload_policy: policyCount > 0 ? "APPROVED" : "UNKNOWN",
      D09_survey_publication: publishedSurveyCount > 0 ? "CONFIGURED" : "DISABLED",
      D10_evaluation_lock: openEvalCount > 0 ? "OPEN" : "DISABLED",
    },
  });
}
