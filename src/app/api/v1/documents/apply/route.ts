import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { detectCnttDocumentFromBuffer } from "@/lib/documents/cntt-detector";
import { applyCnttPdfSurveyToDb, applyCnttXlsxToDb } from "@/lib/documents/cntt-apply";

const MAX_DOCUMENT_BYTES = 30 * 1024 * 1024; // 30 MB

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }

  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  if (
    !auth.hasAnyRole([
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.QA_OFFICER,
      RoleCode.ACADEMIC_STAFF,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền áp dụng tài liệu Khoa CNTT.", requestId);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError(400, "INVALID_FORM_DATA", "Yêu cầu multipart/form-data hợp lệ.", requestId);
  }

  const file = formData.get("file");
  const semesterId = String(formData.get("semester_id") ?? "").trim() || null;

  if (!(file instanceof File)) {
    return jsonError(422, "VALIDATION_ERROR", "Vui lòng chọn file .pdf hoặc .xlsx.", requestId);
  }
  if (file.size === 0 || file.size > MAX_DOCUMENT_BYTES) {
    return jsonError(413, "FILE_TOO_LARGE", "Kích thước file phải từ 1B đến 30 MB.", requestId);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const detection = await detectCnttDocumentFromBuffer(buffer, file.name);

  if (!detection.is_cntt_document) {
    return jsonError(422, detection.code, detection.reason, requestId, {
      detected_departments: detection.detected_departments ?? [],
    });
  }

  const result =
    detection.kind === "PDF_SURVEY_REPORT"
      ? await applyCnttPdfSurveyToDb(prisma, detection, {
          semesterId,
          actorId: auth.user.id,
        })
      : await applyCnttXlsxToDb(prisma, detection, {
          semesterId,
          actorId: auth.user.id,
        });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "DOCUMENT_CNTT_APPLIED",
    entityType: "DocumentUpload",
    entityId: fileHash,
    scope: "CNTT",
    redactedAfter: {
      file_name: file.name,
      kind: detection.kind,
      ...result,
    },
    requestId,
  });

  return NextResponse.json({
    ok: true,
    kind: detection.kind,
    result,
  });
}
