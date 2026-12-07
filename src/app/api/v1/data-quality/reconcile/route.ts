import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import {
  executeIdentityReconciliation,
  reconcileActionSchema,
} from "@/services/quality/data-quality-service";

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(
      403,
      "CSRF_ORIGIN_MISMATCH",
      "Yêu cầu không hợp lệ về nguồn gốc (CSRF).",
      requestId
    );
  }

  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  if (
    !auth.hasAnyRole([
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.ACADEMIC_STAFF,
    ])
  ) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Chỉ TECH_ADMIN, FACULTY_LEAD hoặc ACADEMIC_STAFF mới được thực hiện đối soát danh tính.",
      requestId
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu gửi lên không đúng định dạng JSON.", requestId);
  }

  const parsed = reconcileActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonError(
      422,
      "VALIDATION_ERROR",
      "Tham số đối soát danh tính không hợp lệ.",
      requestId,
      parsed.error.flatten()
    );
  }

  const res = await executeIdentityReconciliation({
    auth,
    input: parsed.data,
    requestId,
  });

  if ("code" in res && typeof res.code === "string") {
    return jsonError(res.status, res.code, res.message, requestId);
  }

  return NextResponse.json(res.record, { status: res.status });
}
