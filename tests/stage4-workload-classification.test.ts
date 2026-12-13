import fs from "fs";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { hashPassword, RoleCode, ScopeType } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { POST as approveImportPost } from "@/app/api/v1/imports/[id]/approve/route";
import { POST as rollbackImportPost } from "@/app/api/v1/imports/[id]/rollback/route";
import { POST as classifyPost } from "@/app/api/v1/faculty/classifications/route";
import { POST as classifyImportPost } from "@/app/api/v1/faculty/classifications/import/route";
import { GET as classifyHistoryGet } from "@/app/api/v1/faculty/classifications/history/route";
import { GET as policiesGet, POST as policiesPost } from "@/app/api/v1/policies/route";
import { POST as policyPreviewPost } from "@/app/api/v1/policies/[id]/preview/route";
import { POST as policyApprovePost } from "@/app/api/v1/policies/[id]/approve/route";
import { POST as policyArchivePost } from "@/app/api/v1/policies/[id]/archive/route";
import { GET as confirmationsGet, POST as confirmationsPost } from "@/app/api/v1/confirmations/route";
import { POST as confirmationsBulkPost } from "@/app/api/v1/confirmations/bulk/route";
import { GET as workloadSummaryGet } from "@/app/api/v1/workload/summary/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { GET as dashboardSummaryGet } from "@/app/api/v1/dashboard/summary/route";
import { addDec, decToNumber, divDec, mulDec, roundDec, toDec } from "@/services/workload/decimal-math";
import {
  buildScheduleEventKey,
  calculateLecturerWorkloads,
  type LecturerWorkloadInput,
  type PolicyRecordInput,
} from "@/services/workload/workload-calculator";
import { createSyntheticGoldenWorkbook } from "./fixtures/synthetic-tkb";

const REAL_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function makeJsonReq(url: string, options?: { method?: string; token?: string; body?: unknown }): NextRequest {
  const headers = new Headers();
  if (options?.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options?.body !== undefined) headers.set("content-type", "application/json");
  headers.set("host", "localhost:3001");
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
  buffer: Buffer,
  extraFields?: Record<string, string>
): NextRequest {
  const form = new FormData();
  form.set("semester_id", semesterId);
  if (extraFields) {
    for (const [k, v] of Object.entries(extraFields)) {
      form.set(k, v);
    }
  }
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
  expect(res.status).toBe(200);
  const body = await res.json();
  return body.access_token as string;
}

