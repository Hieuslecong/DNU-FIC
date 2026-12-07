import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const PII_KEY_PATTERN = /(phone|email|cccd|cmnd|identity|bank|account_no|password|token|secret)/i;

function scrubAuditPayload(obj: unknown): unknown {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(scrubAuditPayload);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (PII_KEY_PATTERN.test(k)) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = scrubAuditPayload(v);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.AUDITOR])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền đọc nhật ký kiểm toán.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const limit = Math.min(200, Math.max(1, Number(sp.get("limit") ?? "50") || 50));
  const from = sp.get("from")?.trim() || null;
  const to = sp.get("to")?.trim() || null;
  const actorId = sp.get("actor_id")?.trim() || null;
  const action = sp.get("action")?.trim() || null;
  const entityType = sp.get("entity_type")?.trim() || null;
  const scope = sp.get("scope")?.trim() || null;
  const batchId = sp.get("batch_id")?.trim() || null;
  const q = sp.get("q")?.trim() || null;

  const where: Prisma.AuditLogWhereInput = {};

  if (from || to) {
    where.occurredAt = {};
    if (from) {
      const fromDate = new Date(from.length === 10 ? `${from}T00:00:00.000Z` : from);
      if (!Number.isNaN(fromDate.getTime())) where.occurredAt.gte = fromDate;
    }
    if (to) {
      const toDate = new Date(to.length === 10 ? `${to}T23:59:59.999Z` : to);
      if (!Number.isNaN(toDate.getTime())) where.occurredAt.lte = toDate;
    }
  }

  if (actorId) where.actorId = actorId;
  if (action) where.action = { contains: action, mode: "insensitive" };
  if (entityType) where.entityType = { contains: entityType, mode: "insensitive" };
  if (scope) where.scope = { contains: scope, mode: "insensitive" };
  if (batchId) where.entityId = batchId;

  if (q) {
    where.OR = [
      { action: { contains: q, mode: "insensitive" } },
      { entityType: { contains: q, mode: "insensitive" } },
      { entityId: { contains: q, mode: "insensitive" } },
      { scope: { contains: q, mode: "insensitive" } },
      { requestId: { contains: q, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.auditLog.findMany({
    where,
    include: {
      actor: { select: { username: true, fullName: true } },
    },
    orderBy: { occurredAt: "desc" },
    take: limit,
  });

  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      actor_id: r.actorId,
      actor_name: r.actor ? `${r.actor.fullName} (${r.actor.username})` : null,
      action: r.action,
      entity_type: r.entityType,
      entity_id: r.entityId,
      scope: r.scope,
      redacted_before: scrubAuditPayload(r.redactedBefore),
      redacted_after: scrubAuditPayload(r.redactedAfter),
      request_id: r.requestId,
      occurred_at: r.occurredAt.toISOString(),
    }))
  );
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  return jsonError(405, "AUDIT_LOG_IMMUTABLE", "Nhật ký audit chỉ được ghi bổ sung nội bộ (append-only).", requestId);
}

export async function PUT(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  return jsonError(405, "AUDIT_LOG_IMMUTABLE", "Không được sửa nhật ký audit.", requestId);
}

export async function PATCH(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  return jsonError(405, "AUDIT_LOG_IMMUTABLE", "Không được sửa nhật ký audit.", requestId);
}

export async function DELETE(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  return jsonError(405, "AUDIT_LOG_IMMUTABLE", "Không được xóa nhật ký audit.", requestId);
}
