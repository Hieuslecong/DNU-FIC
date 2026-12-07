import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import {
  applyCoordinationRequest,
  coordinationRequestSchema,
  listCoordinationRequests,
} from "@/services/schedule/coordination-service";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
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
      RoleCode.AUDITOR,
      RoleCode.LECTURER,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xem lịch sử điều phối.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const limitRaw = sp.get("limit");
  const limit = limitRaw ? Number(limitRaw) : 30;
  let lecturerIdFilter = sp.get("lecturer_id")?.trim() || null;

  if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER)) {
    if (lecturerIdFilter && lecturerIdFilter !== auth.user.lecturerId) {
      return jsonError(403, "FORBIDDEN_SCOPE", "Chỉ được xem điều phối lịch của chính mình.", requestId);
    }
    lecturerIdFilter = auth.user.lecturerId ?? "00000000-0000-0000-0000-000000000000";
  }

  const items = await listCoordinationRequests({
    auth,
    semesterId: sp.get("semester_id")?.trim() || null,
    assignmentId: sp.get("assignment_id")?.trim() || null,
    lecturerId: lecturerIdFilter,
    limit: Number.isFinite(limit) ? limit : 30,
  });

  return NextResponse.json({
    items,
    sync_notice: "Mọi điều phối lịch nội bộ mang trạng thái INTERNAL_ONLY_UNSYNCED.",
  });
}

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
      "Vai trò hiện tại không có quyền thực hiện điều phối giảng dạy.",
      requestId
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu gửi lên không đúng định dạng JSON.", requestId);
  }

  const parsed = coordinationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      422,
      "VALIDATION_ERROR",
      "Thông tin yêu cầu điều phối không hợp lệ.",
      requestId,
      parsed.error.flatten()
    );
  }

  const res = await applyCoordinationRequest({
    auth,
    input: parsed.data,
    requestId,
  });

  if ("code" in res && typeof res.code === "string") {
    return jsonError(res.status, res.code, res.message, requestId);
  }

  if (!("coordination" in res)) {
    return jsonError(500, "INTERNAL_ERROR", "Không thể xử lý kết quả điều phối.", requestId);
  }

  return NextResponse.json(
    {
      coordination: res.coordination,
      preview: "preview" in res ? res.preview : null,
    },
    { status: res.status }
  );
}
