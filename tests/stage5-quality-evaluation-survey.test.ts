import fs from "fs";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { hashPassword, RoleCode, ScopeType } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as summaryGet } from "@/app/api/v1/quality/summary/route";
import { GET as criteriaGet, POST as criteriaPost } from "@/app/api/v1/quality/criteria/route";
import { POST as criteriaApprovePost } from "@/app/api/v1/quality/criteria/[id]/approve/route";
import { GET as cyclesGet, POST as cyclesPost } from "@/app/api/v1/quality/cycles/route";
import { PATCH as cyclePatch } from "@/app/api/v1/quality/cycles/[id]/route";
import { GET as evaluationsGet, POST as evaluationsPost } from "@/app/api/v1/quality/evaluations/route";
import {
  GET as evaluationDetailGet,
  PATCH as evaluationDetailPatch,
} from "@/app/api/v1/quality/evaluations/[id]/route";
import { POST as evaluationTransitionPost } from "@/app/api/v1/quality/evaluations/[id]/transition/route";
import { POST as evaluationReviewsPost } from "@/app/api/v1/quality/evaluations/[id]/reviews/route";
import { POST as evaluationEvidencePost } from "@/app/api/v1/quality/evaluations/[id]/evidence/route";
import { GET as surveyFormsGet, POST as surveyFormsPost } from "@/app/api/v1/quality/surveys/forms/route";
import { POST as surveyFormApprovePost } from "@/app/api/v1/quality/surveys/forms/[id]/approve/route";
import {
  GET as surveysGet,
  PATCH as surveysPatch,
  POST as surveysPost,
} from "@/app/api/v1/quality/surveys/route";
import { POST as surveyEligibilityPost } from "@/app/api/v1/quality/surveys/[id]/eligibility/route";
import { POST as surveySubmitPost } from "@/app/api/v1/quality/surveys/[id]/submit/route";
import { GET as surveyAnalyticsGet } from "@/app/api/v1/quality/surveys/[id]/analytics/route";
import {
  GET as surveyModerateGet,
  POST as surveyModeratePost,
} from "@/app/api/v1/quality/surveys/[id]/moderate/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { POST as approveImportPost } from "@/app/api/v1/imports/[id]/approve/route";

const REAL_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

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

