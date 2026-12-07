import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.AUDITOR])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền đọc nhật ký kiểm toán.", requestId);
  }

  const limit = Math.min(200, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? "50") || 50));
  const rows = await prisma.auditLog.findMany({
    orderBy: { occurredAt: "desc" },
    take: limit,
  });

  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      actor_id: r.actorId,
      action: r.action,
      entity_type: r.entityType,
      entity_id: r.entityId,
      scope: r.scope,
      redacted_before: r.redactedBefore,
      redacted_after: r.redactedAfter,
      request_id: r.requestId,
      occurred_at: r.occurredAt.toISOString(),
    }))
  );
}
