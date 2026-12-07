import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createCriteriaSchema } from "@/services/quality/evaluation-service";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const rows = await prisma.evaluationCriteriaVersion.findMany({
    include: {
      creator: { select: { fullName: true } },
      approver: { select: { fullName: true } },
    },
    orderBy: [{ createdAt: "desc" }, { versionNo: "desc" }],
    take: 50,
  });

  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      version_no: r.versionNo,
      status: r.status,
      is_official: r.isOfficial,
      is_synthetic: r.isSynthetic,
      config: r.configJson,
      source_document: r.sourceDocument,
      effective_from: r.effectiveFrom?.toISOString().slice(0, 10) ?? null,
      effective_to: r.effectiveTo?.toISOString().slice(0, 10) ?? null,
      created_by: r.creator?.fullName ?? null,
      approved_by: r.approver?.fullName ?? null,
      approved_at: r.approvedAt?.toISOString() ?? null,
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
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.QA_OFFICER])) {
    return jsonError(403, "FORBIDDEN", "Không có quyền tạo bộ tiêu chí đánh giá.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = createCriteriaSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Cấu hình bộ tiêu chí không hợp lệ.", requestId, parsed.error.flatten());
  }

  const d = parsed.data;
  const maxExisting = await prisma.evaluationCriteriaVersion.aggregate({
    where: { name: d.name },
    _max: { versionNo: true },
  });

  const created = await prisma.evaluationCriteriaVersion.create({
    data: {
      name: d.name,
      versionNo: (maxExisting._max.versionNo ?? 0) + 1,
      status: "DRAFT",
      isOfficial: d.is_official,
      isSynthetic: d.is_synthetic,
      configJson: d.config,
      sourceDocument: d.source_document,
      effectiveFrom: new Date(`${d.effective_from}T00:00:00Z`),
      effectiveTo: d.effective_to ? new Date(`${d.effective_to}T00:00:00Z`) : null,
      createdById: auth.user.id,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_CRITERIA_DRAFT_CREATED",
    entityType: "EvaluationCriteriaVersion",
    entityId: created.id,
    scope: d.is_official ? "OFFICIAL" : "SYNTHETIC_OR_DRAFT",
    redactedAfter: { name: created.name, versionNo: created.versionNo, status: created.status },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      name: created.name,
      version_no: created.versionNo,
      status: created.status,
      is_official: created.isOfficial,
    },
    { status: 201 }
  );
}
