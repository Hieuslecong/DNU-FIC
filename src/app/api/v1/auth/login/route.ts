import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  jsonError,
  recordAuditLog,
  SESSION_COOKIE_NAME,
  signAccessToken,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu đăng nhập không hợp lệ.", requestId, parsed.error.flatten());
  }

  const user = await prisma.user.findUnique({
    where: { username: parsed.data.username },
    include: {
      scopes: {
        include: {
          role: true,
          department: true,
        },
      },
    },
  });

  if (!user || !user.isActive || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return jsonError(401, "INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không đúng.", requestId);
  }

  const roles = Array.from(new Set(user.scopes.map((s) => s.role.code))).sort();
  const token = await signAccessToken(user.id, roles);

  await recordAuditLog({
    actorId: user.id,
    action: "AUTH_LOGIN",
    entityType: "user",
    entityId: user.id,
    scope: "AUTH",
    redactedAfter: { username: user.username },
    requestId,
  });

  const response = NextResponse.json({
    access_token: token,
    token_type: "bearer",
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      full_name: user.fullName,
      is_synthetic: user.isSynthetic,
      lecturer_id: user.lecturerId,
      roles,
      scopes: user.scopes.map((s) => ({
        role_code: s.role.code,
        role_name: s.role.name,
        scope_type: s.scopeType,
        department_id: s.departmentId,
        department_code: s.department?.code ?? null,
        unit_id: s.unitId,
      })),
    },
  });

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? "28800"),
  });

  return response;
}
