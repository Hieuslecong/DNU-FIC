import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!hasHrQualityReadPrivilege(auth)) {
    return jsonError(403, "FORBIDDEN", "Quản trị viên kỹ thuật không có quyền đọc tổng hợp đánh giá nhân sự.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const departmentId = sp.get("department_id")?.trim() || null;

  const deptIds = auth.authorizedDepartmentIds();
  if (departmentId && deptIds !== null && !deptIds.includes(departmentId)) {
    return jsonError(403, "FORBIDDEN", "Không có quyền xem dữ liệu chất lượng ngoài khoa.", requestId);
  }

  const sem =
    (semesterId ? await prisma.semester.findUnique({ where: { id: semesterId } }) : null) ??
    (await prisma.semester.findFirst({ where: { isActive: true } })) ??
    (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));

  if (!sem) {
    return NextResponse.json({
      semester: null,
      kpis: {
        total_assessments: 0,
        finalized_count: 0,
        pending_review_count: 0,
        pending_approval_count: 0,
        not_submitted_count: 0,
        revision_requested_count: 0,
        open_surveys_count: 0,
        small_sample_surveys_count: 0,
        published_surveys_count: 0,
      },
      pending_tasks: [],
      status_breakdown: [],
      as_of: new Date().toISOString(),
    });
  }

  const isSelfOnly = auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER);
  const lecturerScopeFilter = isSelfOnly
    ? { lecturerId: auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000" }
    : departmentId
      ? { lecturer: { departmentId } }
      : deptIds !== null
        ? { lecturer: { departmentId: { in: deptIds.length > 0 ? deptIds : ["00000000-0000-0000-0000-000000000000"] } } }
        : {};

  const [assessments, campaigns] = await Promise.all([
    prisma.lecturerSelfAssessment.findMany({
      where: { semesterId: sem.id, ...lecturerScopeFilter },
      select: { id: true, status: true, ratingStatus: true },
    }),
    prisma.surveyCampaign.findMany({
      where: { semesterId: sem.id, ...lecturerScopeFilter },
      include: { aggregate: true },
    }),
  ]);

  const totalAssessments = assessments.length;
  const finalizedCount = assessments.filter((a) => a.status === "FINALIZED").length;
  const pendingReviewCount = assessments.filter((a) =>
    ["SUBMITTED", "UNDER_REVIEW"].includes(a.status)
  ).length;
  const pendingApprovalCount = assessments.filter((a) =>
    ["UNDER_REVIEW", "APPROVED", "REJECTED"].includes(a.status)
  ).length;
  const notSubmittedCount = assessments.filter((a) => a.status === "DRAFT").length;
  const revisionRequestedCount = assessments.filter((a) => a.status === "REVISION_REQUESTED").length;

  const openSurveysCount = campaigns.filter((c) => c.status === "OPEN").length;
  const smallSampleSurveysCount = campaigns.filter(
    (c) => !c.aggregate || c.aggregate.publishState === "WITHHELD_SMALL_SAMPLE"
  ).length;
  const publishedSurveysCount = campaigns.filter(
    (c) => c.aggregate?.publishState === "PUBLISHED"
  ).length;

  const statusCounts = new Map<string, number>();
  for (const a of assessments) {
    statusCounts.set(a.status, (statusCounts.get(a.status) ?? 0) + 1);
  }

  const pendingTasks: Array<{ id: string; title: string; count: number; target_tab: string; status_filter?: string }> = [];
  if (pendingReviewCount > 0) {
    pendingTasks.push({
      id: "eval-pending-review",
      title: "Hồ sơ đánh giá chờ trưởng bộ môn / lãnh đạo nhận xét",
      count: pendingReviewCount,
      target_tab: "evaluations",
      status_filter: "SUBMITTED",
    });
  }
  if (notSubmittedCount > 0) {
    pendingTasks.push({
      id: "eval-not-submitted",
      title: "Giảng viên chưa nộp tự đánh giá học kỳ",
      count: notSubmittedCount,
      target_tab: "evaluations",
      status_filter: "DRAFT",
    });
  }
  if (smallSampleSurveysCount > 0) {
    pendingTasks.push({
      id: "survey-small-sample",
      title: "Đợt khảo sát chưa đạt ngưỡng mẫu tối thiểu (WITHHELD_SMALL_SAMPLE)",
      count: smallSampleSurveysCount,
      target_tab: "surveys",
    });
  }

  return NextResponse.json({
    semester: { id: sem.id, code: sem.code, name: sem.name },
    kpis: {
      total_assessments: totalAssessments,
      finalized_count: finalizedCount,
      pending_review_count: pendingReviewCount,
      pending_approval_count: pendingApprovalCount,
      not_submitted_count: notSubmittedCount,
      revision_requested_count: revisionRequestedCount,
      open_surveys_count: openSurveysCount,
      small_sample_surveys_count: smallSampleSurveysCount,
      published_surveys_count: publishedSurveysCount,
    },
    pending_tasks: pendingTasks,
    status_breakdown: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    as_of: new Date().toISOString(),
  });
}
