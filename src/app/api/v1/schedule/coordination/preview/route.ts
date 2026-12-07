import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import {
  coordinationRequestSchema,
  previewCoordinationImpact,
} from "@/services/schedule/coordination-service";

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
      RoleCode.DEPT_HEAD,
      RoleCode.ACADEMIC_STAFF,
    ])
  ) {
    return jsonError(
      403,
      "FORBIDDEN",
      "Bạn không có quyền xem trước tác động điều phối.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu không đúng định dạng JSON.", requestId);
  }

  const parsed = coordinationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      422,
      "VALIDATION_ERROR",
      "Tham số xem trước điều phối không hợp lệ.",
      requestId,
      parsed.error.flatten()
    );
  }

  const res = await previewCoordinationImpact({
    auth,
    input: parsed.data,
  });

  if ("code" in res && typeof res.code === "string") {
    return jsonError(res.status, res.code, res.message, requestId);
  }

  return NextResponse.json(res.preview);
}