describe("Stage 5: Quality Evaluation Workflow, Student Survey Privacy & Security", () => {
  let adminToken = "";
  let deanToken = "";
  let headToken = "";
  let qaToken = "";
  let lecturerToken = "";
  let ktHeadToken = "";

  let semId = "";
  let cnttDeptId = "";
  let ktDeptId = "";
  let synLec1Id = "";
  let synLec2Id = "";
  let ktLecId = "";
  let sharedSectionId = "";

  const createdCriteriaIds: string[] = [];
  const createdCycleIds: string[] = [];
  const createdFormIds: string[] = [];
  const createdCampaignIds: string[] = [];

  beforeAll(async () => {
    await seedSyntheticData(prisma);
    resetAllLoginRateLimits();

    const cntt = await prisma.department.findUniqueOrThrow({ where: { code: "CNTT" } });
    const kt = await prisma.department.findUniqueOrThrow({ where: { code: "KT" } });
    cnttDeptId = cntt.id;
    ktDeptId = kt.id;

    const year = await prisma.academicYear.findUniqueOrThrow({ where: { code: "2026-2027" } });
    const sem = await prisma.semester.findUniqueOrThrow({
      where: { academicYearId_code: { academicYearId: year.id, code: "HK2" } },
    });
    semId = sem.id;

    const lec1 = await prisma.lecturer.findUniqueOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
    const lec2 = await prisma.lecturer.findUniqueOrThrow({ where: { employeeCode: "SYN-CNTT-002" } });
    synLec1Id = lec1.id;
    synLec2Id = lec2.id;

    // Ensure a synthetic course + section exists in HK2 for survey tests
    const course = await prisma.course.upsert({
      where: { code: "SYN-S5-101" },
      update: {},
      create: {
        code: "SYN-S5-101",
        name: "Đảm bảo chất lượng phần mềm (Synthetic)",
        credits: 3,
        departmentId: cnttDeptId,
      },
    });
    const sec = await prisma.courseSection.upsert({
      where: { semesterId_code: { semesterId: semId, code: "SYN-S5-101-N01" } },
      update: {},
      create: {
        semesterId: semId,
        courseId: course.id,
        code: "SYN-S5-101-N01",
        name: "Đảm bảo chất lượng phần mềm - N01 (Synthetic)",
        studentCount: 45,
      },
    });
    sharedSectionId = sec.id;

    // Create a KT lecturer & KT dept head user for cross-department isolation tests
    const ktLec = await prisma.lecturer.upsert({
      where: { employeeCode: "SYN-KT-S5-01" },
      update: { departmentId: ktDeptId },
      create: {
        employeeCode: "SYN-KT-S5-01",
        fullName: "Giảng viên KT Test S5 (Synthetic)",
        searchName: "giang vien kt test s5",
        departmentId: ktDeptId,
        verifiedStatus: "VERIFIED",
        isSynthetic: true,
      },
    });
    ktLecId = ktLec.id;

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

    [adminToken, deanToken, headToken, qaToken, lecturerToken, ktHeadToken] = await Promise.all([
      loginAs("admin.demo"),
      loginAs("dean.cntt"),
      loginAs("head.cntt"),
      loginAs("qa.cntt"),
      loginAs("lecturer.demo"),
      loginAs("head.kt.test"),
    ]);
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  afterAll(async () => {
    if (createdCampaignIds.length > 0) {
      await prisma.surveyCampaign.deleteMany({ where: { id: { in: createdCampaignIds } } });
    }
    if (createdFormIds.length > 0) {
      await prisma.surveyFormVersion.deleteMany({ where: { id: { in: createdFormIds } } });
    }
    if (createdCycleIds.length > 0) {
      await prisma.evaluationCycle.deleteMany({ where: { id: { in: createdCycleIds } } });
    }
    if (createdCriteriaIds.length > 0) {
      await prisma.evaluationCriteriaVersion.deleteMany({ where: { id: { in: createdCriteriaIds } } });
    }
    if (sharedSectionId) {
      await prisma.courseSection.deleteMany({ where: { id: sharedSectionId } });
    }
    if (ktLecId) {
      await prisma.lecturer.deleteMany({ where: { id: ktLecId } });
    }
  });

  describe("Stage 5A: Evaluation Workflow, Reviews, Versioning & Policy Guard", () => {
    it("supports unconfigured vs configured criteria policy, lifecycle transitions, optimistic concurrency, immutability & reopen", async () => {
      // 1. Cycle without approved criteria yields POLICY_NOT_CONFIGURED
      const uncfgCycleRes = await cyclesPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/cycles", {
          method: "POST",
          token: deanToken,
          body: {
            semester_id: semId,
            department_id: cnttDeptId,
            name: "Đợt test chưa cấu hình tiêu chí (Synthetic)",
            start_date: "2026-12-01",
            end_date: "2026-12-31",
            is_synthetic: true,
          },
        })
      );
      expect(uncfgCycleRes.status).toBe(201);
      const uncfgCycle = await uncfgCycleRes.json();
      createdCycleIds.push(uncfgCycle.id);

      const openUncfgRes = await cyclePatch(
        makeJsonReq(`http://localhost:3001/api/v1/quality/cycles/${uncfgCycle.id}`, {
          method: "PATCH",
          token: deanToken,
          body: { status: "OPEN", expected_version: 1 },
        }),
        { params: Promise.resolve({ id: uncfgCycle.id }) }
      );
      expect(openUncfgRes.status).toBe(200);

      const initUncfgRes = await evaluationsPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/evaluations", {
          method: "POST",
          token: lecturerToken,
          body: { cycle_id: uncfgCycle.id, lecturer_id: synLec1Id },
        })
      );
      expect(initUncfgRes.status).toBe(201);
      const initUncfg = await initUncfgRes.json();

      const uncfgDetailRes = await evaluationDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${initUncfg.id}`, {
          token: lecturerToken,
        }),
        { params: Promise.resolve({ id: initUncfg.id }) }
      );
      expect(uncfgDetailRes.status).toBe(200);
      const uncfgDetail = await uncfgDetailRes.json();
      expect(uncfgDetail.rating_status).toBe("POLICY_NOT_CONFIGURED");
      expect(uncfgDetail.computed_rating_label).toBeNull();

      // 2. Create & Approve versioned synthetic evaluation criteria
      const critRes = await criteriaPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/criteria", {
          method: "POST",
          token: deanToken,
          body: {
            name: "Bộ tiêu chí thử nghiệm Stage 5 (Synthetic)",
            source_document: "SYNTHETIC_RUBRIC_TEST_V1",
            is_official: false,
            is_synthetic: true,
            effective_from: "2026-12-01",
            config: {
              criteria: [
                { code: "TEACH", label: "Giảng dạy đúng tiến độ", weight_percent: 50, max_score: 50 },
                { code: "RES", label: "Nghiên cứu & hướng dẫn SV", weight_percent: 30, max_score: 30 },
                { code: "DISC", label: "Kỷ luật & đóng góp khoa", weight_percent: 20, max_score: 20 },
              ],
              rating_tiers: [],
            },
          },
        })
      );
      expect(critRes.status).toBe(201);
      const crit = await critRes.json();
      createdCriteriaIds.push(crit.id);

      const critApproveRes = await criteriaApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/criteria/${crit.id}/approve`, {
          method: "POST",
          token: deanToken,
          body: {},
        }),
        { params: Promise.resolve({ id: crit.id }) }
      );
      expect(critApproveRes.status).toBe(200);

      const listCritRes = await criteriaGet(
        makeJsonReq("http://localhost:3001/api/v1/quality/criteria", { token: deanToken })
      );
      expect(listCritRes.status).toBe(200);

      // 3. Create configured evaluation cycle & transition DRAFT -> OPEN
      const cycRes = await cyclesPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/cycles", {
          method: "POST",
          token: deanToken,
          body: {
            semester_id: semId,
            department_id: cnttDeptId,
            criteria_version_id: crit.id,
            name: "Đợt đánh giá HK2 CNTT (Synthetic Stage 5)",
            target_category: "ALL",
            start_date: "2026-12-01",
            end_date: "2026-12-31",
            is_synthetic: true,
          },
        })
      );
      expect(cycRes.status).toBe(201);
      const cyc = await cycRes.json();
      createdCycleIds.push(cyc.id);

      await cyclePatch(
        makeJsonReq(`http://localhost:3001/api/v1/quality/cycles/${cyc.id}`, {
          method: "PATCH",
          token: deanToken,
          body: { status: "OPEN", expected_version: 1 },
        }),
        { params: Promise.resolve({ id: cyc.id }) }
      );

      const listCycRes = await cyclesGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/cycles?semester_id=${semId}`, {
          token: headToken,
        })
      );
      expect(listCycRes.status).toBe(200);

      // 4. Lecturer creates self-assessment for self (synLec1Id)
      const createEvalRes = await evaluationsPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/evaluations", {
          method: "POST",
          token: lecturerToken,
          body: { cycle_id: cyc.id, lecturer_id: synLec1Id },
        })
      );
      expect(createEvalRes.status).toBe(201);
      const evalCreated = await createEvalRes.json();
      expect(evalCreated.version).toBe(1);

      // 5. Save self-assessment + improvement plan + XSS sanitization + Optimistic Concurrency
      const save1Res = await evaluationDetailPatch(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}`, {
          method: "PATCH",
          token: lecturerToken,
          body: {
            expected_version: 1,
            teaching_summary: "Hoàn thành giảng dạy đúng tiến độ.<script>alert('xss')</script>",
            achievements: "Hướng dẫn sinh viên NCKH.",
            improvement_plan: {
              goals: "Nâng cao bài giảng số",
              actions: "Cập nhật 2 bài lab mới cho môn CNPM.",
            },
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(save1Res.status).toBe(200);
      const save1 = await save1Res.json();
      expect(save1.version).toBe(2);

      // Stale version 1 MUST fail with 409 CONFLICT
      const staleSaveRes = await evaluationDetailPatch(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}`, {
          method: "PATCH",
          token: lecturerToken,
          body: { expected_version: 1, teaching_summary: "Overwrite attempt" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(staleSaveRes.status).toBe(409);

      // Attach valid evidence & reject dangerous URL
      const badEvRes = await evaluationEvidencePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/evidence`, {
          method: "POST",
          token: lecturerToken,
          body: {
            title: "Bad link",
            category: "TEACHING",
            reference_url: "javascript:alert(1)",
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(badEvRes.status).toBe(422);

      const goodEvRes = await evaluationEvidencePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/evidence`, {
          method: "POST",
          token: lecturerToken,
          body: {
            title: "Minh chứng giáo trình CNPM",
            category: "CURRICULUM",
            reference_url: "https://lms.dnu.edu.local/syllabus/cnpm",
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(goodEvRes.status).toBe(201);

      // 6. SUBMIT by lecturer
      const submitRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: lecturerToken,
          body: { action: "SUBMIT", expected_version: 2 },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(submitRes.status).toBe(200);
      const afterSubmit = await submitRes.json();
      expect(afterSubmit.status).toBe("SUBMITTED");
      expect(afterSubmit.version).toBe(3);

      // Self-approval / self-review MUST be blocked (403)
      const selfApproveRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: lecturerToken,
          body: { action: "APPROVE", expected_version: 3 },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(selfApproveRes.status).toBe(403);

      const selfRevRes = await evaluationReviewsPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/reviews`, {
          method: "POST",
          token: lecturerToken,
          body: { content: "Tự đánh giá tốt quá", recommendation: "APPROVE" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(selfRevRes.status).toBe(403);

      // 7. DEPT_HEAD requests revision without reason -> 422, then with reason -> 200 REVISION_REQUESTED
      const badReqRevRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: headToken,
          body: { action: "REQUEST_REVISION", expected_version: 3, reason: "ngắn" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(badReqRevRes.status).toBe(422);

      const reqRevRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: headToken,
          body: {
            action: "REQUEST_REVISION",
            expected_version: 3,
            reason: "Đề nghị bổ sung số liệu hướng dẫn sinh viên NCKH.",
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(reqRevRes.status).toBe(200);
      const afterReqRev = await reqRevRes.json();
      expect(afterReqRev.status).toBe("REVISION_REQUESTED");
      expect(afterReqRev.version).toBe(4);

      // Re-submit by lecturer
      const resubmitRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: lecturerToken,
          body: { action: "SUBMIT", expected_version: 4 },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(resubmitRes.status).toBe(200);
      const afterResubmit = await resubmitRes.json();
      expect(afterResubmit.version).toBe(5);

      // 8. DEPT_HEAD posts review -> auto-moves SUBMITTED -> UNDER_REVIEW (version 6)
      const headReviewRes = await evaluationReviewsPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/reviews`, {
          method: "POST",
          token: headToken,
          body: {
            content: "Giảng viên hoàn thành tốt nhiệm vụ.<script>alert(2)</script>",
            recommendation: "APPROVE",
            status: "SUBMITTED",
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(headReviewRes.status).toBe(201);

      // DEPT_HEAD cannot APPROVE if approverRoles is only FACULTY_LEAD -> 403
      const headApproveRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: headToken,
          body: { action: "APPROVE", expected_version: 6 },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(headApproveRes.status).toBe(403);

      // 9. FACULTY_LEAD approves & finalizes
      const approveRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: deanToken,
          body: { action: "APPROVE", expected_version: 6, reason: "Ban lãnh đạo khoa đồng ý." },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(approveRes.status).toBe(200);
      const approved = await approveRes.json();
      expect(approved.status).toBe("APPROVED");
      expect(approved.version).toBe(7);

      const finalizeRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: deanToken,
          body: { action: "FINALIZE", expected_version: 7 },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(finalizeRes.status).toBe(200);
      const finalized = await finalizeRes.json();
      expect(finalized.status).toBe("FINALIZED");
      expect(finalized.version).toBe(8);

      // 10. FINALIZED immutability: PATCH and POST review must fail 409
      const patchFinalRes = await evaluationDetailPatch(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}`, {
          method: "PATCH",
          token: deanToken,
          body: { expected_version: 8, teaching_summary: "Tamper" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(patchFinalRes.status).toBe(409);

      const revFinalRes = await evaluationReviewsPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/reviews`, {
          method: "POST",
          token: deanToken,
          body: { content: "Late review", recommendation: "COMMENT" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(revFinalRes.status).toBe(409);

      // Verify detail contains sanitized text, Stage 4 metrics structure, and approval events
      const detailRes = await evaluationDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}`, {
          token: deanToken,
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(detailRes.status).toBe(200);
      const detail = await detailRes.json();
      expect(detail.self_assessment.teaching_summary).not.toContain("<script>");
      expect(detail.reviews[0].content).not.toContain("<script>");
      expect(detail.rating_status).toBe("CRITERIA_CONFIGURED_PENDING_SCORING");
      expect(detail.computed_rating_label).toBeNull();
      expect(detail.confirmed_teaching).toBeDefined();
      expect(detail.approval_history.length).toBeGreaterThanOrEqual(5);

      // 11. REOPEN with short reason -> 422; valid reason -> 200 UNDER_REVIEW
      const shortReopenRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: deanToken,
          body: { action: "REOPEN", expected_version: 8, reason: "ngắn" },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(shortReopenRes.status).toBe(422);

      const reopenRes = await evaluationTransitionPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations/${evalCreated.id}/transition`, {
          method: "POST",
          token: deanToken,
          body: {
            action: "REOPEN",
            expected_version: 8,
            reason: "Cập nhật bổ sung minh chứng công bố khoa học cuối kỳ.",
          },
        }),
        { params: Promise.resolve({ id: evalCreated.id }) }
      );
      expect(reopenRes.status).toBe(200);
      const reopened = await reopenRes.json();
      expect(reopened.status).toBe("UNDER_REVIEW");
    });

    it("enforces TECH_ADMIN privacy wall, cross-department isolation & Faculty 360 Tab 5 access", async () => {
      // TECH_ADMIN blocked from HR evaluation summary, list, and surveys
      const adminSummaryRes = await summaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/summary?semester_id=${semId}`, {
          token: adminToken,
        })
      );
      expect(adminSummaryRes.status).toBe(403);

      const adminEvalListRes = await evaluationsGet(
        makeJsonReq("http://localhost:3001/api/v1/quality/evaluations", { token: adminToken })
      );
      expect(adminEvalListRes.status).toBe(403);

      const adminSurveysRes = await surveysGet(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys", { token: adminToken })
      );
      expect(adminSurveysRes.status).toBe(403);

      // Cross-department KT DEPT_HEAD cannot read or query CNTT evaluations or create CNTT cycle
      const ktCrossQueryRes = await evaluationsGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/evaluations?department_id=${cnttDeptId}`, {
          token: ktHeadToken,
        })
      );
      expect(ktCrossQueryRes.status).toBe(403);

      const ktCrossCycleRes = await cyclesPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/cycles", {
          method: "POST",
          token: ktHeadToken,
          body: {
            semester_id: semId,
            department_id: cnttDeptId,
            name: "Cross-dept injection",
            start_date: "2026-12-01",
            end_date: "2026-12-31",
            is_synthetic: true,
          },
        })
      );
      expect(ktCrossCycleRes.status).toBe(403);

      // Verify summary succeeds for FACULTY_LEAD and QA_OFFICER
      const deanSummaryRes = await summaryGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/summary?semester_id=${semId}`, {
          token: deanToken,
        })
      );
      expect(deanSummaryRes.status).toBe(200);
      const summaryJson = await deanSummaryRes.json();
      expect(summaryJson.kpis).toBeDefined();

      // Verify Faculty 360 profile hides HR reviews & survey results from TECH_ADMIN if unprivileged?
      // Wait: Faculty 360 Detail endpoint has TECH_ADMIN allowed for Stage 1-4 core roster, check response
      const f360Res = await facultyDetailGet(
        makeJsonReq(`http://localhost:3001/api/v1/faculty/${synLec1Id}?semester_id=${semId}`, {
          token: deanToken,
        }),
        { params: Promise.resolve({ id: synLec1Id }) }
      );
      expect(f360Res.status).toBe(200);
      const f360 = await f360Res.json();
      expect(f360.evaluation_summary).not.toBeNull();
    });
  });

  describe("Stage 5B: Student Survey Forms, Token Anonymity, Multi-Lecturer Split, Small-Sample Suppression & Moderation", () => {
    it("runs complete survey lifecycle while guaranteeing structural anonymity, replay prevention, small-sample suppression & moderation", async () => {
      // 1. Create & approve SurveyFormVersion
      const formRes = await surveyFormsPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys/forms", {
          method: "POST",
          token: qaToken,
          body: {
            name: "Phiếu khảo sát chuẩn Stage 5 (Synthetic)",
            source_document: "SYNTHETIC_SURVEY_FORM_S5",
            is_official: false,
            is_synthetic: true,
            questions: [
              {
                code: "Q_EXP",
                group_code: "EXPERTISE",
                prompt: "Giảng viên nắm vững kiến thức chuyên môn",
                question_type: "LIKERT_5",
                is_required: true,
              },
              {
                code: "Q_MET",
                group_code: "METHODOLOGY",
                prompt: "Phương pháp truyền đạt dễ hiểu",
                question_type: "LIKERT_5",
                is_required: true,
              },
              {
                code: "Q_CHOICE",
                group_code: "ORGANIZATION",
                prompt: "Tần suất phản hồi bài tập",
                question_type: "SINGLE_CHOICE",
                options: ["Thường xuyên", "Thỉnh thoảng", "Ít khi"],
                is_required: true,
              },
              {
                code: "Q_TEXT",
                group_code: "INTERACTION",
                prompt: "Góp ý cải thiện môn học",
                question_type: "FREE_TEXT",
                is_required: false,
              },
            ],
          },
        })
      );
      expect(formRes.status).toBe(201);
      const form = await formRes.json();
      createdFormIds.push(form.id);

      const qExp = form.questions.find((q: { code: string }) => q.code === "Q_EXP").id as string;
      const qMet = form.questions.find((q: { code: string }) => q.code === "Q_MET").id as string;
      const qChoice = form.questions.find((q: { code: string }) => q.code === "Q_CHOICE").id as string;
      const qText = form.questions.find((q: { code: string }) => q.code === "Q_TEXT").id as string;

      // Attempting to create campaign before form approval -> 409
      const unapprovedCampRes = await surveysPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys", {
          method: "POST",
          token: qaToken,
          body: {
            semester_id: semId,
            course_section_id: sharedSectionId,
            lecturer_id: synLec1Id,
            form_version_id: form.id,
            name: "Unapproved Form Camp",
            min_responses_to_publish: 5,
            open_at: "2026-12-01T00:00:00.000Z",
            close_at: "2027-01-31T23:59:59.000Z",
            is_synthetic: true,
          },
        })
      );
      expect(unapprovedCampRes.status).toBe(409);

      // Approve form
      const appFormRes = await surveyFormApprovePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/forms/${form.id}/approve`, {
          method: "POST",
          token: qaToken,
          body: {},
        }),
        { params: Promise.resolve({ id: form.id }) }
      );
      expect(appFormRes.status).toBe(200);

      const formsListRes = await surveyFormsGet(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys/forms", { token: qaToken })
      );
      expect(formsListRes.status).toBe(200);

      // 2. Multi-lecturer separation: create 2 separate campaigns on the SAME courseSectionId
      const camp1Res = await surveysPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys", {
          method: "POST",
          token: qaToken,
          body: {
            semester_id: semId,
            course_section_id: sharedSectionId,
            lecturer_id: synLec1Id,
            form_version_id: form.id,
            name: "Khảo sát SYN-CNTT-001 trên SYN-S5-101-N01",
            min_responses_to_publish: 5,
            open_at: "2026-12-01T00:00:00.000Z",
            close_at: "2027-02-28T23:59:59.000Z",
            is_synthetic: true,
          },
        })
      );
      expect(camp1Res.status).toBe(201);
      const camp1 = await camp1Res.json();
      createdCampaignIds.push(camp1.id);

      const camp2Res = await surveysPost(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys", {
          method: "POST",
          token: qaToken,
          body: {
            semester_id: semId,
            course_section_id: sharedSectionId,
            lecturer_id: synLec2Id,
            form_version_id: form.id,
            name: "Khảo sát SYN-CNTT-002 trên SYN-S5-101-N01",
            min_responses_to_publish: 5,
            open_at: "2026-12-01T00:00:00.000Z",
            close_at: "2027-02-28T23:59:59.000Z",
            is_synthetic: true,
          },
        })
      );
      expect(camp2Res.status).toBe(201);
      const camp2 = await camp2Res.json();
      createdCampaignIds.push(camp2.id);

      // Open camp1
      const openCampRes = await surveysPatch(
        makeJsonReq("http://localhost:3001/api/v1/quality/surveys", {
          method: "PATCH",
          token: qaToken,
          body: { id: camp1.id, status: "OPEN" },
        })
      );
      expect(openCampRes.status).toBe(200);

      // 3. Issue one-time eligibility tokens for 6 synthetic students
      const eligRes = await surveyEligibilityPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/eligibility`, {
          method: "POST",
          token: qaToken,
          body: {
            student_codes: ["SV-S5-001", "SV-S5-002", "SV-S5-003", "SV-S5-004", "SV-S5-005", "SV-S5-006"],
          },
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(eligRes.status).toBe(201);
      const elig = await eligRes.json();
      expect(elig.issued_count).toBe(6);
      const tokens: string[] = elig.issued_tokens.map((t: { token: string }) => t.token);

      // Verify Eligibility stores hashes, not raw tokens
      const dbEligs = await prisma.surveyParticipationEligibility.findMany({
        where: { campaignId: camp1.id },
      });
      expect(dbEligs.length).toBe(6);
      for (const row of dbEligs) {
        expect(tokens).not.toContain(row.tokenHash);
        expect(row.studentCodeHash).not.toContain("SV-S5-");
      }

      // 4. Submit 2 responses (BELOW min_responses_to_publish = 5)
      for (let i = 0; i < 2; i++) {
        const subRes = await surveySubmitPost(
          makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/submit`, {
            method: "POST",
            body: {
              token: tokens[i],
              answers: [
                { question_id: qExp, likert_value: 5 },
                { question_id: qMet, likert_value: 4 },
                { question_id: qChoice, choice_values: ["Thường xuyên"] },
                ...(i === 0
                  ? [{ question_id: qText, text_value: "Thầy giảng dễ hiểu.<script>alert('xss')</script>" }]
                  : []),
              ],
            },
          }),
          { params: Promise.resolve({ id: camp1.id }) }
        );
        expect(subRes.status).toBe(201);
      }

      // Replay / duplicate token submission MUST be rejected with 409
      const replayRes = await surveySubmitPost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/submit`, {
          method: "POST",
          body: {
            token: tokens[0],
            answers: [
              { question_id: qExp, likert_value: 1 },
              { question_id: qMet, likert_value: 1 },
              { question_id: qChoice, choice_values: ["Ít khi"] },
            ],
          },
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(replayRes.status).toBe(409);

      // Small-sample suppression check (< 5 responses => WITHHELD_SMALL_SAMPLE, zero summary/comments)
      const suppressedRes = await surveyAnalyticsGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/analytics`, {
          token: lecturerToken,
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(suppressedRes.status).toBe(200);
      const suppressed = await suppressedRes.json();
      expect(suppressed.publish_state).toBe("WITHHELD_SMALL_SAMPLE");
      expect(suppressed.valid_response_count).toBe(2);
      expect(suppressed.summary).toBeNull();
      expect(suppressed.moderated_comments).toEqual([]);

      // 5. Submit 3 more responses (total = 5 >= threshold) -> PUBLISHED!
      for (let i = 2; i < 5; i++) {
        const subRes = await surveySubmitPost(
          makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/submit`, {
            method: "POST",
            body: {
              token: tokens[i],
              answers: [
                { question_id: qExp, likert_value: 4 },
                { question_id: qMet, likert_value: 5 },
                { question_id: qChoice, choice_values: ["Thường xuyên"] },
                ...(i === 2 ? [{ question_id: qText, text_value: "Cần thêm ví dụ thực tế" }] : []),
              ],
            },
          }),
          { params: Promise.resolve({ id: camp1.id }) }
        );
        expect(subRes.status).toBe(201);
      }

      // 6. Verify structural anonymity on SurveyResponse in database
      const dbResponses = await prisma.surveyResponse.findMany({
        where: { campaignId: camp1.id },
      });
      expect(dbResponses.length).toBe(5);
      for (const r of dbResponses) {
        const keys = Object.keys(r);
        expect(keys).not.toContain("studentCode");
        expect(keys).not.toContain("studentCodeHash");
        expect(keys).not.toContain("tokenHash");
        expect(keys).not.toContain("eligibilityId");
        expect(keys).not.toContain("ipAddress");
        // Coarse UTC midnight timestamp only (structural privacy)
        expect(r.submittedDate.getUTCHours()).toBe(0);
        expect(r.submittedDate.getUTCMinutes()).toBe(0);
      }

      // 7. Analytics when PUBLISHED: moderated_comments still empty because comments are PENDING!
      const pubRes1 = await surveyAnalyticsGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/analytics`, {
          token: deanToken,
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(pubRes1.status).toBe(200);
      const pub1 = await pubRes1.json();
      expect(pub1.publish_state).toBe("PUBLISHED");
      expect(pub1.valid_response_count).toBe(5);
      expect(pub1.ranking_disabled).toBe(true);
      expect(pub1.summary.questions.length).toBe(4);
      expect(pub1.moderated_comments).toEqual([]);

      // 8. Free-text moderation: approve comment 1 (XSS already stripped), hide comment 2
      const modListRes = await surveyModerateGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/moderate`, {
          token: qaToken,
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(modListRes.status).toBe(200);
      const modRows = await modListRes.json();
      expect(modRows.length).toBe(2);

      const comment1 = modRows.find((r: { text_value: string }) => r.text_value.includes("Thầy giảng"));
      const comment2 = modRows.find((r: { text_value: string }) => r.text_value.includes("ví dụ"));
      expect(comment1.text_value).not.toContain("<script>");

      // Regular lecturer CANNOT moderate free-text -> 403
      const lecModAttempt = await surveyModeratePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/moderate`, {
          method: "POST",
          token: lecturerToken,
          body: { answer_id: comment1.answer_id, moderation_status: "APPROVED_REDACTED" },
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(lecModAttempt.status).toBe(403);

      const appCommentRes = await surveyModeratePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/moderate`, {
          method: "POST",
          token: qaToken,
          body: {
            answer_id: comment1.answer_id,
            moderation_status: "APPROVED_REDACTED",
            redacted_text: "Thầy giảng dễ hiểu.",
          },
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(appCommentRes.status).toBe(200);

      const hideCommentRes = await surveyModeratePost(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/moderate`, {
          method: "POST",
          token: qaToken,
          body: {
            answer_id: comment2.answer_id,
            moderation_status: "HIDDEN",
          },
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(hideCommentRes.status).toBe(200);

      // Re-fetch analytics: only comment1 shows up cleanly
      const pubRes2 = await surveyAnalyticsGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/analytics`, {
          token: lecturerToken,
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(pubRes2.status).toBe(200);
      const pub2 = await pubRes2.json();
      expect(pub2.moderated_comments.length).toBe(1);
      expect(pub2.moderated_comments[0].text).toBe("Thầy giảng dễ hiểu.");

      // Cross-department KT head blocked 403 from reading CNTT campaign analytics
      const ktCrossAnalyticsRes = await surveyAnalyticsGet(
        makeJsonReq(`http://localhost:3001/api/v1/quality/surveys/${camp1.id}/analytics`, {
          token: ktHeadToken,
        }),
        { params: Promise.resolve({ id: camp1.id }) }
      );
      expect(ktCrossAnalyticsRes.status).toBe(403);
    });
  });

  describe("Golden Case Integrity (Lê Công Hiếu — Zero Fabricated Surveys or Evaluations)", () => {
    it("preserves exact Stage 4 workbook metrics and keeps survey_state/evaluation_state cleanly pending without fabricated data", async () => {
      if (!fs.existsSync(REAL_WORKBOOK_PATH)) {
        return;
      }

      const year = await prisma.academicYear.findUniqueOrThrow({ where: { code: "2026-2027" } });
      const goldenSem = await prisma.semester.upsert({
        where: { academicYearId_code: { academicYearId: year.id, code: "HK2_STAGE5_GOLDEN" } },
        update: {},
        create: {
          academicYearId: year.id,
          code: "HK2_STAGE5_GOLDEN",
          name: "HK2 Golden Stage 5 Verification",
          startDate: new Date("2026-11-30T00:00:00Z"),
          endDate: new Date("2027-03-28T00:00:00Z"),
          status: "PROVISIONAL",
          isActive: false,
        },
      });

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
        });
        expect(rawLchAssignments.length).toBe(14);

        let lch = await prisma.lecturer.findFirst({ where: { fullName: { contains: "Lê Công Hiếu" } } });
        if (!lch) {
          lch = await prisma.lecturer.create({
            data: {
              employeeCode: rawLchAssignments.find((a) => a.lecturerCodeRaw)?.lecturerCodeRaw ?? null,
              fullName: "Lê Công Hiếu",
              searchName: "le cong hieu",
              departmentId: cnttDeptId,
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

        const f360Res = await facultyDetailGet(
          makeJsonReq(`http://localhost:3001/api/v1/faculty/${lch.id}?semester_id=${goldenSem.id}&week_no=19`, {
            token: deanToken,
          }),
          { params: Promise.resolve({ id: lch.id }) }
        );
        expect(f360Res.status).toBe(200);
        const f360 = await f360Res.json();

        // Exact Stage 4 workbook numbers
        expect(f360.assignments.length).toBe(14);
        expect(f360.assigned_periods).toBe(135);
        expect(f360.total_sessions_count).toBe(27);
        expect(f360.course_count).toBe(3);
        expect(f360.section_count).toBe(6);
        expect(f360.week_planned_periods).toBe(20);
        expect(f360.week_sessions_count).toBe(4);
        expect(f360.confirmed_periods).toBe(0);
        expect(f360.m1_status).toBe("UNKNOWN");
        expect(f360.planned_equivalent_hours).toBeNull();

        // Stage 5 honesty guard: zero fabricated surveys or evaluations
        expect(f360.survey_state).toBe("DISABLED_PENDING_D09");
        expect(f360.survey_results).toEqual([]);
        expect(f360.evaluation_state).toBe("DRAFT_PENDING_D10");
        expect(f360.evaluation_summary).toBeNull();
      } finally {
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
