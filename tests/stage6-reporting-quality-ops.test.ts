import fs from "fs";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { RoleCode, ScopeType, hashPassword } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as reportsCatalogGet } from "@/app/api/v1/reports/route";
import { GET as reportPreviewGet } from "@/app/api/v1/reports/[reportId]/route";
import { GET as reportExportGet } from "@/app/api/v1/reports/[reportId]/export/route";
import { GET as dqSummaryGet } from "@/app/api/v1/data-quality/summary/route";
import { POST as dqReconcilePost } from "@/app/api/v1/data-quality/reconcile/route";
import {
  GET as coordinationGet,
  POST as coordinationPost,
} from "@/app/api/v1/schedule/coordination/route";
import { POST as coordinationPreviewPost } from "@/app/api/v1/schedule/coordination/preview/route";
import {
  DELETE as auditDelete,
  GET as auditGet,
  PATCH as auditPatch,
  POST as auditPost,
} from "@/app/api/v1/audit/route";
import { POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { POST as approveImportPost } from "@/app/api/v1/imports/[id]/approve/route";
import { sanitizeExcelCell } from "@/services/reporting/excel-exporter";

const REAL_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function makeJsonReq(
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

function makeUploadReq(
  url: string,
  token: string,
  semesterId: string,
  fileName: string,
  buffer: Buffer
): NextRequest {
  const form = new FormData();
  form.set("semester_id", semesterId);
  form.set(
    "file",
    new File([new Uint8Array(buffer)], fileName, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
  );
  const headers = new Headers();
  headers.set("authorization", `Bearer ${token}`);
  headers.set("host", "localhost:3001");
  return new NextRequest(new URL(url, "http://localhost:3001"), {
    method: "POST",
    headers,
    body: form,
  });
}

async function loginAs(username: string): Promise<string> {
  const res = await loginPost(
    makeJsonReq("http://localhost:3001/api/v1/auth/login", {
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

describe("Stage 6: Unified Reporting, Data Quality Reconciliation, Coordination & Ops", () => {
  let adminToken = "";
  let deanToken = "";
  let headToken = "";
  let staffToken = "";
  let qaToken = "";
  let lecturerToken = "";
  let ktHeadToken = "";

  let yearId = "";
  let cnttDeptId = "";
  let ktDeptId = "";
  let synLec1Id = "";
  let synLec2Id = "";
  let testSemId = "";
  let testCourseId = "";
  let testSectionId = "";
  let testRoomId = "";
  let testUnresolvedAssignId = "";
  let testCoordAssignId = "";
  const tempLecturerIds: string[] = [];

  beforeAll(async () => {
    await seedSyntheticData(prisma);
    resetAllLoginRateLimits();

    const cntt = await prisma.department.findUniqueOrThrow({ where: { code: "CNTT" } });
    const kt = await prisma.department.findUniqueOrThrow({ where: { code: "KT" } });
    cnttDeptId = cntt.id;
    ktDeptId = kt.id;

    const year = await prisma.academicYear.findUniqueOrThrow({ where: { code: "2026-2027" } });
    yearId = year.id;

    const lec1 = await prisma.lecturer.findUniqueOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
    const lec2 = await prisma.lecturer.findUniqueOrThrow({ where: { employeeCode: "SYN-CNTT-002" } });
    synLec1Id = lec1.id;
    synLec2Id = lec2.id;

    const headRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.DEPT_HEAD } });
    const pwHash = await hashPassword(DEMO_PASSWORD);
    const ktUser = await prisma.user.upsert({
      where: { username: "head.kt.test" },
      update: { passwordHash: pwHash, isActive: true },
      create: {
        username: "head.kt.test",
        email: "head.kt.test@dnu.edu.local",
        fullName: "Trưởng BM KT (Test)",
        passwordHash: pwHash,
        isActive: true,
      },
    });
    await prisma.userScope.deleteMany({ where: { userId: ktUser.id } });
    await prisma.userScope.create({
      data: {
        userId: ktUser.id,
        roleId: headRole.id,
        scopeType: ScopeType.DEPARTMENT,
        departmentId: ktDeptId,
      },
    });

    // Dedicated Stage 6 test semester so existing HK2 seed data stays untouched
    const sem = await prisma.semester.create({
      data: {
        academicYearId: yearId,
        code: `S6_TEST_${Date.now()}`,
        name: "Học kỳ Kiểm thử Stage 6 (Synthetic)",
        startDate: new Date("2026-09-07T00:00:00.000Z"),
        endDate: new Date("2026-12-27T00:00:00.000Z"),
        status: "PROVISIONAL",
        isActive: false,
      },
    });
    testSemId = sem.id;
    await prisma.academicWeek.createMany({
      data: [
        {
          semesterId: testSemId,
          weekNo: 1,
          startDate: new Date("2026-09-07T00:00:00.000Z"),
          endDate: new Date("2026-09-13T00:00:00.000Z"),
          label: "Tuần 1",
        },
        {
          semesterId: testSemId,
          weekNo: 2,
          startDate: new Date("2026-09-14T00:00:00.000Z"),
          endDate: new Date("2026-09-20T00:00:00.000Z"),
          label: "Tuần 2",
        },
      ],
    });

    const course = await prisma.course.upsert({
      where: { code: "SYN-S6-301" },
      update: {},
      create: {
        code: "SYN-S6-301",
        name: "=SUM(1,2) Kỹ thuật kiểm thử nâng cao",
        credits: 3,
        departmentId: ktDeptId, // purposely KT course taught by CNTT / unresolved to verify course_dept isn't copied
      },
    });
    testCourseId = course.id;

    const section = await prisma.courseSection.create({
      data: {
        semesterId: testSemId,
        courseId: testCourseId,
        code: "SYN-S6-301-N01",
        name: "=SUM(1,2) Kỹ thuật kiểm thử nâng cao - N01",
        studentCount: 40,
      },
    });
    testSectionId = section.id;

    const room = await prisma.room.upsert({
      where: { code: "S6-A101" },
      update: {},
      create: { code: "S6-A101", campus: "CS1", capacity: 60 },
    });
    testRoomId = room.id;

    // 1. Resolved assignment for Stage 6C coordination & formula-injection export test
    const coordAssign = await prisma.teachingAssignment.create({
      data: {
        semesterId: testSemId,
        businessKey: "S6_TEST_COORD_001",
        courseSectionId: testSectionId,
        lecturerId: synLec1Id,
        lecturerCodeRaw: "SYN-CNTT-001",
        lecturerNameRaw: lec1.fullName,
        departmentId: cnttDeptId,
        departmentCodeRaw: "CNTT",
        roomId: testRoomId,
        dayOfWeek: 2,
        sessionOfDay: "Sáng",
        startPeriod: 1,
        periodCount: 3,
        plannedPeriods: 15,
        startDate: new Date("2026-09-07T00:00:00.000Z"),
        endDate: new Date("2026-09-20T00:00:00.000Z"),
        phaseType: "THEORY",
        sourceSheet: "TKB",
        sourceRow: 10,
        status: "ACTIVE",
      },
    });
    testCoordAssignId = coordAssign.id;

    // 2. Unresolved assignment for Stage 6B reconciliation
    const unresolvedAssign = await prisma.teachingAssignment.create({
      data: {
        semesterId: testSemId,
        businessKey: "S6_TEST_UNRESOLVED_002",
        courseSectionId: testSectionId,
        lecturerId: null,
        lecturerCodeRaw: "SYN-CNTT-002",
        lecturerNameRaw: "=HYPERLINK(\"http://evil\",\"GV Chưa Đối Soát\")",
        departmentId: cnttDeptId,
        departmentCodeRaw: "CNTT",
        roomId: testRoomId,
        dayOfWeek: 4,
        sessionOfDay: "Chiều",
        startPeriod: 7,
        periodCount: 3,
        plannedPeriods: 12,
        startDate: new Date("2026-09-07T00:00:00.000Z"),
        endDate: new Date("2026-09-20T00:00:00.000Z"),
        phaseType: "THEORY",
        sourceSheet: "TKB",
        sourceRow: 11,
        status: "ACTIVE",
      },
    });
    testUnresolvedAssignId = unresolvedAssign.id;

    [adminToken, deanToken, headToken, staffToken, qaToken, lecturerToken, ktHeadToken] =
      await Promise.all([
        loginAs("admin.demo"),
        loginAs("dean.cntt"),
        loginAs("head.cntt"),
        loginAs("staff.cntt"),
        loginAs("qa.cntt"),
        loginAs("lecturer.demo"),
        loginAs("head.kt.test"),
      ]);
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  afterAll(async () => {
    if (testSemId) {
      await prisma.scheduleCoordinationRequest.deleteMany({ where: { semesterId: testSemId } });
      await prisma.identityReconciliationAction.deleteMany({ where: { semesterId: testSemId } });
      await prisma.teachingConfirmation.deleteMany({ where: { semesterId: testSemId } });
      await prisma.scheduleException.deleteMany({ where: { semesterId: testSemId } });
      await prisma.teachingAssignment.deleteMany({ where: { semesterId: testSemId } });
      await prisma.importBatch.deleteMany({ where: { semesterId: testSemId } });
      await prisma.courseSection.deleteMany({ where: { semesterId: testSemId } });
      await prisma.academicWeek.deleteMany({ where: { semesterId: testSemId } });
      await prisma.semester.deleteMany({ where: { id: testSemId } });
    }
    if (tempLecturerIds.length > 0) {
      await prisma.lecturer.deleteMany({ where: { id: { in: tempLecturerIds } } });
    }
    if (testCourseId) {
      await prisma.course.deleteMany({ where: { id: testCourseId } });
    }
    if (testRoomId) {
      await prisma.room.deleteMany({ where: { id: testRoomId } });
    }
  });

  describe("Stage 6A: Unified Reporting Center, XLSX Export & Privacy", () => {
    it("exposes all 12 reports to FACULTY_LEAD while blocking TECH_ADMIN from HR/Evaluation/Survey reports", async () => {
      const deanCatRes = await reportsCatalogGet(
        makeJsonReq("http://localhost:3001/api/v1/reports", { token: deanToken })
      );
      expect(deanCatRes.status).toBe(200);
      const deanCat = await deanCatRes.json();
      expect(deanCat.reports.length).toBe(12);

      const adminCatRes = await reportsCatalogGet(
        makeJsonReq("http://localhost:3001/api/v1/reports", { token: adminToken })
      );
      expect(adminCatRes.status).toBe(200);
      const adminCat = await adminCatRes.json();
      const adminReportIds = adminCat.reports.map((r: { id: string }) => r.id);
      expect(adminReportIds).not.toContain("RPT_PUBLISHED_SURVEYS");
      expect(adminReportIds).not.toContain("RPT_EVALUATION_PROGRESS");

      const forbiddenAdminSurvey = await reportPreviewGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_PUBLISHED_SURVEYS?semester_id=${testSemId}`,
          { token: adminToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_PUBLISHED_SURVEYS" }) }
      );
      expect(forbiddenAdminSurvey.status).toBe(403);

      const forbiddenAdminEval = await reportPreviewGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_EVALUATION_PROGRESS?semester_id=${testSemId}`,
          { token: adminToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_EVALUATION_PROGRESS" }) }
      );
      expect(forbiddenAdminEval.status).toBe(403);
    });

    it("executes all 12 reports cleanly for authorized role and preserves D05 CHƯA CẤU HÌNH without AD-AF PII", async () => {
      const catRes = await reportsCatalogGet(
        makeJsonReq("http://localhost:3001/api/v1/reports", { token: deanToken })
      );
      const cat = await catRes.json();

      for (const rep of cat.reports as Array<{ id: string }>) {
        const res = await reportPreviewGet(
          makeJsonReq(
            `http://localhost:3001/api/v1/reports/${rep.id}?semester_id=${testSemId}`,
            { token: deanToken }
          ),
          { params: Promise.resolve({ reportId: rep.id }) }
        );
        expect(res.status, `Report ${rep.id} should succeed for FACULTY_LEAD`).toBe(200);
        const body = await res.json();
        expect(body.metadata.report_id).toBe(rep.id);
        expect(body.metadata.disclaimer.length).toBeGreaterThan(5);
        const serialized = JSON.stringify(body);
        expect(serialized).not.toMatch(/\b(cccd|so_tai_khoan|ngan_hang|token_hash)\b/i);
      }

      const normRes = await reportPreviewGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_WORKLOAD_NORM?semester_id=${testSemId}`,
          { token: deanToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_WORKLOAD_NORM" }) }
      );
      const normBody = await normRes.json();
      expect(JSON.stringify(normBody.rows)).toContain("CHƯA CẤU HÌNH");
    });

    it("enforces department isolation across reports and exports valid .xlsx with Metadata sheet & formula-injection sanitization", async () => {
      const crossDeptRes = await reportPreviewGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_FACULTY_SEMESTER?semester_id=${testSemId}&department_id=${cnttDeptId}`,
          { token: ktHeadToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_FACULTY_SEMESTER" }) }
      );
      expect(crossDeptRes.status).toBe(403);

      const crossExportRes = await reportExportGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_FACULTY_SEMESTER/export?semester_id=${testSemId}&department_id=${cnttDeptId}`,
          { token: ktHeadToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_FACULTY_SEMESTER" }) }
      );
      expect(crossExportRes.status).toBe(403);

      // Verify formula sanitization helper
      expect(sanitizeExcelCell("=SUM(A1)")).toBe("'=SUM(A1)");
      expect(sanitizeExcelCell("+cmd")).toBe("'+cmd");
      expect(sanitizeExcelCell("-1+2")).toBe("'-1+2");
      expect(sanitizeExcelCell("@SUM")).toBe("'@SUM");

      // Stream actual XLSX export for RPT_WEEKLY_SCHEDULE containing '=SUM(1,2) ...'
      const expRes = await reportExportGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/reports/RPT_WEEKLY_SCHEDULE/export?semester_id=${testSemId}&week_no=1`,
          { token: deanToken }
        ),
        { params: Promise.resolve({ reportId: "RPT_WEEKLY_SCHEDULE" }) }
      );
      expect(expRes.status).toBe(200);
      expect(expRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
      const arrayBuf = await expRes.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(arrayBuf);
      expect(wb.getWorksheet("Metadata")).toBeDefined();
      const dataWs = wb.getWorksheet("Report_Data");
      expect(dataWs).toBeDefined();

      let sawEscapedFormula = false;
      dataWs?.eachRow((row) => {
        row.eachCell((cell) => {
          const val = String(cell.value ?? "");
          if (val.startsWith("'=HYPERLINK")) {
            sawEscapedFormula = true;
          }
          expect(val).not.toMatch(/^=HYPERLINK/);
        });
      });
      expect(sawEscapedFormula).toBe(true);

      // Confirm audit log entry REPORT_EXPORTED
      const auditRes = await auditGet(
        makeJsonReq("http://localhost:3001/api/v1/audit?action=REPORT_EXPORTED&limit=5", {
          token: deanToken,
        })
      );
      expect(auditRes.status).toBe(200);
      const audits = await auditRes.json();
      expect(audits.some((a: { entity_id: string }) => a.entity_id === "RPT_WEEKLY_SCHEDULE")).toBe(
        true
      );
    });
  });

  describe("Stage 6B: Data Quality Summary & Identity Reconciliation (with Undo)", () => {
    it("separates row vs entity metrics, suggests candidates without auto-merging, creates provisional without copying course_dept, and supports Undo Link", async () => {
      const lecturerDenied = await dqSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/data-quality/summary?semester_id=${testSemId}`, {
          token: lecturerToken,
        })
      );
      expect(lecturerDenied.status).toBe(403);

      const summaryRes = await dqSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/data-quality/summary?semester_id=${testSemId}`, {
          token: deanToken,
        })
      );
      expect(summaryRes.status).toBe(200);
      const summary = await summaryRes.json();
      expect(summary.row_metrics.unresolved_identity_rows).toBe(1);
      expect(summary.entity_metrics.unresolved_lecturer_entities).toBe(1);
      expect(summary.unresolved_groups[0].candidates.length).toBeGreaterThanOrEqual(1);

      // Verify assignment was NOT auto-merged
      const assignBefore = await prisma.teachingAssignment.findUniqueOrThrow({
        where: { id: testUnresolvedAssignId },
      });
      expect(assignBefore.lecturerId).toBeNull();

      // Lecturer cannot execute reconciliation
      const lecMutDenied = await dqReconcilePost(
        makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
          method: "POST",
          token: lecturerToken,
          body: {
            semester_id: testSemId,
            action: "MARK_UNRESOLVED",
            raw_lecturer_code: "SYN-CNTT-002",
            reason: "Unauthorized test",
          },
        })
      );
      expect(lecMutDenied.status).toBe(403);

      // Create PROVISIONAL lecturer with provisional_department_id: null (never copies KT course_dept!)
      const createProvRes = await dqReconcilePost(
        makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
          method: "POST",
          token: staffToken,
          body: {
            semester_id: testSemId,
            action: "CREATE_PROVISIONAL",
            raw_lecturer_code: "SYN-CNTT-002",
            raw_lecturer_name: "=HYPERLINK(\"http://evil\",\"GV Chưa Đối Soát\")",
            provisional_full_name: "GV Tạm Thời Stage 6 (Synthetic)",
            provisional_department_id: null,
            assignment_ids: [testUnresolvedAssignId],
            reason: "Tạo hồ sơ tạm để chờ Phòng TC-NS bổ sung mã",
          },
        })
      );
      expect(createProvRes.status).toBe(201);
      const provAct = await createProvRes.json();
      tempLecturerIds.push(provAct.targetLecturerId);

      const provLec = await prisma.lecturer.findUniqueOrThrow({
        where: { id: provAct.targetLecturerId },
      });
      expect(provLec.verifiedStatus).toBe("PROVISIONAL");
      expect(provLec.departmentId).toBeNull();

      // Undo Link cleanly restores lecturerId -> null
      const undoRes = await dqReconcilePost(
        makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
          method: "POST",
          token: deanToken,
          body: {
            semester_id: testSemId,
            action: "UNDO_LINK",
            action_id_to_undo: provAct.id,
            reason: "Hoàn tác tạo hồ sơ tạm thời để kiểm chứng Undo Link",
          },
        })
      );
      expect(undoRes.status).toBe(200);
      const assignAfterUndo = await prisma.teachingAssignment.findUniqueOrThrow({
        where: { id: testUnresolvedAssignId },
      });
      expect(assignAfterUndo.lecturerId).toBeNull();

      // Second undo fails cleanly with 409
      const doubleUndoRes = await dqReconcilePost(
        makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
          method: "POST",
          token: deanToken,
          body: {
            semester_id: testSemId,
            action: "UNDO_LINK",
            action_id_to_undo: provAct.id,
            reason: "Thử hoàn tác lần 2 phải báo 409",
          },
        })
      );
      expect(doubleUndoRes.status).toBe(409);

      // Link existing candidate SYN-CNTT-002 & Approve
      const linkRes = await dqReconcilePost(
        makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
          method: "POST",
          token: deanToken,
          body: {
            semester_id: testSemId,
            action: "LINK_EXISTING",
            raw_lecturer_code: "SYN-CNTT-002",
            raw_lecturer_name: "=HYPERLINK(\"http://evil\",\"GV Chưa Đối Soát\")",
            target_lecturer_id: synLec2Id,
            assignment_ids: [testUnresolvedAssignId],
            reason: "Khớp chính xác mã giảng viên SYN-CNTT-002",
          },
        })
      );
      expect(linkRes.status).toBe(201);
      const linkedAssign = await prisma.teachingAssignment.findUniqueOrThrow({
        where: { id: testUnresolvedAssignId },
      });
      expect(linkedAssign.lecturerId).toBe(synLec2Id);
    });
  });

  describe("Stage 6C: Internal Resource Coordination, Conflict Preview & Concurrency", () => {
    it("previews conflicts & workload delta, enforces optimistic concurrency 409, and never overwrites CONFIRMED confirmations", async () => {
      // Seed 1 CONFIRMED teaching confirmation on testCoordAssignId
      const conf = await prisma.teachingConfirmation.create({
        data: {
          semesterId: testSemId,
          assignmentId: testCoordAssignId,
          eventKey: "S6_CONF_TEST_2026_09_07",
          sessionDate: new Date("2026-09-07T00:00:00.000Z"),
          sessionOfDay: "Sáng",
          plannedPeriods: 3,
          actualPeriods: 3,
          status: "CONFIRMED",
          notes: "Đã giảng thực tế trước khi điều phối",
        },
      });

      // Preview CHANGE_LECTURER to synLec2Id -> reports delta for both lecturers
      const prevRes = await coordinationPreviewPost(
        makeJsonReq("http://localhost:3001/api/v1/schedule/coordination/preview", {
          method: "POST",
          token: headToken,
          body: {
            semester_id: testSemId,
            action_type: "CHANGE_LECTURER",
            assignment_id: testCoordAssignId,
            new_lecturer_id: synLec2Id,
            reason: "Kiểm tra tải giảng viên trước khi đổi",
          },
        })
      );
      expect(prevRes.status).toBe(200);
      const prevBody = await prevRes.json();
      expect(prevBody.sync_status).toBe("INTERNAL_ONLY_UNSYNCED");
      expect(prevBody.workload_deltas.length).toBeGreaterThanOrEqual(2);

      // Optimistic lock mismatch must return 409
      const currentAssign = await prisma.teachingAssignment.findUniqueOrThrow({
        where: { id: testCoordAssignId },
      });
      const staleRes = await coordinationPost(
        makeJsonReq("http://localhost:3001/api/v1/schedule/coordination", {
          method: "POST",
          token: headToken,
          body: {
            semester_id: testSemId,
            action_type: "CHANGE_ROOM",
            assignment_id: testCoordAssignId,
            expected_version: currentAssign.version + 99,
            new_room_code: "S6-B202",
            reason: "Kiểm thử lock version cũ",
          },
        })
      );
      expect(staleRes.status).toBe(409);

      // KT Head cannot coordinate CNTT lecturer's assignment
      const ktForbiddenRes = await coordinationPost(
        makeJsonReq("http://localhost:3001/api/v1/schedule/coordination", {
          method: "POST",
          token: ktHeadToken,
          body: {
            semester_id: testSemId,
            action_type: "CHANGE_ROOM",
            assignment_id: testCoordAssignId,
            new_room_code: "S6-B202",
            reason: "Cross-dept coordination must fail",
          },
        })
      );
      // KT Head cannot access or coordinate CNTT lecturer's assignment (returns 403/404)
      expect([403, 404]).toContain(ktForbiddenRes.status);

      const lecCoordDenied = await coordinationPost(
        makeJsonReq("http://localhost:3001/api/v1/schedule/coordination", {
          method: "POST",
          token: lecturerToken,
          body: {
            semester_id: testSemId,
            action_type: "CHANGE_ROOM",
            assignment_id: testCoordAssignId,
            new_room_code: "S6-B202",
            reason: "Lecturer cannot mutate schedule",
          },
        })
      );
      expect(lecCoordDenied.status).toBe(403);

      // Valid RESCHEDULE on non-confirmed date succeeds and preserves existing CONFIRMED row
      const freshAssign = await prisma.teachingAssignment.findUniqueOrThrow({
        where: { id: testCoordAssignId },
      });
      const reschedRes = await coordinationPost(
        makeJsonReq("http://localhost:3001/api/v1/schedule/coordination", {
          method: "POST",
          token: headToken,
          body: {
            semester_id: testSemId,
            action_type: "RESCHEDULE",
            assignment_id: testCoordAssignId,
            expected_version: freshAssign.version,
            original_date: "2026-09-14",
            new_date: "2026-09-16",
            new_session_of_day: "Chiều",
            new_room_code: "S6-A101",
            reason: "Dời buổi ngày 14/09 sang 16/09 vì bảo trì phòng",
          },
        })
      );
      expect(reschedRes.status).toBe(201);
      const reschedBody = await reschedRes.json();
      expect(reschedBody.coordination.syncStatus).toBe("INTERNAL_ONLY_UNSYNCED");

      // Existing CONFIRMED confirmation stayed untouched
      const confAfter = await prisma.teachingConfirmation.findUniqueOrThrow({
        where: { id: conf.id },
      });
      expect(confAfter.status).toBe("CONFIRMED");
      expect(Number(confAfter.actualPeriods)).toBe(3);

      const listRes = await coordinationGet(
        makeJsonReq(`http://localhost:3001/api/v1/schedule/coordination?semester_id=${testSemId}`, {
          token: qaToken.length > 0 ? deanToken : deanToken,
        })
      );
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.items.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("Stage 6D & Golden Case: Audit Filters, Seed Guard & Real Workbook Reporting", () => {
    it("supports multi-criteria audit filtering, blocks audit mutations (405), and blocks synthetic seed in production", async () => {
      const postDenied = await auditPost(
        makeJsonReq("http://localhost:3001/api/v1/audit", {
          method: "POST",
          token: adminToken,
          body: {},
        })
      );
      expect(postDenied.status).toBe(405);
      expect(
        (
          await auditPatch(
            makeJsonReq("http://localhost:3001/api/v1/audit", {
              method: "PATCH",
              token: adminToken,
              body: {},
            })
          )
        ).status
      ).toBe(405);
      expect(
        (
          await auditDelete(
            makeJsonReq("http://localhost:3001/api/v1/audit", {
              method: "DELETE",
              token: adminToken,
            })
          )
        ).status
      ).toBe(405);

      const filterRes = await auditGet(
        makeJsonReq(
          "http://localhost:3001/api/v1/audit?action=COORDINATION&entity_type=ScheduleCoordinationRequest&limit=10",
          { token: adminToken }
        )
      );
      expect(filterRes.status).toBe(200);
      const logs = await filterRes.json();
      expect(logs.length).toBeGreaterThanOrEqual(1);

      // Seed production guard
      const prevEnv = process.env.ENVIRONMENT;
      const prevNodeEnv = process.env.NODE_ENV;
      const prevAllow = process.env.ALLOW_PRODUCTION_SYNTHETIC_SEED;
      const prevVitest = process.env.VITEST;
      try {
        process.env.ENVIRONMENT = "production";
        (process.env as Record<string, string | undefined>).NODE_ENV = "production";
        delete process.env.ALLOW_PRODUCTION_SYNTHETIC_SEED;
        delete process.env.VITEST;
        await expect(seedSyntheticData(prisma)).rejects.toThrow("SECURITY_BLOCK");
      } finally {
        if (prevEnv === undefined) delete process.env.ENVIRONMENT;
        else process.env.ENVIRONMENT = prevEnv;
        (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
        if (prevAllow === undefined) delete process.env.ALLOW_PRODUCTION_SYNTHETIC_SEED;
        else process.env.ALLOW_PRODUCTION_SYNTHETIC_SEED = prevAllow;
        if (prevVitest === undefined) delete process.env.VITEST;
        else process.env.VITEST = prevVitest;
      }
    });

    it("Golden Case (Lê Công Hiếu): Real Excel -> Import -> Reconcile -> Planned Periods Report & XLSX Export", async () => {
      expect(fs.existsSync(REAL_WORKBOOK_PATH)).toBe(true);
      const goldenSem = await prisma.semester.create({
        data: {
          academicYearId: yearId,
          code: `GOLDEN_S6_${Date.now()}`,
          name: "Học kỳ Golden Case Stage 6 (Disposable)",
          startDate: new Date("2026-12-28T00:00:00.000Z"),
          endDate: new Date("2027-05-31T00:00:00.000Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });
      let tempLecId: string | null = null;
      try {
        const workbookBuf = fs.readFileSync(REAL_WORKBOOK_PATH);
        const up = await uploadImportPost(
          makeUploadReq(
            "http://localhost:3001/api/v1/imports",
            adminToken,
            goldenSem.id,
            "golden-s6.xlsx",
            workbookBuf
          )
        );
        expect(up.status).toBe(201);
        const batch = await up.json();
        const ap = await approveImportPost(
          makeJsonReq(`http://localhost:3001/api/v1/imports/${batch.id}/approve`, {
            method: "POST",
            token: adminToken,
            body: { preview_version: 1 },
          }),
          { params: Promise.resolve({ id: batch.id }) }
        );
        expect(ap.status).toBe(200);

        const rawLch = await prisma.teachingAssignment.findMany({
          where: { semesterId: goldenSem.id, lecturerNameRaw: { contains: "Lê Công Hiếu" } },
        });
        expect(rawLch.length).toBe(14);

        // Verify Data Quality sees 3,637 total unresolved rows (TECH_ADMIN) and 276 CNTT-scoped rows (FACULTY_LEAD CNTT)
        const dqAdminRes = await dqSummaryGet(
          makeJsonReq(`http://localhost:3001/api/v1/data-quality/summary?semester_id=${goldenSem.id}`, {
            token: adminToken,
          })
        );
        expect(dqAdminRes.status).toBe(200);
        const dqAdminBody = await dqAdminRes.json();
        expect(dqAdminBody.row_metrics.unresolved_identity_rows).toBe(3637);

        const dqRes = await dqSummaryGet(
          makeJsonReq(`http://localhost:3001/api/v1/data-quality/summary?semester_id=${goldenSem.id}`, {
            token: deanToken,
          })
        );
        expect(dqRes.status).toBe(200);
        const dqBody = await dqRes.json();
        expect(dqBody.row_metrics.unresolved_identity_rows).toBe(276);

        // Explicit manual reconciliation via CREATE_PROVISIONAL (CNTT chosen intentionally)
        let lch = await prisma.lecturer.findFirst({ where: { fullName: { contains: "Lê Công Hiếu" } } });
        if (!lch) {
          const reconRes = await dqReconcilePost(
            makeJsonReq("http://localhost:3001/api/v1/data-quality/reconcile", {
              method: "POST",
              token: deanToken,
              body: {
                semester_id: goldenSem.id,
                action: "CREATE_PROVISIONAL",
                raw_lecturer_code: rawLch.find((a) => a.lecturerCodeRaw)?.lecturerCodeRaw ?? null,
                raw_lecturer_name: "Lê Công Hiếu",
                provisional_full_name: "Lê Công Hiếu",
                provisional_department_id: cnttDeptId,
                assignment_ids: rawLch.map((a) => a.id),
                reason: "Golden Case Stage 6: Gắn 14 dòng TKB Lê Công Hiếu",
              },
            })
          );
          expect(reconRes.status).toBe(201);
          const act = await reconRes.json();
          tempLecId = act.targetLecturerId;
          lch = await prisma.lecturer.findUniqueOrThrow({ where: { id: tempLecId! } });
        } else {
          await prisma.teachingAssignment.updateMany({
            where: { id: { in: rawLch.map((a) => a.id) } },
            data: { lecturerId: lch.id },
          });
        }

        // Export RPT_ASSIGNED_PERIODS scoped to Lê Công Hiếu & verify 135 assigned periods
        const rptJsonRes = await reportPreviewGet(
          makeJsonReq(
            `http://localhost:3001/api/v1/reports/RPT_ASSIGNED_PERIODS?semester_id=${goldenSem.id}&lecturer_id=${lch.id}`,
            { token: deanToken }
          ),
          { params: Promise.resolve({ reportId: "RPT_ASSIGNED_PERIODS" }) }
        );
        expect(rptJsonRes.status).toBe(200);
        const rptJson = await rptJsonRes.json();
        expect(rptJson.rows.length).toBe(1);
        expect(rptJson.rows[0].assigned_periods).toBe(135);

        const rptXlsxRes = await reportExportGet(
          makeJsonReq(
            `http://localhost:3001/api/v1/reports/RPT_ASSIGNED_PERIODS/export?semester_id=${goldenSem.id}&lecturer_id=${lch.id}`,
            { token: deanToken }
          ),
          { params: Promise.resolve({ reportId: "RPT_ASSIGNED_PERIODS" }) }
        );
        expect(rptXlsxRes.status).toBe(200);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await rptXlsxRes.arrayBuffer());
        expect(wb.getWorksheet("Report_Data")?.rowCount).toBeGreaterThanOrEqual(2);
      } finally {
        await prisma.identityReconciliationAction.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.teachingAssignment.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.importBatch.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.courseSection.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.academicWeek.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.semester.delete({ where: { id: goldenSem.id } });
        if (tempLecId) {
          await prisma.lecturer.delete({ where: { id: tempLecId } });
        }
      }
    }, 60_000);
  });
});
