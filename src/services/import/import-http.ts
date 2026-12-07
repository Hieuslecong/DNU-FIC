import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthContext, getAuthContext, jsonError, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { ImportValidationError } from "@/services/import/excel-parser";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const IMPORT_VIEW_ROLES = [
  RoleCode.TECH_ADMIN,
  RoleCode.FACULTY_LEAD,
  RoleCode.ACADEMIC_STAFF,
  RoleCode.DEPT_HEAD,
  RoleCode.AUDITOR,
];

export const IMPORT_WRITE_ROLES = [
  RoleCode.TECH_ADMIN,
  RoleCode.FACULTY_LEAD,
  RoleCode.ACADEMIC_STAFF,
  RoleCode.DEPT_HEAD,
];

export async function authorizeImportRequest(
  req: NextRequest,
  options: { mutating: boolean; allowedRoles: string[] }
): Promise<{ auth: AuthContext; requestId: string } | NextResponse> {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (options.mutating && !verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }

  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  if (!auth.hasAnyRole(options.allowedRoles)) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền truy cập chức năng nhập thời khóa biểu.", requestId);
  }

  return { auth, requestId };
}

export function handleImportError(err: unknown, requestId: string): NextResponse {
  if (err instanceof ImportValidationError) {
    return jsonError(err.statusCode, err.code, err.message, requestId, err.details);
  }
  const msg = err instanceof Error ? err.message : "Lỗi hệ thống khi xử lý import.";
  return jsonError(500, "INTERNAL_ERROR", msg, requestId);
}