async function createM1RosterWorkbook(rows: Array<{ code: string; name: string; category: string }>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("M1_Roster");
  ws.addRow(["STT", "ma_nv", "ho_ten", "phan_loai"]);
  rows.forEach((r, idx) => ws.addRow([idx + 1, r.code, r.name, r.category]));
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

describe("DNU-FIC V1.1 Stage 4 — Workload Engine, Faculty Classification (D04), Policy (D05), Confirmation (D06)", () => {
  describe("Pure Engine & Exact Decimal Arithmetic", () => {
    it("1. eliminates IEEE-754 floating-point drift (0.1 + 0.2 === 0.3) and handles fractional periods", () => {
      const sum = addDec(toDec("0.1"), toDec("0.2"));
      expect(decToNumber(sum, 2)).toBe(0.3);

      const prod = mulDec(toDec("1.5"), toDec("0.7"));
      expect(decToNumber(prod, 2)).toBe(1.05);

      const quot = divDec(toDec("10"), toDec("3"));
      expect(decToNumber(roundDec(quot, 2), 2)).toBe(3.33);
    });

    it("2. enforces missing policy & incomplete M1 guard (never returns 0 equivalent hours or divides year by 2)", () => {
      const baseLecturer: LecturerWorkloadInput = {
        id: "lec-1",
        employeeCode: "GV901",
        fullName: "Nguyễn Test",
        departmentId: "d1",
        departmentName: "CNTT",
        m1Status: "VERIFIED_M1",
        verificationStatus: "VERIFIED",
        roleCodes: [],
        isSynthetic: false,
      };
      const unknownLecturer: LecturerWorkloadInput = {
        ...baseLecturer,
        id: "lec-2",
        m1Status: "UNKNOWN",
        verificationStatus: "UNVERIFIED",
      };

      const res = calculateLecturerWorkloads({
        lecturers: [baseLecturer, unknownLecturer],
        assignments: [],
        sessions: [],
        confirmations: [],
        policies: [],
        semesterId: "sem-1",
        academicYearId: "year-1",
        referenceDate: "2026-12-10",
        allowSyntheticPolicies: false,
      });

      expect(res[0].workload_status).toBe("POLICY_NOT_CONFIGURED");
      expect(res[0].planned_equivalent_hours).toBeNull();
      expect(res[0].adjusted_target).toBeNull();

      expect(res[1].workload_status).toBe("INCOMPLETE_DATA");
      expect(res[1].reason_codes).toContain("M1_UNVERIFIED_D04");
    });

    it("3. blocks synthetic policies from applying to non-synthetic (real) lecturers", () => {
      const realLecturer: LecturerWorkloadInput = {
        id: "lec-real",
        employeeCode: "GV-REAL",
        fullName: "Giảng viên Thật",
        departmentId: "d1",
        departmentName: "CNTT",
        m1Status: "VERIFIED_M1",
        verificationStatus: "VERIFIED",
        roleCodes: [],
        isSynthetic: false,
      };
      const syntheticPolicy: PolicyRecordInput = {
        id: "pol-syn",
        name: "Synthetic Test Only",
        policyType: "WORKLOAD",
        scopeType: "SEMESTER",
        academicYearId: "year-1",
        semesterId: "sem-1",
        employmentCategory: "VERIFIED_M1",
        versionNo: 1,
        status: "APPROVED",
        configJson: {
          base_target_hours: 150,
          theory_factor: 1.0,
          practice_factor: 0.7,
          class_size_tiers: [],
          reduction_rules: [],
          rounding_scale: 2,
        },
        sourceDocument: "SYNTHETIC",
        effectiveFrom: "2026-09-01",
        effectiveTo: "2027-06-30",
        isSynthetic: true,
      };

      const res = calculateLecturerWorkloads({
        lecturers: [realLecturer],
        assignments: [],
        sessions: [],
        confirmations: [],
        policies: [syntheticPolicy],
        semesterId: "sem-1",
        academicYearId: "year-1",
        referenceDate: "2026-12-10",
        allowSyntheticPolicies: true,
      });

      expect(res[0].workload_status).toBe("POLICY_NOT_CONFIGURED");
      expect(res[0].policy_version_id).toBeNull();
    });

    it("4. applies LT/TH factors, class-size tiers, dual-role reductions, academic year explicit ratio, and cancel/makeup anti-double-count", () => {
      const dualRoleLecturer: LecturerWorkloadInput = {
        id: "lec-dual",
        employeeCode: "GV-DUAL",
        fullName: "Trưởng Bộ Môn",
        departmentId: "d1",
        departmentName: "CNTT",
        m1Status: "VERIFIED_M1",
        verificationStatus: "VERIFIED",
        roleCodes: ["DEPT_HEAD"],
        isSynthetic: true,
      };
      const policy: PolicyRecordInput = {
        id: "pol-1",
        name: "Year Policy With Explicit Ratio",
        policyType: "WORKLOAD",
        scopeType: "ACADEMIC_YEAR",
        academicYearId: "year-1",
        semesterId: null,
        employmentCategory: "VERIFIED_M1",
        versionNo: 1,
        status: "APPROVED",
        configJson: {
          year_target_hours: 200,
          semester_share_ratio: 0.6, // 200 * 0.6 = 120 base semester target
          max_permitted_hours: 160,
          theory_factor: 1.0,
          practice_factor: 0.7,
          class_size_tiers: [{ min_students: 60, max_students: 200, factor: 1.2 }],
          reduction_rules: [{ code: "HEAD_REDUCE", label: "Giảm trừ TBM", role_code: "DEPT_HEAD", reduction_hours: 20 }],
          rounding_scale: 2,
        },
        sourceDocument: "QĐ-TEST",
        effectiveFrom: "2026-09-01",
        effectiveTo: "2027-06-30",
        isSynthetic: true,
      };

      const assignments = [
        {
          id: "a-lt",
          semesterId: "sem-1",
          businessKey: "BK-LT",
          courseSectionId: "cs-1",
          courseCode: "IT101",
          courseName: "Tin học",
          sectionCode: "L1",
          classCode: "L1",
          lecturerId: "lec-dual",
          lecturerCodeRaw: "GV-DUAL",
          lecturerNameRaw: "Trưởng Bộ Môn",
          departmentId: "d1",
          departmentCodeRaw: "CNTT",
          roomId: "r1",
          roomCode: "P101",
          buildingRaw: null,
          dayOfWeek: 2,
          sessionOfDay: "Sáng",
          startPeriod: 1,
          periodCount: 5,
          plannedPeriods: 10,
          phaseType: "THEORY",
          startDate: "2026-12-07",
          endDate: "2026-12-14",
          studentCount: 75, // matches 1.2 tier
          exceptionNotes: null,
          sourceSheet: "TKB",
          sourceRow: 1,
          status: "ACTIVE",
        },
        {
          id: "a-th",
          semesterId: "sem-1",
          businessKey: "BK-TH",
          courseSectionId: "cs-2",
          courseCode: "IT102",
          courseName: "Thực hành",
          sectionCode: "L2",
          classCode: "L2",
          lecturerId: "lec-dual",
          lecturerCodeRaw: "GV-DUAL",
          lecturerNameRaw: "Trưởng Bộ Môn",
          departmentId: "d1",
          departmentCodeRaw: "CNTT",
          roomId: "r2",
          roomCode: "LAB1",
          buildingRaw: null,
          dayOfWeek: 3,
          sessionOfDay: "Chiều",
          startPeriod: 6,
          periodCount: 5,
          plannedPeriods: 5,
          phaseType: "PRACTICE",
          startDate: "2026-12-08",
          endDate: "2026-12-08",
          studentCount: 30, // default tier 1.0
          exceptionNotes: null,
          sourceSheet: "TKB",
          sourceRow: 2,
          status: "ACTIVE",
        },
      ];

      const sessions = [
        // Original session cancelled
        {
          sessionId: "s1",
          assignmentId: "a-lt",
          semesterId: "sem-1",
          date: "2026-12-07",
          dayOfWeek: 2,
          weekNo: 19,
          weekLabel: "Tuần 19",
          sessionOfDay: "Sáng",
          startPeriod: 1,
          periodCount: 5,
          courseCode: "IT101",
          courseName: "Tin học",
          sectionCode: "L1",
          classCode: "L1",
          lecturerId: "lec-dual",
          lecturerCodeRaw: "GV-DUAL",
          lecturerNameRaw: "Trưởng Bộ Môn",
          departmentId: "d1",
          departmentCodeRaw: "CNTT",
          roomId: "r1",
          roomCode: "P101",
          buildingRaw: null,
          phaseType: "THEORY",
          sourceSheet: "TKB",
          sourceRow: 1,
          status: "PLANNED" as const,
          exceptionReason: null,
        },
        // Makeup replacement for s1 (counts once)
        {
          sessionId: "s1-makeup",
          assignmentId: "a-lt",
          semesterId: "sem-1",
          date: "2026-12-09",
          dayOfWeek: 4,
          weekNo: 19,
          weekLabel: "Tuần 19",
          sessionOfDay: "Tối",
          startPeriod: 11,
          periodCount: 5,
          courseCode: "IT101",
          courseName: "Tin học",
          sectionCode: "L1",
          classCode: "L1",
          lecturerId: "lec-dual",
          lecturerCodeRaw: "GV-DUAL",
          lecturerNameRaw: "Trưởng Bộ Môn",
          departmentId: "d1",
          departmentCodeRaw: "CNTT",
          roomId: "r1",
          roomCode: "P101",
          buildingRaw: null,
          phaseType: "THEORY",
          sourceSheet: "TKB",
          sourceRow: 1,
          status: "MAKEUP" as const,
          exceptionReason: "Bù buổi nghỉ",
        },
        // TH session
        {
          sessionId: "s2",
          assignmentId: "a-th",
          semesterId: "sem-1",
          date: "2026-12-08",
          dayOfWeek: 3,
          weekNo: 19,
          weekLabel: "Tuần 19",
          sessionOfDay: "Chiều",
          startPeriod: 6,
          periodCount: 5,
          courseCode: "IT102",
          courseName: "Thực hành",
          sectionCode: "L2",
          classCode: "L2",
          lecturerId: "lec-dual",
          lecturerCodeRaw: "GV-DUAL",
          lecturerNameRaw: "Trưởng Bộ Môn",
          departmentId: "d1",
          departmentCodeRaw: "CNTT",
          roomId: "r2",
          roomCode: "LAB1",
          buildingRaw: null,
          phaseType: "PRACTICE",
          sourceSheet: "TKB",
          sourceRow: 2,
          status: "PLANNED" as const,
          exceptionReason: null,
        },
      ];

      const origKey = buildScheduleEventKey("BK-LT", "2026-12-07", false);
      const makeupKey = buildScheduleEventKey("BK-LT", "2026-12-09", true);
      const thKey = buildScheduleEventKey("BK-TH", "2026-12-08", false);

      const res = calculateLecturerWorkloads({
        lecturers: [dualRoleLecturer],
        assignments,
        sessions,
        confirmations: [
          {
            id: "c-orig",
            eventKey: origKey,
            assignmentId: "a-lt",
            sessionDate: "2026-12-07",
            sessionOfDay: "Sáng",
            lecturerId: "lec-dual",
            plannedPeriods: 5,
            actualPeriods: 0,
            status: "CANCELLED",
            linkedOriginalEventKey: null,
          },
          {
            id: "c-makeup",
            eventKey: makeupKey,
            assignmentId: "a-lt",
            sessionDate: "2026-12-09",
            sessionOfDay: "Tối",
            lecturerId: "lec-dual",
            plannedPeriods: 5,
            actualPeriods: 5,
            status: "CONFIRMED",
            linkedOriginalEventKey: origKey,
          },
          {
            id: "c-th",
            eventKey: thKey,
            assignmentId: "a-th",
            sessionDate: "2026-12-08",
            sessionOfDay: "Chiều",
            lecturerId: "lec-dual",
            plannedPeriods: 5,
            actualPeriods: 5,
            status: "CONFIRMED",
            linkedOriginalEventKey: null,
          },
        ],
        policies: [policy],
        semesterId: "sem-1",
        academicYearId: "year-1",
        referenceDate: "2026-12-10",
        allowSyntheticPolicies: true,
      });

      const r = res[0];
      expect(r.scheduled_periods).toBe(10); // 5 makeup + 5 TH (cancelled original excluded)
      expect(r.confirmed_periods).toBe(10);
      // 5 * 1.0 * 1.2 (LT large) + 5 * 0.7 * 1.0 (TH) = 6 + 3.5 = 9.5
      expect(r.planned_equivalent_hours).toBe(9.5);
      expect(r.confirmed_equivalent_hours).toBe(9.5);
      // 200 * 0.6 - 20 = 100 adjusted target
      expect(r.adjusted_target).toBe(100);
      expect(r.reduction_hours).toBe(20);
      expect(r.remaining_workload).toBe(90.5);
      expect(r.workload_status).toBe("UNDER_TARGET");
    });
  });

  describe("Stage 4 Full-Stack PostgreSQL API Integration", () => {
    let yearId: string;
    let semId: string;
    let lockedSemId: string;
    let emptySemId: string;
    let adminToken: string;
    let deanCnttToken: string;
    let ktHeadToken: string;
    let lecturerToken: string;
    let syntheticLecId: string;
    let syntheticLecCode: string;

    beforeAll(async () => {
      await seedSyntheticData(prisma);
      const year = await prisma.academicYear.findFirstOrThrow();
      yearId = year.id;

      const s4Sem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK2_STAGE4_TEST" } },
        update: { status: "PROVISIONAL" },
        create: {
          academicYearId: year.id,
          code: "HK2_STAGE4_TEST",
          name: "Stage 4 Test Semester",
          startDate: new Date("2026-11-30T00:00:00Z"),
          endDate: new Date("2027-02-28T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });
      semId = s4Sem.id;

      await prisma.academicWeek.upsert({
        where: { semesterId_weekNo: { semesterId: semId, weekNo: 19 } },
        update: {},
        create: {
          semesterId: semId,
          weekNo: 19,
          startDate: new Date("2026-12-07T00:00:00Z"),
          endDate: new Date("2026-12-13T00:00:00Z"),
          label: "Tuần 19",
        },
      });

      const lockedSem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK_LOCKED_STAGE4" } },
        update: { status: "APPROVED" },
        create: {
          academicYearId: year.id,
          code: "HK_LOCKED_STAGE4",
          name: "Locked Semester",
          startDate: new Date("2025-09-01T00:00:00Z"),
          endDate: new Date("2026-01-15T00:00:00Z"),
          status: "APPROVED",
          isActive: false,
        },
      });
      lockedSemId = lockedSem.id;

      const emptySem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK3_EMPTY_TEST" } },
        update: {},
        create: {
          academicYearId: year.id,
          code: "HK3_EMPTY_TEST",
          name: "Empty Semester Isolation",
          startDate: new Date("2027-04-01T00:00:00Z"),
          endDate: new Date("2027-06-30T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });
      emptySemId = emptySem.id;

      // Clean prior Stage 4 test artifacts in HK2_STAGE4_TEST
      await prisma.teachingConfirmation.deleteMany({ where: { semesterId: semId } });
      await prisma.policyVersion.deleteMany({ where: { OR: [{ semesterId: semId }, { sourceDocument: { startsWith: "S4-TEST-" } }] } });
      await prisma.lecturerSemesterProfile.deleteMany({ where: { semesterId: semId } });
      await prisma.teachingAssignment.deleteMany({ where: { semesterId: semId } });
      await prisma.importBatch.deleteMany({ where: { semesterId: semId } });
      await prisma.courseSection.deleteMany({ where: { semesterId: semId } });

      adminToken = await loginAs("admin.demo");
      const buf = await createSyntheticGoldenWorkbook();
      const up = await uploadImportPost(
        makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, semId, "stage4-golden.xlsx", buf)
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

      const assign = await prisma.teachingAssignment.findFirstOrThrow({
        where: { semesterId: semId, lecturerId: { not: null } },
        include: { lecturer: true },
      });
      syntheticLecId = assign.lecturerId!;
      syntheticLecCode = assign.lecturer!.employeeCode!;

      // Ensure KT dept head exists independently of test order
      const ktDept = await prisma.department.findUniqueOrThrow({ where: { code: "KT" } });
      const deptHeadRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.DEPT_HEAD } });
      const ktUser = await prisma.user.upsert({
        where: { username: "head.kt.test" },
        update: { isActive: true },
        create: {
          username: "head.kt.test",
          email: "head.kt.test@dnu-fic.synthetic.local",
          fullName: "Trưởng bộ môn KT (Synthetic)",
          passwordHash: hashPassword(DEMO_PASSWORD),
          isActive: true,
          isSynthetic: true,
        },
      });
      const existingKtScope = await prisma.userScope.findFirst({
        where: { userId: ktUser.id, roleId: deptHeadRole.id, departmentId: ktDept.id },
      });
      if (!existingKtScope) {
        await prisma.userScope.create({
          data: {
            userId: ktUser.id,
            roleId: deptHeadRole.id,
            scopeType: ScopeType.DEPARTMENT,
            departmentId: ktDept.id,
          },
        });
      }
    });

    beforeEach(async () => {
      resetAllLoginRateLimits();
      adminToken = await loginAs("admin.demo");
      deanCnttToken = await loginAs("dean.cntt");
      ktHeadToken = await loginAs("head.kt.test");
      lecturerToken = await loginAs("lecturer.demo");
    });

    afterAll(async () => {
      await prisma.teachingConfirmation.deleteMany({ where: { semesterId: semId } });
      await prisma.policyVersion.deleteMany({ where: { OR: [{ semesterId: semId }, { sourceDocument: { startsWith: "S4-TEST-" } }] } });
      await prisma.lecturerSemesterProfile.deleteMany({ where: { semesterId: semId } });
      await prisma.teachingAssignment.deleteMany({ where: { semesterId: semId } });
      await prisma.importBatch.deleteMany({ where: { semesterId: semId } });
      await prisma.courseSection.deleteMany({ where: { semesterId: semId } });
    });

    it("5. D04 classification: updates versioned M1 per-semester, rejects locked semester & invalid tokens, supports bulk + Excel import + dept scope 403", async () => {
      // Cross-department 403 check for KT head trying to classify CNTT lecturer
      const crossDept = await classifyPost(
        makeJsonReq("http://localhost:3001/api/v1/faculty/classifications", {
          method: "POST",
          token: ktHeadToken,
          body: {
            semester_id: semId,
            items: [{ lecturer_id: syntheticLecId, m1_status: "VERIFIED_M1", verification_status: "VERIFIED" }],
          },
        })
      );
      expect(crossDept.status).toBe(403);

      // Locked semester 409 check
      const lockedRes = await classifyPost(
        makeJsonReq("http://localhost:3001/api/v1/faculty/classifications", {
          method: "POST",
          token: deanCnttToken,
          body: {
            semester_id: lockedSemId,
            items: [{ lecturer_id: syntheticLecId, m1_status: "VERIFIED_M1", verification_status: "VERIFIED" }],
          },
        })
      );
      expect(lockedRes.status).toBe(409);

      // Single classification version 1 -> version 2
      const cls1 = await classifyPost(
        makeJsonReq("http://localhost:3001/api/v1/faculty/classifications", {
          method: "POST",
          token: deanCnttToken,
          body: {
            semester_id: semId,
            items: [
              {
                lecturer_id: syntheticLecId,
                m1_status: "OTHER_CORE",
                verification_status: "VERIFIED",
                evidence_ref: "S4-QD-01",
                notes: "Initial test",
              },
            ],
          },
        })
      );
      expect(cls1.status).toBe(200);
      const classificationAudit = await prisma.auditLog.findFirst({
        where: {
          action: "FACULTY_CLASSIFICATION_UPDATED",
          entityType: "lecturer_semester_profile",
          entityId: semId,
        },
        select: { action: true },
      });
      expect(classificationAudit?.action).toBe("FACULTY_CLASSIFICATION_UPDATED");

      // Import M1 Excel roster: explicit VERIFIED_M1 matches, "Cơ hữu" MUST BE REJECTED
      const m1Buf = await createM1RosterWorkbook([
        { code: syntheticLecCode, name: "Synthetic Lec", category: "VERIFIED_M1" },
        { code: "UNMATCHED-999", name: "Ghost", category: "VISITING" },
        { code: syntheticLecCode, name: "Invalid Co Huu", category: "Cơ hữu" },
      ]);
      const impRes = await classifyImportPost(
        makeUploadReq("http://localhost:3001/api/v1/faculty/classifications/import", adminToken, semId, "m1.xlsx", m1Buf, {
          evidence_ref: "M1-EXCEL-TEST",
        })
      );
      expect(impRes.status).toBe(200);
      const impBody = await impRes.json();
      expect(impBody.updated_count).toBe(1);
      expect(impBody.unmatched_codes).toContain("UNMATCHED-999");
      expect(impBody.rejected_tokens.length).toBeGreaterThanOrEqual(1);

      // Classification history contains both versions
      const histRes = await classifyHistoryGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/classifications/history?lecturer_id=${syntheticLecId}&semester_id=${semId}`, {
          token: deanCnttToken,
        })
      );
      expect(histRes.status).toBe(200);
      const hist = await histRes.json();
      expect(hist.length).toBeGreaterThanOrEqual(2);
      expect(hist[0].m1_status).toBe("VERIFIED_M1");
    });

    it("6. D05 policy workflow: validates schema, runs dry-run preview without DB write, approves atomically superseding overlap, and archives", async () => {
      // LECTURER cannot create policy -> 403
      const forbiddenCreate = await policiesPost(
        makeJsonReq("http://localhost:3001/api/v1/policies", {
          method: "POST",
          token: lecturerToken,
          body: {},
        })
      );
      expect(forbiddenCreate.status).toBe(403);

      // ACADEMIC_YEAR policy missing semester_share_ratio -> 422 (no implicit / 2)
      const missingRatio = await policiesPost(
        makeJsonReq("http://localhost:3001/api/v1/policies", {
          method: "POST",
          token: adminToken,
          body: {
            name: "Bad Year Policy",
            scope_type: "ACADEMIC_YEAR",
            academic_year_id: yearId,
            employment_category: "VERIFIED_M1",
            source_document: "S4-TEST-BAD",
            effective_from: "2026-09-01",
            is_synthetic: true,
            config: {
              year_target_hours: 270,
              theory_factor: 1.0,
              practice_factor: 0.7,
            },
          },
        })
      );
      expect(missingRatio.status).toBe(422);

      // Create DRAFT Policy v1
      const p1Res = await policiesPost(
        makeJsonReq("http://localhost:3001/api/v1/policies", {
          method: "POST",
          token: adminToken,
          body: {
            name: "Chính sách M1 Test v1",
            scope_type: "SEMESTER",
            semester_id: semId,
            employment_category: "VERIFIED_M1",
            source_document: "S4-TEST-V1",
            effective_from: "2026-09-01",
            effective_to: "2027-06-30",
            is_synthetic: true,
            config: {
              base_target_hours: 150,
              max_permitted_hours: 250,
              theory_factor: 1.0,
              practice_factor: 0.7,
              class_size_tiers: [],
              reduction_rules: [],
              rounding_scale: 2,
            },
          },
        })
      );
      expect(p1Res.status).toBe(201);
      const p1 = await p1Res.json();

      // Preview DRAFT impact (workload_summary still sees POLICY_NOT_CONFIGURED before approval)
      const prevRes = await policyPreviewPost(
        makeJsonReq(`http://localhost:3001/api/v1/policies/${p1.id}/preview`, {
          method: "POST",
          token: deanCnttToken,
          body: { semester_id: semId },
        }),
        { params: Promise.resolve({ id: p1.id }) }
      );
      expect(prevRes.status).toBe(200);
      const prevBody = await prevRes.json();
      expect(prevBody.kpis.total_planned_equivalent_hours).toBeGreaterThan(0);

      const beforeApproveSummary = await workloadSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/workload/summary?semester_id=${semId}`, {
          token: deanCnttToken,
        })
      );
      const beforeApproveJson = await beforeApproveSummary.json();
      const beforeRow = beforeApproveJson.items.find((x: { lecturer_id: string }) => x.lecturer_id === syntheticLecId);
      expect(beforeRow.workload_status).toBe("POLICY_NOT_CONFIGURED");
      expect(beforeRow.planned_equivalent_hours).toBeNull();

      // Approve Policy v1
      const ap1 = await policyApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/policies/${p1.id}/approve`, {
          method: "POST",
          token: deanCnttToken,
          body: {},
        }),
        { params: Promise.resolve({ id: p1.id }) }
      );
      expect(ap1.status).toBe(200);

      // Now Workload Summary computes real metrics using Policy v1!
      const afterApproveSummary = await workloadSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/workload/summary?semester_id=${semId}`, {
          token: deanCnttToken,
        })
      );
      const afterApproveJson = await afterApproveSummary.json();
      const afterRow = afterApproveJson.items.find((x: { lecturer_id: string }) => x.lecturer_id === syntheticLecId);
      expect(afterRow.policy_version_id).toBe(p1.id);
      expect(afterRow.planned_equivalent_hours).toBeGreaterThan(0);
      expect(afterRow.confirmed_periods).toBe(0); // NEVER auto-confirmed!

      // Create Policy v2 overlapping & approve concurrently with another check -> p1 becomes SUPERSEDED
      const p2Res = await policiesPost(
        makeJsonReq("http://localhost:3001/api/v1/policies", {
          method: "POST",
          token: adminToken,
          body: {
            name: "Chính sách M1 Test v2",
            scope_type: "SEMESTER",
            semester_id: semId,
            employment_category: "VERIFIED_M1",
            source_document: "S4-TEST-V2",
            effective_from: "2026-09-01",
            effective_to: "2027-06-30",
            is_synthetic: true,
            config: {
              base_target_hours: 120,
              max_permitted_hours: 220,
              theory_factor: 1.0,
              practice_factor: 0.7,
              class_size_tiers: [],
              reduction_rules: [],
              rounding_scale: 2,
            },
          },
        })
      );
      const p2 = await p2Res.json();

      const [ap2a, ap2b] = await Promise.all([
        policyApprovePost(
          makeJsonReq(`http://localhost:3001/api/v1/policies/${p2.id}/approve`, {
            method: "POST",
            token: deanCnttToken,
            body: {},
          }),
          { params: Promise.resolve({ id: p2.id }) }
        ),
        policyApprovePost(
          makeJsonReq(`http://localhost:3001/api/v1/policies/${p2.id}/approve`, {
            method: "POST",
            token: adminToken,
            body: {},
          }),
          { params: Promise.resolve({ id: p2.id }) }
        ),
      ]);
      // Exactly one succeeds cleanly or conflict is non-500 (atomic state guard)
      expect([ap2a.status, ap2b.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
      expect(ap2a.status).toBeLessThan(500);
      expect(ap2b.status).toBeLessThan(500);

      const listRes = await policiesGet(
        makeJsonReq(`http://localhost:3001/api/v1/policies?semester_id=${semId}`, { token: adminToken })
      );
      const policiesList = await listRes.json();
      const oldP1 = policiesList.find((x: { id: string }) => x.id === p1.id);
      expect(oldP1.status).toBe("SUPERSEDED");

      // Archive test
      const archRes = await policyArchivePost(
        makeJsonReq(`http://localhost:3001/api/v1/policies/${p2.id}/archive`, {
          method: "POST",
          token: deanCnttToken,
          body: {},
        }),
        { params: Promise.resolve({ id: p2.id }) }
      );
      expect(archRes.status).toBe(200);
    });

    it("7. D06 confirmation engine: enforces over-planned guard, weekly bulk confirm, stable eventKey on re-import, Faculty 360 & Dashboard aggregation, and empty semester isolation", async () => {
      // Re-create & approve clean policy for D06 checks
      const polRes = await policiesPost(
        makeJsonReq("http://localhost:3001/api/v1/policies", {
          method: "POST",
          token: adminToken,
          body: {
            name: "Chính sách D06 Confirm Test",
            scope_type: "SEMESTER",
            semester_id: semId,
            employment_category: "VERIFIED_M1",
            source_document: "S4-TEST-D06",
            effective_from: "2026-09-01",
            is_synthetic: true,
            config: {
              base_target_hours: 100,
              max_permitted_hours: 200,
              theory_factor: 1.0,
              practice_factor: 0.7,
              class_size_tiers: [],
              reduction_rules: [],
              rounding_scale: 2,
            },
          },
        })
      );
      const pol = await polRes.json();
      await policyApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/policies/${pol.id}/approve`, {
          method: "POST",
          token: deanCnttToken,
          body: {},
        }),
        { params: Promise.resolve({ id: pol.id }) }
      );

      // Load sessions in week 19
      const sessListRes = await confirmationsGet(
        makeJsonReq(`http://localhost:3001/api/v1/confirmations?semester_id=${semId}&week_no=19&lecturer_id=${syntheticLecId}`, {
          token: deanCnttToken,
        })
      );
      expect(sessListRes.status).toBe(200);
      const sessList = await sessListRes.json();
      expect(sessList.items.length).toBeGreaterThan(0);
      const firstSess = sessList.items[0];

      // Over-planned without reason -> 422
      const badOver = await confirmationsPost(
        makeJsonReq("http://localhost:3001/api/v1/confirmations", {
          method: "POST",
          token: deanCnttToken,
          body: {
            semester_id: semId,
            assignment_id: firstSess.assignment_id,
            session_date: firstSess.session_date,
            session_of_day: firstSess.session_of_day,
            is_makeup: false,
            planned_periods: firstSess.planned_periods,
            actual_periods: firstSess.planned_periods + 2,
            status: "CONFIRMED",
            notes: "ok",
          },
        })
      );
      expect(badOver.status).toBe(422);

      // Over-planned by LECTURER role -> 403
      const lecOver = await confirmationsPost(
        makeJsonReq("http://localhost:3001/api/v1/confirmations", {
          method: "POST",
          token: lecturerToken,
          body: {
            semester_id: semId,
            assignment_id: firstSess.assignment_id,
            session_date: firstSess.session_date,
            session_of_day: firstSess.session_of_day,
            is_makeup: false,
            planned_periods: firstSess.planned_periods,
            actual_periods: firstSess.planned_periods + 1,
            status: "CONFIRMED",
            notes: "Dạy thêm 1 tiết thực hành",
          },
        })
      );
      expect(lecOver.status).toBe(403);

      // Concurrent confirmation upserts on same slot
      const [c1, c2] = await Promise.all([
        confirmationsPost(
          makeJsonReq("http://localhost:3001/api/v1/confirmations", {
            method: "POST",
            token: deanCnttToken,
            body: {
              semester_id: semId,
              assignment_id: firstSess.assignment_id,
              session_date: firstSess.session_date,
              session_of_day: firstSess.session_of_day,
              is_makeup: false,
              planned_periods: firstSess.planned_periods,
              actual_periods: firstSess.planned_periods,
              status: "CONFIRMED",
              notes: "Xác nhận dạy đủ tiết",
            },
          })
        ),
        confirmationsPost(
          makeJsonReq("http://localhost:3001/api/v1/confirmations", {
            method: "POST",
            token: adminToken,
            body: {
              semester_id: semId,
              assignment_id: firstSess.assignment_id,
              session_date: firstSess.session_date,
              session_of_day: firstSess.session_of_day,
              is_makeup: false,
              planned_periods: firstSess.planned_periods,
              actual_periods: firstSess.planned_periods,
              status: "CONFIRMED",
              notes: "Xác nhận dạy đủ tiết đồng thời",
            },
          })
        ),
      ]);
      expect(c1.status).toBe(200);
      expect(c2.status).toBe(200);
      const confirmationIds = [...new Set((await Promise.all([c1.json(), c2.json()])).map((result) => result.id))];
      expect(confirmationIds.length).toBeGreaterThan(0);

      // Weekly bulk confirm on Week 19
      const bulkRes = await confirmationsBulkPost(
        makeJsonReq("http://localhost:3001/api/v1/confirmations/bulk", {
          method: "POST",
          token: deanCnttToken,
          body: {
            semester_id: semId,
            week_no: 19,
            lecturer_id: syntheticLecId,
          },
        })
      );
      expect(bulkRes.status).toBe(200);
      const bulkJson = await bulkRes.json();
      expect(bulkJson.confirmed_count).toBeGreaterThanOrEqual(1);

      // Faculty 360 & Dashboard summary reflect confirmed_periods > 0
      const f360Res = await facultyDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/${syntheticLecId}?semester_id=${semId}&week_no=19`, {
          token: deanCnttToken,
        }),
        { params: Promise.resolve({ id: syntheticLecId }) }
      );
      expect(f360Res.status).toBe(200);
      const f360 = await f360Res.json();
      expect(f360.confirmed_periods).toBeGreaterThan(0);
      expect(f360.policy_name).toBe("Chính sách D06 Confirm Test");

      const dashRes = await dashboardSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/dashboard/summary?semester_id=${semId}&week_no=19`, {
          token: deanCnttToken,
        })
      );
      expect(dashRes.status).toBe(200);
      const dash = await dashRes.json();
      expect(dash.workload_kpis.total_confirmed_periods).toBeGreaterThan(0);

      // Empty semester isolation
      const emptyWorkRes = await workloadSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/workload/summary?semester_id=${emptySemId}`, {
          token: deanCnttToken,
        })
      );
      const emptyWork = await emptyWorkRes.json();
      expect(emptyWork.kpis.total_scheduled_periods).toBe(0);
      expect(emptyWork.kpis.total_confirmed_periods).toBe(0);

      // Rollback last applied import removes imported assignments (and check eventKey stability across re-import)
      const latestBatch = await prisma.importBatch.findFirstOrThrow({
        where: { semesterId: semId, status: "APPLIED" },
        orderBy: { createdAt: "desc" },
      });
      const rbRes = await rollbackImportPost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${latestBatch.id}/rollback`, {
          method: "POST",
          token: adminToken,
          body: { reason: "Kiểm thử rollback Stage 4" },
        }),
        { params: Promise.resolve({ id: latestBatch.id }) }
      );
      expect(rbRes.status).toBe(200);

      // Re-import & approve same synthetic workbook -> TeachingConfirmation remains linked via businessKey eventKey!
      const buf = await createSyntheticGoldenWorkbook();
      const up2 = await uploadImportPost(
        makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, semId, "stage4-reimport.xlsx", buf)
      );
      const batch2 = await up2.json();
      await approveImportPost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${batch2.id}/approve`, {
          method: "POST",
          token: adminToken,
          body: { preview_version: 1 },
        }),
        { params: Promise.resolve({ id: batch2.id }) }
      );
      const afterReimportWork = await workloadSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/workload/summary?semester_id=${semId}&week_no=19`, {
          token: deanCnttToken,
        })
      );
      const afterReimportJson = await afterReimportWork.json();
      const reimportRow = afterReimportJson.items.find((x: { lecturer_id: string }) => x.lecturer_id === syntheticLecId);
      expect(reimportRow.confirmed_periods).toBeGreaterThan(0);

      // Audit logs recorded for Stage 4 operations
      const semester = await prisma.semester.findUniqueOrThrow({ where: { id: semId }, select: { code: true } });
      const expectedAuditActions = [
        "POLICY_DRAFT_CREATED",
        "POLICY_APPROVED",
        "TEACHING_CONFIRMATION_UPDATED",
        "TEACHING_CONFIRMATION_BULK",
      ];
      const auditActions = await prisma.auditLog.findMany({
        where: { OR: [
          { action: "POLICY_DRAFT_CREATED", entityType: "policy_version", entityId: pol.id },
          { action: "POLICY_APPROVED", entityType: "policy_version", entityId: pol.id },
          {
            action: "TEACHING_CONFIRMATION_UPDATED",
            entityType: "teaching_confirmation",
            entityId: { in: confirmationIds },
          },
          {
            action: "TEACHING_CONFIRMATION_BULK",
            entityType: "teaching_confirmation",
            entityId: semId,
            scope: `SEMESTER:${semester.code}:WEEK:19`,
          },
        ] },
        select: { action: true },
      });
      const observedAuditActions = [...new Set(auditActions.map(({ action }) => action))].sort();
      expect(observedAuditActions).toEqual([...expectedAuditActions].sort());
    });

    it("8. Golden Case Lê Công Hiếu against real TKB workbook (14 rows, 135 planned periods, 27 sessions, 3 courses, 6 sections, Week 19 = 20 periods / 4 sessions, 0 confirmed, UNKNOWN M1, POLICY_NOT_CONFIGURED)", async () => {
      expect(fs.existsSync(REAL_WORKBOOK_PATH)).toBe(true);
      const year = await prisma.academicYear.findFirstOrThrow();
      const goldenSem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK2_GOLDEN_LCH_S4" } },
        update: {},
        create: {
          academicYearId: year.id,
          code: "HK2_GOLDEN_LCH_S4",
          name: "Stage 4 Golden Lê Công Hiếu",
          startDate: new Date("2026-11-30T00:00:00Z"),
          endDate: new Date("2027-03-07T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });

      // Ensure weeks 18..29 exist on goldenSem (mirroring HK2)
      const baseMonday = new Date("2026-11-30T00:00:00Z");
      for (let idx = 0; idx < 12; idx++) {
        const weekNo = 18 + idx;
        const start = new Date(baseMonday.getTime() + idx * 7 * 86400 * 1000);
        const end = new Date(start.getTime() + 6 * 86400 * 1000);
        await prisma.academicWeek.upsert({
          where: { semesterId_weekNo: { semesterId: goldenSem.id, weekNo } },
          update: {},
          create: {
            semesterId: goldenSem.id,
            weekNo,
            startDate: start,
            endDate: end,
            label: `Tuần ${weekNo}`,
          },
        });
      }

      let tempCreatedLecId: string | null = null;
      try {
        await prisma.teachingConfirmation.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.lecturerSemesterProfile.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.teachingAssignment.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.importBatch.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.courseSection.deleteMany({ where: { semesterId: goldenSem.id } });

        const workbookBuf = fs.readFileSync(REAL_WORKBOOK_PATH);
        const up = await uploadImportPost(
          makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, goldenSem.id, "real-tkb.xlsx", workbookBuf)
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

        const rawLchAssignments = await prisma.teachingAssignment.findMany({
          where: {
            semesterId: goldenSem.id,
            lecturerNameRaw: { contains: "Lê Công Hiếu" },
          },
          include: { courseSection: { include: { course: true } } },
        });
        expect(rawLchAssignments.length).toBe(14);
        expect(rawLchAssignments.reduce((s, a) => s + Number(a.plannedPeriods ?? 0), 0)).toBe(135);
        expect(new Set(rawLchAssignments.map((a) => a.courseSection.course.code)).size).toBe(3);
        expect(new Set(rawLchAssignments.map((a) => a.courseSection.code)).size).toBe(6);

        let lch = await prisma.lecturer.findFirst({
          where: { fullName: { contains: "Lê Công Hiếu" } },
        });
        if (!lch) {
          const cnttDept = await prisma.department.findUniqueOrThrow({ where: { code: "CNTT" } });
          const rawCode = rawLchAssignments.find((a) => a.lecturerCodeRaw)?.lecturerCodeRaw ?? null;
          lch = await prisma.lecturer.create({
            data: {
              employeeCode: rawCode,
              fullName: "Lê Công Hiếu",
              searchName: "le cong hieu",
              departmentId: cnttDept.id,
              verifiedStatus: "VERIFIED",
              isSynthetic: false,
            },
          });
          tempCreatedLecId = lch.id;
        }
        await prisma.teachingAssignment.updateMany({
          where: { id: { in: rawLchAssignments.map((a) => a.id) } },
          data: { lecturerId: lch.id },
        });

        // Verify raw assignment metrics & Faculty 360 response
        const f360Res = await facultyDetailGet(
          makeJsonReq(`http://localhost:3001/api/v1/faculty/${lch.id}?semester_id=${goldenSem.id}&week_no=19`, {
            token: adminToken,
          }),
          { params: Promise.resolve({ id: lch.id }) }
        );
        expect(f360Res.status).toBe(200);
        const f360 = await f360Res.json();

        expect(f360.assignments.length).toBe(14);
        expect(f360.assigned_periods).toBe(135);
        expect(f360.total_sessions_count).toBe(27);
        expect(f360.course_count).toBe(3);
        expect(f360.section_count).toBe(6);
        expect(f360.week_planned_periods).toBe(20);
        expect(f360.week_sessions_count).toBe(4);
        expect(f360.confirmed_periods).toBe(0);
        expect(f360.m1_status).toBe("UNKNOWN");
        expect(["INCOMPLETE_DATA", "POLICY_NOT_CONFIGURED"]).toContain(f360.workload_status);
        expect(f360.planned_equivalent_hours).toBeNull();

        // Also check when verified to VERIFIED_M1 with no approved policy -> POLICY_NOT_CONFIGURED (never synthetic fallback)
        await prisma.lecturerSemesterProfile.create({
          data: {
            lecturerId: lch.id,
            semesterId: goldenSem.id,
            m1Status: "VERIFIED_M1",
            verificationStatus: "VERIFIED",
            effectiveFrom: new Date("2026-11-30T00:00:00Z"),
            version: 1,
          },
        });
        const workRes = await workloadSummaryGet(
          makeJsonReq(`http://localhost:3001/api/v1/workload/summary?semester_id=${goldenSem.id}`, {
            token: adminToken,
          })
        );
        const workJson = await workRes.json();
        const lchWork = workJson.items.find((x: { lecturer_id: string }) => x.lecturer_id === lch.id);
        expect(lchWork.workload_status).toBe("POLICY_NOT_CONFIGURED");
        expect(lchWork.planned_equivalent_hours).toBeNull();
      } finally {
        // Clean up disposable golden test semester completely
        await prisma.teachingConfirmation.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.lecturerSemesterProfile.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.teachingAssignment.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.importBatch.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.courseSection.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.academicWeek.deleteMany({ where: { semesterId: goldenSem.id } });
        await prisma.semester.delete({ where: { id: goldenSem.id } });
        if (tempCreatedLecId) {
          await prisma.lecturer.delete({ where: { id: tempCreatedLecId } });
        }
      }
    }, 60_000);
  });
});
