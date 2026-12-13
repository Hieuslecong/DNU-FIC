import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { detectCnttDocumentFromBuffer } from "@/lib/documents/cntt-detector";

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
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền nhận diện và cập nhật tài liệu Khoa CNTT.", requestId);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError(400, "INVALID_FORM_DATA", "Yêu cầu multipart/form-data hợp lệ.", requestId);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError(422, "VALIDATION_ERROR", "Vui lòng chọn file .pdf hoặc .xlsx.", requestId);
  }
  if (file.size === 0) {
    return jsonError(422, "EMPTY_FILE", "File tải lên không có dữ liệu.", requestId);
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return jsonError(413, "FILE_TOO_LARGE", "Kích thước tài liệu tối đa 30 MB.", requestId);
  }

  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".pdf") && !lower.endsWith(".xlsx")) {
    return jsonError(422, "UNSUPPORTED_FORMAT", "Chỉ hỗ trợ định dạng tài liệu .pdf hoặc .xlsx.", requestId);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
  const detection = await detectCnttDocumentFromBuffer(buffer, file.name);

  // Strip full row array from preview response for XLSX to keep payload concise
  const previewResponse =
    detection.is_cntt_document && detection.kind === "XLSX_TKB" ||
    (detection.is_cntt_document && detection.kind === "XLSX_FACULTY_M1")
      ? { ...detection, all_cntt_rows: undefined }
      : detection;

  await recordAuditLog({
    actorId: auth.user.id,
    action: "DOCUMENT_CNTT_DETECTED",
    entityType: "DocumentUpload",
    entityId: fileHash,
    scope: "CNTT",
    redactedAfter: {
      file_name: file.name,
      file_size: file.size,
      is_cntt_document: detection.is_cntt_document,
      kind: detection.is_cntt_document ? detection.kind : detection.code,
    },
    requestId,
  });

  return NextResponse.json({ detection: previewResponse, file_hash: fileHash });
}
