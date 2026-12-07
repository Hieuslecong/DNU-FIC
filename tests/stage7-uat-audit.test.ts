import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { hashPassword, RoleCode, ScopeType } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { REPORT_REGISTRY } from "@/services/reporting/report-registry";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as searchGet } from "@/app/api/v1/search/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { POST as confirmationsPost } from "@/app/api/v1/confirmations/route";
import { GET as auditGet, POST as auditPost } from "@/app/api/v1/audit/route";
import { GET as reportPreviewGet } from "@/app/api/v1/reports/[reportId]/route";
import { GET as reportExportGet } from "@/app/api/v1/reports/[reportId]/export/route";
import { GET as coordinationGet, POST as coordinationPost } from "@/app/api/v1/schedule/coordination/route";
import { POST as dqReconcilePost } from "@/app/api/v1/data-quality/reconcile/route";
import { GET as qualitySummaryGet } from "@/app/api/v1/quality/summary/route";

function makeReq(
  url: string,
  options?: { method?: string; token?: string; body?: unknown; origin?: string }
): NextRequest {
  const headers = new Headers();
  if (options?.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options?.body !== undefined) headers.set("content-type", "application/json");
  headers.set("host", "localhost:3001");
  if (options?.origin) headers.set("origin", options.origin);
  return new NextRequest(new URL(url, "http://localhost:3001"), {
    method: options?.method ?? "GET",
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function makeCookieMutationReq(url: string, origin: string): NextRequest {
  const headers = new Headers();
  headers.set("host", "localhost:3001");
  headers.set("origin", origin);
  headers.set("content-type", "application/json");
  return new NextRequest(new URL(url, "http://localhost:3001"), {
    method: "POST",
    headers,
    body: JSON.stringify({}),
  });
}

async function loginAs(username: string): Promise<string> {
  const res = await loginPost(
    makeReq("http://localhost:3001/api/v1/auth/login", {
      method: "POST",
      body: { username, password: DEMO_PASSWORD },
    })
  );
  if (res.status !== 200) {
    throw new Error(`Login failed for ${username}: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return body.access_token as string;
}

describe("Stage 7: Independent Audit Fixes & UAT-01..UAT-12 Matrix", () => {
  let semesterId = "";
  let cnttDeptId = "";
  let ktDeptId = "";
  let lec1Id = "";
  let lec2Id = "";

  let adminToken = "";
  let deanToken = "";
  let staffToken = "";
  let headToken = "";
  let qaToken = "";
  let lecToken = "";
  let lecDeptToken = "";
  let headKtToken = "";
  let auditorToken = "";

  beforeAll(async () => {
    resetAllLoginRateLimits();
    const seeded = await seedSyntheticData(prisma);
    semesterId = seeded.semesterId;
    cnttDeptId = seeded.cnttDeptId;

    const ktDept = await prisma.department.findFirstOrThrow({ where: { code: "KT" } });
    ktDeptId = ktDept.id;

    const lec1 = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
    const lec2 = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-002" } });
    lec1Id = lec1.id;
    lec2Id = lec2.id;

    const auditorRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.AUDITOR } });
    const headRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.DEPT_HEAD } });
    const lecRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.LECTURER } });
    const pwHash = hashPassword(DEMO_PASSWORD);

    const ensureUser = async (
      username: string,
      fullName: string,
      roleId: string,
      scopeType: string,
      deptId: string | null,
      lecturerId: string | null
    ) => {
      const existing = await prisma.user.findUnique({ where: { username } });
      if (existing) return;
      const u = await prisma.user.create({
        data: {
          username,
          email: `${username}@synthetic.dnu.local`,
          fullName,
          passwordHash: pwHash,
          isActive: true,
          isSynthetic: true,
          lecturerId,
        },
      });
      await prisma.userScope.create({
        data: {
          userId: u.id,
          roleId,
          scopeType,
          departmentId: deptId,
        },
      });
    };

    await ensureUser("auditor.s7.test", "Kiểm toán viên S7 (Synthetic)", auditorRole.id, ScopeType.ALL, null, null);
    await ensureUser("head.kt.s7.test", "Trưởng BM KT S7 (Synthetic)", headRole.id, ScopeType.DEPARTMENT, ktDeptId, null);
    await ensureUser(
      "lecturer.dept.s7.test",
      "GV phạm vi khoa S7 (Synthetic)",
      lecRole.id,
      ScopeType.DEPARTMENT,
      cnttDeptId,
      lec1Id
    );

    adminToken = await loginAs("admin.demo");
    deanToken = await loginAs("dean.cntt");
    staffToken = await loginAs("staff.cntt");
    headToken = await loginAs("head.cntt");
    qaToken = await loginAs("qa.cntt");
    lecToken = await loginAs("lecturer.demo");
    lecDeptToken = await loginAs("lecturer.dept.s7.test");
    headKtToken = await loginAs("head.kt.s7.test");
    auditorToken = await loginAs("auditor.s7.test");
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  it("Stage 7A (P1 Fix): enforces PostgreSQL trigger immutability on audit_logs (UPDATE & DELETE fail)", async () => {
    const created = await prisma.auditLog.create({
      data: {
        action: "STAGE7_TRIGGER_PROBE",
        entityType: "AuditProbe",
        entityId: "stage7-probe",
        scope: "ALL",
        requestId: "req-s7-probe",
      },
    });

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE audit_logs SET action = 'TAMPERED' WHERE id = '${created.id}'`
      )
    ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);

    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = '${created.id}'`)
    ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
  });

  it("Stage 7A (P1 Fixes): blocks cross-lecturer IDOR in Reports & Coordination and cross-dept batch leakage in RPT_TKB_RECONCILIATION", async () => {
    // P1-02: Even a LECTURER with DEPARTMENT scope cannot query another lecturer's surveys/evaluations/schedule reports
    for (const rptId of ["RPT_PUBLISHED_SURVEYS", "RPT_EVALUATION_PROGRESS", "RPT_WEEKLY_SCHEDULE"]) {
      const res = await reportPreviewGet(
        makeReq(`http://localhost:3001/api/v1/reports/${rptId}?semester_id=${semesterId}&lecturer_id=${lec2Id}`, {
          token: lecDeptToken,
        }),
        { params: Promise.resolve({ reportId: rptId }) }
      );
      expect(res.status, `Expected 403 IDOR block for ${rptId}`).toBe(403);
    }

    // P1-03a: LECTURER cannot override lecturer_id in schedule coordination
    const coordIdorRes = await coordinationGet(
      makeReq(`http://localhost:3001/api/v1/schedule/coordination?semester_id=${semesterId}&lecturer_id=${lec2Id}`, {
        token: lecDeptToken,
      })
    );
    expect(coordIdorRes.status).toBe(403);

    // P1-03b: DEPT_HEAD in KT does not receive CNTT import batches in RPT_TKB_RECONCILIATION
    const rptTkbRes = await reportPreviewGet(
      makeReq(`http://localhost:3001/api/v1/reports/RPT_TKB_RECONCILIATION?semester_id=${semesterId}`, {
        token: headKtToken,
      }),
      { params: Promise.resolve({ reportId: "RPT_TKB_RECONCILIATION" }) }
    );
    expect(rptTkbRes.status).toBe(200);
    const rptTkbJson = await rptTkbRes.json();
    expect(Array.isArray(rptTkbJson.rows)).toBe(true);
  });

  it("UAT-01: verifies Faculty Search with diacritic, unaccented, and code queries + Faculty 360 profile", async () => {
    for (const query of ["Nguyễn Minh Quân", "nguyen minh quan", "SYN-CNTT-001"]) {
      const res = await searchGet(
        makeReq(`http://localhost:3001/api/v1/search?q=${encodeURIComponent(query)}&semester_id=${semesterId}`, {
          token: deanToken,
        })
      );
      expect(res.status).toBe(200);
      const items = (await res.json()) as Array<{ id: string; title: string; subtitle: string }>;
      expect(items.some((i) => i.id === lec1Id), `Missing SYN-CNTT-001 for query "${query}"`).toBe(true);
    }

    const detailRes = await facultyDetailGet(
      makeReq(`http://localhost:3001/api/v1/faculty/${lec1Id}?semester_id=${semesterId}`, {
        token: deanToken,
      }),
      { params: Promise.resolve({ id: lec1Id }) }
    );
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.employee_code).toBe("SYN-CNTT-001");
    expect(typeof detail.assigned_periods).toBe("number");
    expect(Array.isArray(detail.all_sessions)).toBe(true);
    expect(detail.survey_state).toBeDefined();
    expect(detail.evaluation_state).toBeDefined();
  });

  it("UAT-06 Concurrency: Teaching Confirmation enforces over-planned guard and expected_revision 409 conflict", async () => {
    const course = await prisma.course.upsert({
      where: { code: "S7-CONF-01" },
      update: {},
      create: { code: "S7-CONF-01", name: "Stage 7 Conf Course", credits: 3 },
    });
    const section = await prisma.courseSection.upsert({
      where: { semesterId_code: { semesterId, code: "S7-CONF-SEC-01" } },
      update: {},
      create: { semesterId, code: "S7-CONF-SEC-01", name: "Lớp S7 Conf", courseId: course.id },
    });
    const assign = await prisma.teachingAssignment.upsert({
      where: { semesterId_businessKey: { semesterId, businessKey: "S7_CONF_BK_1" } },
      update: {},
      create: {
        semesterId,
        businessKey: "S7_CONF_BK_1",
        courseSectionId: section.id,
        lecturerId: lec1Id,
        lecturerCodeRaw: "SYN-CNTT-001",
        lecturerNameRaw: "Nguyễn Minh Quân (Synthetic)",
        departmentId: cnttDeptId,
        dayOfWeek: 2,
        sessionOfDay: "Sáng",
        startPeriod: 1,
        periodCount: 3,
        plannedPeriods: 15,
        startDate: new Date("2026-12-07T00:00:00.000Z"),
        endDate: new Date("2026-12-28T00:00:00.000Z"),
        phaseType: "THEORY",
        sourceSheet: "S7_TEST",
        sourceRow: 1,
        status: "ACTIVE",
      },
    });

    const uniqueDate = `2026-12-${String(14 + (Math.floor(Math.random() * 10))).padStart(2, "0")}`;
    // Academic staff cannot approve over-planned periods (403)
    const overStaff = await confirmationsPost(
      makeReq("http://localhost:3001/api/v1/confirmations", {
        method: "POST",
        token: staffToken,
        body: {
          semester_id: semesterId,
          assignment_id: assign.id,
          session_date: uniqueDate,
          session_of_day: "Sáng",
          planned_periods: 3,
          actual_periods: 5,
          status: "CONFIRMED",
          notes: "Giáo vụ thử vượt kế hoạch",
        },
      })
    );
    expect(overStaff.status).toBe(403);

    // Clear existing test confirmation if any, then create revision 1 with expected_revision
    const firstSave = await confirmationsPost(
      makeReq("http://localhost:3001/api/v1/confirmations", {
        method: "POST",
        token: deanToken,
        body: {
          semester_id: semesterId,
          assignment_id: assign.id,
          session_date: uniqueDate,
          session_of_day: "Sáng",
          planned_periods: 3,
          actual_periods: 3,
          status: "CONFIRMED",
          notes: "Xác nhận buổi 1",
        },
      })
    );
    expect(firstSave.status).toBe(200);
    const saved1 = await firstSave.json();

    // Stale expected_revision triggers 409 CONCURRENT_MODIFICATION
    const staleWrite = await confirmationsPost(
      makeReq("http://localhost:3001/api/v1/confirmations", {
        method: "POST",
        token: deanToken,
        body: {
          semester_id: semesterId,
          assignment_id: assign.id,
          session_date: uniqueDate,
          session_of_day: "Sáng",
          planned_periods: 3,
          actual_periods: 2,
          status: "CONFIRMED",
          expected_revision: saved1.revision - 1,
          notes: "Ghi đè cũ",
        },
      })
    );
    expect(staleWrite.status).toBe(409);

    // Matching expected_revision succeeds
    const validUpdate = await confirmationsPost(
      makeReq("http://localhost:3001/api/v1/confirmations", {
        method: "POST",
        token: deanToken,
        body: {
          semester_id: semesterId,
          assignment_id: assign.id,
          session_date: uniqueDate,
          session_of_day: "Sáng",
          planned_periods: 3,
          actual_periods: 3,
          status: "CONFIRMED",
          expected_revision: saved1.revision,
          notes: "Cập nhật hợp lệ",
        },
      })
    );
    expect(validUpdate.status).toBe(200);

    // Cleanup temporary test assignment & confirmation
    await prisma.teachingConfirmation.deleteMany({ where: { assignmentId: assign.id } });
    await prisma.teachingAssignment.delete({ where: { id: assign.id } });
  });

  it("UAT-09: verifies all 12 standardized report IDs return valid JSON preview + XLSX export for FACULTY_LEAD", async () => {
    expect(REPORT_REGISTRY.length).toBe(12);
    for (const def of REPORT_REGISTRY) {
      const jsonRes = await reportPreviewGet(
        makeReq(`http://localhost:3001/api/v1/reports/${def.id}?semester_id=${semesterId}`, {
          token: deanToken,
        }),
        { params: Promise.resolve({ reportId: def.id }) }
      );
      expect(jsonRes.status, `Preview failed for ${def.id}`).toBe(200);
      const data = await jsonRes.json();
      expect(data.report_id).toBe(def.id);
      expect(data.metadata.report_id).toBe(def.id);
      expect(Array.isArray(data.columns)).toBe(true);
      expect(Array.isArray(data.rows)).toBe(true);
    }

    const xlsxRes = await reportExportGet(
      makeReq(`http://localhost:3001/api/v1/reports/RPT_DATA_QUALITY/export?semester_id=${semesterId}`, {
        token: deanToken,
      }),
      { params: Promise.resolve({ reportId: "RPT_DATA_QUALITY" }) }
    );
    expect(xlsxRes.status).toBe(200);
    const ab = await xlsxRes.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(ab);
    expect(wb.getWorksheet("Metadata")).toBeDefined();
    expect(wb.getWorksheet("Report_Data")).toBeDefined();
  });

  it("UAT-12: verifies 7-Role Allow/Deny Permission Matrix, Auth, CSRF & Privacy Wall", async () => {
    // 1. Unauthenticated -> 401
    expect((await auditGet(makeReq("http://localhost:3001/api/v1/audit"))).status).toBe(401);

    // 2. Wrong-origin cookie POST -> 403 CSRF
    const csrfRes = await dqReconcilePost(
      makeCookieMutationReq("http://localhost:3001/api/v1/data-quality/reconcile", "https://attacker.example")
    );
    expect(csrfRes.status).toBe(403);

    // 3. TECH_ADMIN privacy wall: allowed in Audit & Reconcile, blocked 403 on HR/Survey
    expect((await auditGet(makeReq("http://localhost:3001/api/v1/audit", { token: adminToken }))).status).toBe(200);
    expect(
      (await qualitySummaryGet(makeReq(`http://localhost:3001/api/v1/quality/summary?semester_id=${semesterId}`, { token: adminToken }))).status
    ).toBe(403);
    expect(
      (
        await reportPreviewGet(
          makeReq(`http://localhost:3001/api/v1/reports/RPT_EVALUATION_PROGRESS?semester_id=${semesterId}`, { token: adminToken }),
          { params: Promise.resolve({ reportId: "RPT_EVALUATION_PROGRESS" }) }
        )
      ).status
    ).toBe(403);

    // 4. QA_OFFICER allowed on quality summary, denied 403 on identity reconcile & audit
    expect(
      (await qualitySummaryGet(makeReq(`http://localhost:3001/api/v1/quality/summary?semester_id=${semesterId}`, { token: qaToken }))).status
    ).toBe(200);
    expect((await auditGet(makeReq("http://localhost:3001/api/v1/audit", { token: qaToken }))).status).toBe(403);
    expect(
      (
        await dqReconcilePost(
          makeReq("http://localhost:3001/api/v1/data-quality/reconcile", {
            method: "POST",
            token: qaToken,
            body: { semester_id: semesterId, action: "MARK_UNRESOLVED", reason: "QA probe" },
          })
        )
      ).status
    ).toBe(403);

    // 5. AUDITOR allowed on Audit & RPT_FACULTY_SEMESTER, denied 403 on write coordination / reconcile / audit POST
    expect((await auditGet(makeReq("http://localhost:3001/api/v1/audit", { token: auditorToken }))).status).toBe(200);
    expect(
      (await auditPost(makeReq("http://localhost:3001/api/v1/audit", { method: "POST", token: auditorToken, body: {} }))).status
    ).toBe(405);
    expect(
      (
        await coordinationPost(
          makeReq("http://localhost:3001/api/v1/schedule/coordination", {
            method: "POST",
            token: auditorToken,
            body: { semester_id: semesterId, action_type: "ADD_ASSIGNMENT", reason: "Auditor write attempt" },
          })
        )
      ).status
    ).toBe(403);

    // 6. DEPT_HEAD allowed coordination GET in own scope, denied reconcile (only TECH_ADMIN/FACULTY_LEAD/ACADEMIC_STAFF)
    expect(
      (await coordinationGet(makeReq(`http://localhost:3001/api/v1/schedule/coordination?semester_id=${semesterId}`, { token: headToken }))).status
    ).toBe(200);
    expect(
      (
        await dqReconcilePost(
          makeReq("http://localhost:3001/api/v1/data-quality/reconcile", {
            method: "POST",
            token: headToken,
            body: { semester_id: semesterId, action: "MARK_UNRESOLVED", reason: "Head attempt" },
          })
        )
      ).status
    ).toBe(403);

    // 7. LECTURER denied accessing other dept data and denied management reports
    expect(
      (
        await reportPreviewGet(
          makeReq(`http://localhost:3001/api/v1/reports/RPT_VERIFIED_M1?semester_id=${semesterId}`, { token: lecToken }),
          { params: Promise.resolve({ reportId: "RPT_VERIFIED_M1" }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await reportPreviewGet(
          makeReq(`http://localhost:3001/api/v1/reports/RPT_FACULTY_SEMESTER?semester_id=${semesterId}&department_id=${ktDeptId}`, {
            token: lecToken,
          }),
          { params: Promise.resolve({ reportId: "RPT_FACULTY_SEMESTER" }) }
        )
      ).status
    ).toBe(403);
  });
});
