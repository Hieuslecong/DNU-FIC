import crypto from "crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { hashPassword, RoleCode, ScopeType, SESSION_COOKIE_NAME } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as listImportsGet, POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { GET as importDetailGet } from "@/app/api/v1/imports/[id]/route";
import { POST as importApprovePost } from "@/app/api/v1/imports/[id]/approve/route";
import { POST as importRollbackPost } from "@/app/api/v1/imports/[id]/rollback/route";
import { GET as importReportGet } from "@/app/api/v1/imports/[id]/report/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { approveAndApplyImport } from "@/services/import/import-service";
import {
  createBadSchemaWorkbook,
  createSingleRowCnttWorkbook,
  createSyntheticGoldenWorkbook,
} from "./fixtures/synthetic-tkb";

function makeJsonReq(
  url: string,
  options?: { method?: string; token?: string; body?: unknown }
): NextRequest {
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
  buffer: Buffer
): NextRequest {
  const form = new FormData();
  form.set("semester_id", semesterId);
  const bytes = new Uint8Array(buffer);
  form.set(
    "file",
    new File([bytes], fileName, {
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

describe("DNU-FIC V1.1 Stage 2 — ExcelJS Import Pipeline & Reconciliation (Real PostgreSQL)", () => {
  let cleanSemesterId: string;
  let secondSemesterId: string;
  let adminToken: string;
  let deanCnttToken: string;
  let lecturerToken: string;
  let ktHeadToken: string;

  beforeAll(async () => {
    await seedSyntheticData(prisma);

    const year = await prisma.academicYear.findFirstOrThrow();
    const sem1 = await prisma.semester.upsert({
      where: { academicYearId_code: { academicYearId: year.id, code: "HK2_IMP_TEST_A" } },
      update: {},
      create: {
        academicYearId: year.id,
        code: "HK2_IMP_TEST_A",
        name: "Test Semester A (Stage 2)",
        startDate: new Date("2026-11-30T00:00:00Z"),
        endDate: new Date("2027-02-28T00:00:00Z"),
        status: "PROVISIONAL",
        isActive: false,
      },
    });
    const sem2 = await prisma.semester.upsert({
      where: { academicYearId_code: { academicYearId: year.id, code: "HK2_IMP_TEST_B" } },
      update: {},
      create: {
        academicYearId: year.id,
        code: "HK2_IMP_TEST_B",
        name: "Test Semester B (Isolation)",
        startDate: new Date("2027-03-01T00:00:00Z"),
        endDate: new Date("2027-05-30T00:00:00Z"),
        status: "PROVISIONAL",
        isActive: false,
      },
    });
    cleanSemesterId = sem1.id;
    secondSemesterId = sem2.id;

    // Create a KT department-scoped DEPT_HEAD for cross-department auth tests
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
    // Clean only test semester batches/assignments between tests
    await prisma.scheduleException.deleteMany({
      where: { semesterId: { in: [cleanSemesterId, secondSemesterId] } },
    });
    await prisma.teachingAssignment.deleteMany({
      where: { semesterId: { in: [cleanSemesterId, secondSemesterId] } },
    });
    await prisma.importBatch.deleteMany({
      where: { semesterId: { in: [cleanSemesterId, secondSemesterId] } },
    });
    await prisma.courseSection.deleteMany({
      where: { semesterId: { in: [cleanSemesterId, secondSemesterId] } },
    });

    adminToken = await loginAs("admin.demo");
    deanCnttToken = await loginAs("dean.cntt");
    lecturerToken = await loginAs("lecturer.demo");
    ktHeadToken = await loginAs("head.kt.test");
  });

  it("executes full UPLOAD -> PREVIEW -> APPROVE -> APPLY pipeline with hidden rows, K20 diff, multi-phase, duplicates, formula & date checks, and PII redaction", async () => {
    const buffer = await createSyntheticGoldenWorkbook();

    // 1. Upload preview
    const uploadRes = await uploadImportPost(
      makeUploadReq(
        "http://localhost:3001/api/v1/imports",
        deanCnttToken,
        cleanSemesterId,
        "synthetic-golden.xlsx",
        buffer
      )
    );
    expect(uploadRes.status).toBe(201);
    const created = await uploadRes.json();
    expect(created.status).toBe("PREVIEW_READY");
    expect(created.summary.total_tkb_rows).toBe(10);
    expect(created.summary.hidden_tkb_rows).toBe(1);
    expect(created.summary.total_k20_rows).toBe(2);
    expect(created.summary.duplicate_count).toBe(1); // Row 10 duplicates Row 4
    expect(created.summary.missing_required_count).toBe(1); // Row 13 missing courseCode
    expect(created.summary.conflict_count).toBe(1); // Row 12 invalid "@" date
    expect(created.summary.unresolved_identity_count).toBe(2); // Row 5 (00123 not in lecturers) & Row 11 (blank code)
    expect(created.summary.k20_issue_count).toBe(2); // K20_ONLY + TKB_K20_DIFF

    // 2. Inspect batch detail (rows & K20 issues)
    const detailRes = await importDetailGet(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${created.id}?page_size=50`, {
        token: deanCnttToken,
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(detailRes.status).toBe(200);
    const detailText = await detailRes.text();

    // PII AD-AF sentinels must NEVER leak anywhere in JSON responses!
    expect(detailText).not.toContain("SYN_HD_SECRET_777");
    expect(detailText).not.toContain("SYN_BHXH_SECRET_888");
    expect(detailText).not.toContain("SYN_CCCD_SECRET_999");

    const detail = JSON.parse(detailText);
    const items = detail.rows.items as Array<{
      source_row: number;
      is_hidden: boolean;
      classification: string;
      normalized: { lecturerCodeRaw?: string; credits?: number; plannedPeriods?: number };
      issues: Array<{ code: string }>;
    }>;

    // Hidden row #5 was parsed and preserved leading-zero lecturer code "00123"
    const hiddenRow = items.find((r) => r.source_row === 5);
    expect(hiddenRow?.is_hidden).toBe(true);
    expect(hiddenRow?.normalized.lecturerCodeRaw).toBe("00123");

    // Multi-phase rows #8 (LT) and #9 (TH) are distinct (NOT marked DUPLICATE)
    const phaseLt = items.find((r) => r.source_row === 8);
    const phaseTh = items.find((r) => r.source_row === 9);
    expect(phaseLt?.classification).toBe("NEW");
    expect(phaseTh?.classification).toBe("NEW");

    // Formula cached result on Row 4 works; formula missing cache on Row 11 produces FORMULA_NO_CACHE warning
    const formulaOk = items.find((r) => r.source_row === 4);
    expect(formulaOk?.normalized.plannedPeriods).toBe(15);
    const formulaNoCache = items.find((r) => r.source_row === 11);
    expect(formulaNoCache?.issues.some((i) => i.code === "FORMULA_NO_CACHE")).toBe(true);

    // Same-name different-code lecturers (rows 6 and 7) keep distinct business keys
    const sameName1 = detail.rows.items.find((r: { source_row: number }) => r.source_row === 6);
    const sameName2 = detail.rows.items.find((r: { source_row: number }) => r.source_row === 7);
    expect(sameName1.business_key).not.toBe(sameName2.business_key);

    // 3. Download CSV report -> check PII absent AND CSV formula injection escaped!
    const reportRes = await importReportGet(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${created.id}/report`, {
        token: deanCnttToken,
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(reportRes.status).toBe(200);
    const csvText = await reportRes.text();
    expect(csvText).not.toContain("SYN_CCCD_SECRET_999");
    expect(csvText).toContain("'=CMD('calc')");

    // 4. Approve & Apply
    const approveRes = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${created.id}/approve`, {
        method: "POST",
        token: deanCnttToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(approveRes.status).toBe(200);
    const applied = await approveRes.json();
    expect(applied.status).toBe("APPLIED");

    // Confirm K20-only course SYN9999 was NOT auto-appended to teaching assignments
    const k20OnlyTa = await prisma.teachingAssignment.findFirst({
      where: {
        semesterId: cleanSemesterId,
        courseSection: { course: { code: "SYN9999" } },
      },
    });
    expect(k20OnlyTa).toBeNull();

    // Confirm M1 policy safety: Co huu lecturer remains UNKNOWN / never auto-converted to VERIFIED_M1
    // and home_department (CNTT) is never overwritten by course_department
    const synLec = await prisma.lecturer.findUniqueOrThrow({
      where: { employeeCode: "SYN-CNTT-001" },
      include: { department: true },
    });
    expect(synLec.department?.code).toBe("CNTT");
    const lecRes = await facultyDetailGet(
      makeJsonReq(`http://localhost:3001/api/v1/faculty/${synLec.id}`, { token: deanCnttToken }),
      { params: Promise.resolve({ id: synLec.id }) }
    );
    const lecBody = await lecRes.json();
    expect(lecBody.m1_status).toBe("UNKNOWN");
    expect(lecBody.standard_hours_actual).toBeNull();

    // Verify zero PII in DB tables
    const allAuditLogs = await prisma.auditLog.findMany({ take: 20, orderBy: { occurredAt: "desc" } });
    expect(JSON.stringify(allAuditLogs)).not.toContain("SYN_CCCD_SECRET_999");
  });

  it("guarantees idempotent re-import, non-deletion of NOT_IN_NEW_FILE, and cross-semester isolation", async () => {
    const buffer = await createSyntheticGoldenWorkbook();

    // Apply #1 into Semester A
    const up1 = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "g1.xlsx", buffer)
    );
    const b1 = await up1.json();
    const ap1 = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${b1.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: b1.id }) }
    );
    expect(ap1.status).toBe(200);
    const countAfter1 = await prisma.teachingAssignment.count({ where: { semesterId: cleanSemesterId } });

    // Apply #2 exact same file into Semester A => all existing valid rows UNCHANGED, 0 newly created
    const up2 = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "g2.xlsx", buffer)
    );
    const b2 = await up2.json();
    expect(b2.summary.new_count).toBe(0);
    expect(b2.summary.updated_count).toBe(0);
    expect(b2.summary.unchanged_count).toBeGreaterThanOrEqual(7);

    const ap2 = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${b2.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: b2.id }) }
    );
    expect(ap2.status).toBe(200);
    const countAfter2 = await prisma.teachingAssignment.count({ where: { semesterId: cleanSemesterId } });
    expect(countAfter2).toBe(countAfter1);

    // Partial patch file on Semester A marks missing records as NOT_IN_NEW_FILE without deleting them
    const patchBuf = await createSingleRowCnttWorkbook("SYN7777");
    const up3 = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "patch.xlsx", patchBuf)
    );
    const b3 = await up3.json();
    expect(b3.summary.new_count).toBe(1);
    expect(b3.summary.not_in_new_file_count).toBe(countAfter2);

    // Cross-semester isolation: Semester B remains untouched (0 assignments)
    expect(await prisma.teachingAssignment.count({ where: { semesterId: secondSemesterId } })).toBe(0);
  });

  it("enforces schema rejection, concurrent approve 409, stale preview 409, DB tx rollback, and compensated batch rollback", async () => {
    // 1. Bad schema & non-xlsx rejected with 422
    const badSchemaBuf = await createBadSchemaWorkbook();
    const badRes = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "bad.xlsx", badSchemaBuf)
    );
    expect(badRes.status).toBe(422);
    expect((await badRes.json()).code).toBe("SCHEMA_MISMATCH");

    const nonZipRes = await uploadImportPost(
      makeUploadReq(
        "http://localhost:3001/api/v1/imports",
        adminToken,
        cleanSemesterId,
        "fake.xlsx",
        Buffer.from("NOT_A_ZIP_FILE")
      )
    );
    expect(nonZipRes.status).toBe(422);

    // 2. Stale preview_version returns 409
    const validBuf = await createSingleRowCnttWorkbook("SYN5001");
    const up = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "single.xlsx", validBuf)
    );
    const batch = await up.json();

    const staleRes = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${batch.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 99 },
      }),
      { params: Promise.resolve({ id: batch.id }) }
    );
    expect(staleRes.status).toBe(409);

    // 3. Concurrent double-approve -> one 200, one 409
    const [r1, r2] = await Promise.all([
      importApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${batch.id}/approve`, {
          method: "POST",
          token: adminToken,
          body: { preview_version: 1 },
        }),
        { params: Promise.resolve({ id: batch.id }) }
      ),
      importApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${batch.id}/approve`, {
          method: "POST",
          token: adminToken,
          body: { preview_version: 1 },
        }),
        { params: Promise.resolve({ id: batch.id }) }
      ),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    // 4. Compensated rollback preserves manually edited assignments while rolling back unedited ones
    const twoRowBuf = await createSyntheticGoldenWorkbook();
    const upRoll = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, secondSemesterId, "roll.xlsx", twoRowBuf)
    );
    const rollBatch = await upRoll.json();
    const apRoll = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${rollBatch.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: rollBatch.id }) }
    );
    expect(apRoll.status).toBe(200);

    // Mark 1 assignment as manually edited
    const firstTa = await prisma.teachingAssignment.findFirstOrThrow({
      where: { semesterId: secondSemesterId, importBatchId: rollBatch.id },
    });
    await prisma.teachingAssignment.update({
      where: { id: firstTa.id },
      data: { isManuallyEdited: true },
    });

    const rbRes = await importRollbackPost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${rollBatch.id}/rollback`, {
        method: "POST",
        token: adminToken,
      }),
      { params: Promise.resolve({ id: rollBatch.id }) }
    );
    expect(rbRes.status).toBe(200);
    const rbBody = await rbRes.json();
    expect(rbBody.status).toBe("ROLLED_BACK");
    expect(rbBody.preserved_manual_edits).toBe(1);
    expect(rbBody.reverted_count).toBeGreaterThanOrEqual(1);

    const editedAfter = await prisma.teachingAssignment.findUniqueOrThrow({ where: { id: firstTa.id } });
    expect(editedAfter.status).toBe("ACTIVE"); // Preserved!

    // 5. Mid-transaction DB error triggers full rollback & marks batch FAILED
    const failBuf = await createSingleRowCnttWorkbook("SYN_TX_FAIL");
    const upFail = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, secondSemesterId, "txfail.xlsx", failBuf)
    );
    const failBatch = await upFail.json();
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: "admin.demo" } });

    await expect(
      approveAndApplyImport(
        {
          batchId: failBatch.id,
          previewVersion: 1,
          actorId: adminUser.id,
          authorizedDepartmentIds: null,
          requestId: crypto.randomUUID(),
        },
        {
          beforeCommit: async () => {
            throw new Error("SIMULATED_MID_TX_DB_FAILURE");
          },
        }
      )
    ).rejects.toThrow("SIMULATED_MID_TX_DB_FAILURE");

    const failedBatch = await prisma.importBatch.findUniqueOrThrow({ where: { id: failBatch.id } });
    expect(failedBatch.status).toBe("FAILED");
    const phantomTa = await prisma.teachingAssignment.findFirst({
      where: { semesterId: secondSemesterId, courseSection: { course: { code: "SYN_TX_FAIL" } } },
    });
    expect(phantomTa).toBeNull();

    // 6. Extended 7-case rollback matrix:
    // (a) Clean rollback with no edits + (d) related ScheduleException preserved + (f) concurrent approve & rollback
    const cleanRollBuf = await createSingleRowCnttWorkbook("SYN_CLEAN_RB");
    const upClean = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, cleanSemesterId, "clean-rb.xlsx", cleanRollBuf)
    );
    const cleanBatch = await upClean.json();
    const apClean = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${cleanBatch.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: cleanBatch.id }) }
    );
    expect(apClean.status).toBe(200);

    const cleanTa = await prisma.teachingAssignment.findFirstOrThrow({
      where: { semesterId: cleanSemesterId, importBatchId: cleanBatch.id },
    });
    const relEx = await prisma.scheduleException.create({
      data: {
        semesterId: cleanSemesterId,
        assignmentId: cleanTa.id,
        exceptionType: "CANCELLED",
        originalDate: new Date("2026-12-08T00:00:00Z"),
        reason: "Post-import exception preserved",
      },
    });

    // Concurrent approve (stale after apply) + rollback on same batch -> rollback wins 200, approve fails 409
    const [raceApprove, raceRollback] = await Promise.all([
      importApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${cleanBatch.id}/approve`, {
          method: "POST",
          token: adminToken,
          body: { preview_version: 1 },
        }),
        { params: Promise.resolve({ id: cleanBatch.id }) }
      ),
      importRollbackPost(
        makeJsonReq(`http://localhost:3001/api/v1/imports/${cleanBatch.id}/rollback`, {
          method: "POST",
          token: adminToken,
        }),
        { params: Promise.resolve({ id: cleanBatch.id }) }
      ),
    ]);
    expect(raceApprove.status).toBe(409);
    expect(raceRollback.status).toBe(200);

    // Related ScheduleException still exists in DB without cascade deletion
    const persistedEx = await prisma.scheduleException.findUnique({ where: { id: relEx.id } });
    expect(persistedEx).not.toBeNull();

    // (c) Newer import batch superseding older batch: rolling back older batch preserves newer assignment
    const olderBuf = await createSingleRowCnttWorkbook("SYN_SUPERSEDE");
    const upOld = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, secondSemesterId, "old.xlsx", olderBuf)
    );
    const oldBatch = await upOld.json();
    await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${oldBatch.id}/approve`, {
        method: "POST",
        token: adminToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: oldBatch.id }) }
    );
    const superTa = await prisma.teachingAssignment.findFirstOrThrow({
      where: { semesterId: secondSemesterId, importBatchId: oldBatch.id },
    });
    // Simulate a newer batch updating plannedPeriods & taking ownership (importBatchId = newBatch.id)
    const upNew = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", adminToken, secondSemesterId, "new-patch.xlsx", olderBuf)
    );
    const newBatch = await upNew.json();
    await prisma.importBatch.update({ where: { id: newBatch.id }, data: { status: "APPLIED" } });
    await prisma.teachingAssignment.update({
      where: { id: superTa.id },
      data: { importBatchId: newBatch.id, plannedPeriods: 20 },
    });

    const rbOldRes = await importRollbackPost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${oldBatch.id}/rollback`, {
        method: "POST",
        token: adminToken,
      }),
      { params: Promise.resolve({ id: oldBatch.id }) }
    );
    expect(rbOldRes.status).toBe(200);
    const rbOldBody = await rbOldRes.json();
    expect(rbOldBody.preserved_superseded).toBe(1);
    const superTaAfter = await prisma.teachingAssignment.findUniqueOrThrow({ where: { id: superTa.id } });
    expect(superTaAfter.status).toBe("ACTIVE");
    expect(Number(superTaAfter.plannedPeriods)).toBe(20);
  });

  it("enforces RBAC, CSRF origin, and cross-department authorization on import routes", async () => {
    const cnttBuf = await createSingleRowCnttWorkbook("SYN_AUTH_01");

    // 1. Lecturer role cannot upload or list imports -> 403
    const lecList = await listImportsGet(
      makeJsonReq("http://localhost:3001/api/v1/imports", { token: lecturerToken })
    );
    expect(lecList.status).toBe(403);

    const lecUpload = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", lecturerToken, cleanSemesterId, "lec.xlsx", cnttBuf)
    );
    expect(lecUpload.status).toBe(403);

    // 2. KT dept head cannot upload CNTT workbook -> 403
    const ktUpload = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", ktHeadToken, cleanSemesterId, "kt.xlsx", cnttBuf)
    );
    expect(ktUpload.status).toBe(403);

    // 3. CNTT dean uploads a CNTT batch; KT dept head gets 403 when trying to view/approve/rollback/export it
    const cnttUp = await uploadImportPost(
      makeUploadReq("http://localhost:3001/api/v1/imports", deanCnttToken, cleanSemesterId, "cntt.xlsx", cnttBuf)
    );
    expect(cnttUp.status).toBe(201);
    const cnttBatch = await cnttUp.json();

    const ktView = await importDetailGet(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${cnttBatch.id}`, { token: ktHeadToken }),
      { params: Promise.resolve({ id: cnttBatch.id }) }
    );
    expect(ktView.status).toBe(403);

    const ktApprove = await importApprovePost(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${cnttBatch.id}/approve`, {
        method: "POST",
        token: ktHeadToken,
        body: { preview_version: 1 },
      }),
      { params: Promise.resolve({ id: cnttBatch.id }) }
    );
    expect(ktApprove.status).toBe(403);

    const ktReport = await importReportGet(
      makeJsonReq(`http://localhost:3001/api/v1/imports/${cnttBatch.id}/report`, { token: ktHeadToken }),
      { params: Promise.resolve({ id: cnttBatch.id }) }
    );
    expect(ktReport.status).toBe(403);

    // 4. Cookie-based approve without matching Origin is blocked by CSRF (403)
    const csrfHeaders = new Headers();
    csrfHeaders.set("cookie", `${SESSION_COOKIE_NAME}=${deanCnttToken}`);
    csrfHeaders.set("origin", "https://attacker.example.com");
    csrfHeaders.set("host", "localhost:3001");
    csrfHeaders.set("content-type", "application/json");
    const csrfApprove = await importApprovePost(
      new NextRequest(new URL(`http://localhost:3001/api/v1/imports/${cnttBatch.id}/approve`), {
        method: "POST",
        headers: csrfHeaders,
        body: JSON.stringify({ preview_version: 1 }),
      }),
      { params: Promise.resolve({ id: cnttBatch.id }) }
    );
    expect(csrfApprove.status).toBe(403);
  });
});
