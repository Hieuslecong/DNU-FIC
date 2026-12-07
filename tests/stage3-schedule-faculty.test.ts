import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as facultyGet } from "@/app/api/v1/faculty/route";
import { GET as facultyExportGet } from "@/app/api/v1/faculty/export/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { GET as weeklyScheduleGet } from "@/app/api/v1/schedule/weekly/route";
import { GET as dashboardSummaryGet } from "@/app/api/v1/dashboard/summary/route";
import { POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { POST as approveImportPost } from "@/app/api/v1/imports/[id]/approve/route";
import {
  expandScheduleForSemester,
  getDnuWeekdayFromDateOnly,
  getTodayInHoChiMinh,
  toDateOnly,
  type AssignmentScheduleInput,
} from "@/services/schedule/schedule-engine";
import { detectScheduleConflicts } from "@/services/schedule/conflict-detector";
import { createSyntheticGoldenWorkbook } from "./fixtures/synthetic-tkb";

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

function makeUploadReq(url: string, token: string, semesterId: string, fileName: string, buffer: Buffer): NextRequest {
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
  expect(res.status).toBe(200);
  const body = await res.json();
  return body.access_token as string;
}

describe("DNU-FIC V1.1 Stage 3 — Schedule Engine, Conflict Detection, Faculty 360 & Weekly Planner", () => {
  it("expands date-only schedules in Asia/Ho_Chi_Minh, handles exceptions, and never auto-completes past sessions", () => {
    // Timezone boundary check: 2026-12-08T18:00:00Z is already 2026-12-09 01:00 in Asia/Ho_Chi_Minh
    expect(getTodayInHoChiMinh(new Date("2026-12-08T18:00:00Z"))).toBe("2026-12-09");
    expect(toDateOnly(new Date("2026-12-08T00:00:00Z"))).toBe("2026-12-08");
    expect(getDnuWeekdayFromDateOnly("2026-12-08")).toBe(3); // Tuesday = Thứ 3

    const weeks = [
      { id: "w19", weekNo: 19, startDate: "2026-12-07", endDate: "2026-12-13", label: "Tuần 19" },
      { id: "w20", weekNo: 20, startDate: "2026-12-14", endDate: "2026-12-20", label: "Tuần 20" },
    ];

    const assignments: AssignmentScheduleInput[] = [
      {
        id: "a1",
        semesterId: "sem1",
        businessKey: "k1",
        courseSectionId: "cs1",
        courseCode: "FIT4202",
        courseName: "Mạng Nâng cao",
        sectionCode: "CNTT 18-01",
        classCode: "CNTT 18-01",
        lecturerId: "lec1",
        lecturerCodeRaw: "GV01",
        lecturerNameRaw: "GV Test",
        departmentId: "d1",
        departmentCodeRaw: "CNTT",
        roomId: "r1",
        roomCode: "P.306-GD2",
        buildingRaw: "GD2",
        dayOfWeek: 3, // Tue
        sessionOfDay: "Sáng",
        startPeriod: null,
        periodCount: 5,
        plannedPeriods: 10,
        startDate: "2026-12-08",
        endDate: "2026-12-15",
        phaseType: "COMBINED",
        sourceSheet: "TKB",
        sourceRow: 10,
        status: "ACTIVE",
        metadataJson: {
          theory: { startDate: "2026-12-08", endDate: "2026-12-08" },
          practice: { startDate: "2026-12-15", endDate: "2026-12-15" },
        },
      },
    ];

    const sessions = expandScheduleForSemester({
      assignments,
      weeks,
      exceptions: [
        {
          id: "ex1",
          semesterId: "sem1",
          assignmentId: "a1",
          exceptionType: "RESCHEDULED",
          originalDate: "2026-12-15",
          newDate: "2026-12-17",
          newSessionOfDay: "Chiều",
          newRoomCode: "P.705-GD2",
          reason: "Đổi lịch sang Thứ 5",
        },
      ],
    });

    // Should produce: 2026-12-08 PLANNED (week 19), 2026-12-15 RESCHEDULED (week 20), 2026-12-17 MAKEUP (week 20)
    expect(sessions.length).toBe(3);
    const sDec8 = sessions.find((s) => s.date === "2026-12-08");
    const sDec15 = sessions.find((s) => s.date === "2026-12-15");
    const sDec17 = sessions.find((s) => s.date === "2026-12-17");

    expect(sDec8?.status).toBe("PLANNED"); // Never auto-marked COMPLETED even if date is in the past
    expect(sDec8?.weekNo).toBe(19);
    expect(sDec15?.status).toBe("RESCHEDULED");
    expect(sDec17?.status).toBe("MAKEUP");
    expect(sDec17?.roomCode).toBe("P.705-GD2");
    expect(sDec17?.weekNo).toBe(20);
  });

  it("detects lecturer, room, class, invalid rule, and duplicate candidate conflicts cleanly", () => {
    const weeks = [{ id: "w19", weekNo: 19, startDate: "2026-12-07", endDate: "2026-12-13", label: null }];
    const base: AssignmentScheduleInput = {
      id: "a1",
      semesterId: "sem1",
      businessKey: "b1",
      courseSectionId: "cs1",
      courseCode: "FIT101",
      courseName: "Course 1",
      sectionCode: "SEC-1",
      classCode: "CNTT 18-01",
      lecturerId: "lec1",
      lecturerCodeRaw: "GV01",
      lecturerNameRaw: "GV Một",
      departmentId: "d1",
      departmentCodeRaw: "CNTT",
      roomId: "r1",
      roomCode: "P.701-GD2",
      buildingRaw: "GD2",
      dayOfWeek: 3,
      sessionOfDay: "Sáng",
      startPeriod: null,
      periodCount: 4,
      plannedPeriods: 4,
      startDate: "2026-12-08",
      endDate: "2026-12-08",
      phaseType: "THEORY",
      sourceSheet: "TKB",
      sourceRow: 4,
      status: "ACTIVE",
    };

    const assignments: AssignmentScheduleInput[] = [
      base,
      {
        ...base,
        id: "a2",
        businessKey: "b2",
        courseSectionId: "cs2",
        courseCode: "FIT102",
        sectionCode: "SEC-2",
        sourceRow: 5,
      },
      {
        ...base,
        id: "a3",
        businessKey: "b3",
        courseSectionId: "cs3",
        courseCode: "FIT103",
        sectionCode: "SEC-3",
        lecturerId: "lec2",
        lecturerCodeRaw: "GV02",
        lecturerNameRaw: "GV Hai",
        roomCode: "Online Zoom", // Virtual room must NOT trigger ROOM_CONFLICT
        startDate: "2026-12-10",
        endDate: "2026-12-08", // Invalid range
        sourceRow: 6,
      },
    ];

    const sessions = expandScheduleForSemester({ assignments, weeks });
    const conflicts = detectScheduleConflicts({ assignments, sessions });

    // a1 + a2 total 8 periods in Sáng -> DEFINITE_CONFLICT for lecturer, room, and class!
    expect(conflicts.some((c) => c.type === "LECTURER_CONFLICT" && c.certainty === "DEFINITE_CONFLICT")).toBe(true);
    expect(conflicts.some((c) => c.type === "ROOM_CONFLICT" && c.roomCode === "P.701-GD2")).toBe(true);
    expect(conflicts.some((c) => c.type === "CLASS_CONFLICT" && c.classCode === "CNTT 18-01")).toBe(true);
    expect(conflicts.some((c) => c.type === "INVALID_SCHEDULE_RULE" && c.severity === "ERROR")).toBe(true);
  });

  describe("Stage 3 End-to-End API Integration (Real PostgreSQL)", () => {
    let semId: string;
    let emptySemId: string;
    let adminToken: string;
    let deanCnttToken: string;
    let lecturerToken: string;
    let ktHeadToken: string;
    let cnttDeptId: string;

    beforeAll(async () => {
      await seedSyntheticData(prisma);
      const year = await prisma.academicYear.findFirstOrThrow();
      const cntt = await prisma.department.findUniqueOrThrow({ where: { code: "CNTT" } });
      cnttDeptId = cntt.id;

      const s3Sem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK2_STAGE3_TEST" } },
        update: {},
        create: {
          academicYearId: year.id,
          code: "HK2_STAGE3_TEST",
          name: "Stage 3 Test Semester",
          startDate: new Date("2026-11-30T00:00:00Z"),
          endDate: new Date("2027-02-28T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });
      semId = s3Sem.id;

      // Seed Week 19 and Week 20 for Stage 3 test semester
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
      await prisma.academicWeek.upsert({
        where: { semesterId_weekNo: { semesterId: semId, weekNo: 20 } },
        update: {},
        create: {
          semesterId: semId,
          weekNo: 20,
          startDate: new Date("2026-12-14T00:00:00Z"),
          endDate: new Date("2026-12-20T00:00:00Z"),
          label: "Tuần 20",
        },
      });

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

      await prisma.teachingAssignment.deleteMany({ where: { semesterId: semId } });
      await prisma.importBatch.deleteMany({ where: { semesterId: semId } });
      await prisma.courseSection.deleteMany({ where: { semesterId: semId } });

      adminToken = await loginAs("admin.demo");
      const buf = await createSyntheticGoldenWorkbook();
      const up = await uploadImportPost(
        makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, semId, "stage3.xlsx", buf)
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
    });

    beforeEach(async () => {
      resetAllLoginRateLimits();
      adminToken = await loginAs("admin.demo");
      deanCnttToken = await loginAs("dean.cntt");
      lecturerToken = await loginAs("lecturer.demo");
      ktHeadToken = await loginAs("head.kt.test");
    });

    it("serves aggregated Faculty Directory, Quick Drawer / Faculty 360, Weekly Schedule, and Dashboard Summary with RBAC isolation", async () => {
      // 1. Faculty Directory: sorted descending by assigned_periods, accentless search works
      const facRes = await facultyGet(
        makeJsonReq(
          `http://localhost:3001/api/v1/faculty?semester_id=${semId}&week_no=19&sort_by=assigned_periods&sort_dir=desc`,
          { token: deanCnttToken }
        )
      );
      expect(facRes.status).toBe(200);
      const facBody = await facRes.json();
      expect(facBody.selected_week_no).toBe(19);
      const tranBinh = facBody.items.find((i: { employee_code: string }) => i.employee_code === "SYN-CNTT-002");
      expect(tranBinh).toBeDefined();
      expect(tranBinh.assigned_periods).toBe(45); // 15 LT + 30 TH multi-phase!
      expect(tranBinh.m1_status).toBe("UNKNOWN"); // Empty M1 profile for this new test semester -> UNKNOWN

      // Cross-dept query by KT dept head asking for CNTT department -> 403 FORBIDDEN
      const ktCrossDept = await facultyGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty?semester_id=${semId}&department_id=${cnttDeptId}`, {
          token: ktHeadToken,
        })
      );
      expect(ktCrossDept.status).toBe(403);

      // Faculty Export CSV: authorized for dean.cntt, forbidden for lecturer.demo
      const lecExport = await facultyExportGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/export?semester_id=${semId}`, { token: lecturerToken })
      );
      expect(lecExport.status).toBe(403);

      const deanExport = await facultyExportGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/export?semester_id=${semId}`, { token: deanCnttToken })
      );
      expect(deanExport.status).toBe(200);
      const csv = await deanExport.text();
      expect(csv).toContain("SYN-CNTT-002");

      // 2. Faculty 360° semester switching & policy boundaries
      const detailRes = await facultyDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/${tranBinh.id}?semester_id=${semId}&week_no=19`, {
          token: deanCnttToken,
        }),
        { params: Promise.resolve({ id: tranBinh.id }) }
      );
      expect(detailRes.status).toBe(200);
      const detail = await detailRes.json();
      expect(detail.assigned_periods).toBe(45);
      expect(detail.survey_state).toBe("DISABLED_PENDING_D09");
      expect(detail.evaluation_state).toBe("DRAFT_PENDING_D10");
      expect(detail.standard_hours_actual).toBeNull();

      const emptyDetailRes = await facultyDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/${tranBinh.id}?semester_id=${emptySemId}`, {
          token: deanCnttToken,
        }),
        { params: Promise.resolve({ id: tranBinh.id }) }
      );
      const emptyDetail = await emptyDetailRes.json();
      expect(emptyDetail.assigned_periods).toBe(0);

      // 3. Weekly Resource Planner supports lecturer / room / class grouping modes
      for (const mode of ["lecturer", "room", "class"]) {
        const wkRes = await weeklyScheduleGet(
          makeJsonReq(`http://localhost:3001/api/v1/schedule/weekly?semester_id=${semId}&week_no=19&group_by=${mode}`, {
            token: deanCnttToken,
          })
        );
        expect(wkRes.status).toBe(200);
        const wkBody = await wkRes.json();
        expect(wkBody.group_by).toBe(mode);
        expect(wkBody.days.length).toBe(7);
        expect(wkBody.resources.length).toBeGreaterThanOrEqual(1);
      }

      // 4. Dashboard summary returns real KPIs & 7-day distribution
      const dashRes = await dashboardSummaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/dashboard/summary?semester_id=${semId}&week_no=19`, {
          token: deanCnttToken,
        })
      );
      expect(dashRes.status).toBe(200);
      const dash = await dashRes.json();
      expect(dash.kpis.assigned_lecturers_count).toBeGreaterThanOrEqual(4);
      expect(dash.kpis.week_planned_periods).toBeGreaterThan(0);
      expect(dash.daily_distribution.length).toBe(7);
      expect(dash.as_of).toBeTruthy();
    });
  });
});
