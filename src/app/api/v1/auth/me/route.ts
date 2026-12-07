import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  return NextResponse.json({
    id: auth.user.id,
    username: auth.user.username,
    email: auth.user.email,
    full_name: auth.user.fullName,
    is_synthetic: auth.user.isSynthetic,
    lecturer_id: auth.user.lecturerId,
    roles: Array.from(auth.roles).sort(),
    scopes: auth.scopes.map((s) => ({
      role_code: s.roleCode,
      role_name: s.roleName,
      scope_type: s.scopeType,
      department_id: s.departmentId,
      department_code: s.departmentCode,
      unit_id: s.unitId,
    })),
  });
}
