import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSurveyFormSchema } from "@/services/quality/survey-service";
import { hasHrQualityReadPrivilege } from "@/services/quality/security-sanitizer";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!hasHrQualityReadPrivilege(auth)) {
    return jsonError(403, "FORBIDDEN", "Không có quyền xem bộ câu hỏi khảo sát.", requestId);
  }

  const forms = await prisma.surveyFormVersion.findMany({
    include: {
      questions: { orderBy: { sortOrder: "asc" } },
      creator: { select: { fullName: true } },
    },
    orderBy: [{ createdAt: "desc" }, { versionNo: "desc" }],
    take: 50,
  });

  return NextResponse.json(
    forms.map((f) => ({
      id: f.id,
      name: f.name,
      version_no: f.versionNo,
      status: f.status,
      is_official: f.isOfficial,
      is_synthetic: f.isSynthetic,
      source_document: f.sourceDocument,
      created_by: f.creator?.fullName ?? null,
      questions: f.questions.map((q) => ({
        id: q.id,
        code: q.code,
        group_code: q.groupCode,
        prompt: q.prompt,
        question_type: q.questionType,
        options: q.optionsJson,
        is_required: q.isRequired,
      })),
    }))
  );
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.QA_OFFICER, RoleCode.FACULTY_LEAD, RoleCode.TECH_ADMIN])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền tạo bộ câu hỏi khảo sát.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = createSurveyFormSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Cấu hình bộ câu hỏi khảo sát không hợp lệ.", requestId, parsed.error.flatten());
  }

  const d = parsed.data;
  const maxExisting = await prisma.surveyFormVersion.aggregate({
    where: { name: d.name },
    _max: { versionNo: true },
  });

  const created = await prisma.surveyFormVersion.create({
    data: {
      name: d.name,
      versionNo: (maxExisting._max.versionNo ?? 0) + 1,
      status: "DRAFT",
      isOfficial: d.is_official,
      isSynthetic: d.is_synthetic,
      sourceDocument: d.source_document ?? null,
      createdById: auth.user.id,
      questions: {
        create: d.questions.map((q, idx) => ({
          code: q.code,
          groupCode: q.group_code,
          prompt: q.prompt,
          questionType: q.question_type,
          optionsJson: q.options,
          isRequired: q.is_required,
          sortOrder: idx + 1,
        })),
      },
    },
    include: { questions: { orderBy: { sortOrder: "asc" } } },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SURVEY_FORM_CREATED",
    entityType: "SurveyFormVersion",
    entityId: created.id,
    scope: d.is_official ? "OFFICIAL" : "SYNTHETIC_OR_DRAFT",
    redactedAfter: { name: created.name, versionNo: created.versionNo, questionCount: created.questions.length },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      name: created.name,
      version_no: created.versionNo,
      status: created.status,
      questions: created.questions.map((q) => ({ id: q.id, code: q.code, group_code: q.groupCode, question_type: q.questionType })),
    },
    { status: 201 }
  );
}
