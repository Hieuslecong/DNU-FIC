import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessLecturerQualityRecord,
  sanitizePlainText,
  validateSafeReferenceUrl,
} from "@/services/quality/security-sanitizer";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
]);

const evidenceSchema = z.object({
  title: z.string().trim().min(2).max(200),
  category: z.enum(["TEACHING", "RESEARCH", "SUPERVISION", "CURRICULUM", "OTHER"]).default("TEACHING"),
  reference_url: z.string().trim().max(512).nullable().optional(),
  file_name: z.string().trim().max(255).nullable().optional(),
  mime_type: z.string().trim().max(120).nullable().optional(),
  file_size_bytes: z.number().int().min(1).max(25 * 1024 * 1024).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "CSRF mismatch.", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "JSON không hợp lệ.", requestId);
  }

  const parsed = evidenceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Thông tin minh chứng không hợp lệ.", requestId, parsed.error.flatten());
  }

  const d = parsed.data;
  if (d.mime_type && !ALLOWED_MIME_TYPES.has(d.mime_type)) {
    return jsonError(422, "UNSUPPORTED_MIME_TYPE", "Định dạng tài liệu minh chứng không được phép.", requestId);
  }

  let safeUrl: string | null = null;
  if (d.reference_url) {
    safeUrl = validateSafeReferenceUrl(d.reference_url);
    if (!safeUrl) {
      return jsonError(422, "UNSAFE_URL", "URL minh chứng không hợp lệ hoặc sử dụng giao thức không an toàn.", requestId);
    }
  }

  const assessment = await prisma.lecturerSelfAssessment.findUnique({
    where: { id },
    include: { lecturer: true },
  });
  if (!assessment) {
    return jsonError(404, "ASSESSMENT_NOT_FOUND", "Không tìm thấy hồ sơ đánh giá.", requestId);
  }
  if (assessment.status === "FINALIZED") {
    return jsonError(409, "ASSESSMENT_FINALIZED", "Hồ sơ đã FINALIZED không thể bổ sung minh chứng.", requestId);
  }

  const isOwner = Boolean(auth.user.lecturerId && auth.user.lecturerId === assessment.lecturerId);
  const canManage =
    auth.hasAnyRole([RoleCode.FACULTY_LEAD, RoleCode.DEPT_HEAD, RoleCode.ACADEMIC_STAFF]) &&
    canAccessLecturerQualityRecord(auth, assessment.lecturerId, assessment.lecturer.departmentId);

  if (!isOwner && !canManage) {
    return jsonError(403, "FORBIDDEN", "Không có quyền đính kèm minh chứng cho hồ sơ này.", requestId);
  }

  const created = await prisma.evaluationEvidence.create({
    data: {
      selfAssessmentId: id,
      uploadedById: auth.user.id,
      title: sanitizePlainText(d.title, 200),
      category: d.category,
      referenceUrl: safeUrl,
      fileName: d.file_name ? sanitizePlainText(d.file_name, 255) : null,
      mimeType: d.mime_type ?? null,
      fileSizeBytes: d.file_size_bytes ?? null,
      notes: d.notes ? sanitizePlainText(d.notes, 1000) : null,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "EVALUATION_EVIDENCE_ADDED",
    entityType: "EvaluationEvidence",
    entityId: created.id,
    scope: assessment.lecturer.departmentId ?? "ALL",
    redactedAfter: { selfAssessmentId: id, title: created.title, category: created.category },
    requestId,
  });

  return NextResponse.json(
    {
      id: created.id,
      title: created.title,
      category: created.category,
      reference_url: created.referenceUrl,
    },
    { status: 201 }
  );
}
