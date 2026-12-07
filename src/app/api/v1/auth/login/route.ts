import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getAccessTokenTtlSeconds,
  jsonError,
  recordAuditLog,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
  signAccessToken,
  verifyPassword,
} from "@/lib/auth";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  getClientIp,
  makeLoginRateKey,
  recordLoginFailure,
} from "@/lib/rate-limit";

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

  const clientIp = getClientIp(req);
  const rateKey = makeLoginRateKey(parsed.data.username, clientIp);
  const limitStatus = checkLoginRateLimit(rateKey);
  if (!limitStatus.allowed) {
    const res = jsonError(
      429,
      "RATE_LIMITED",
      "Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau.",
      requestId,
      { retry_after_seconds: limitStatus.retryAfterSeconds }
    );
    res.headers.set("Retry-After", String(limitStatus.retryAfterSeconds));
    return res;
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
    recordLoginFailure(rateKey);
    await recordAuditLog({
      actorId: user?.id ?? null,
      action: "AUTH_LOGIN_FAILED",
      entityType: "user",
      entityId: user?.id ?? parsed.data.username,
      scope: "AUTH",
      redactedAfter: {
        username: parsed.data.username,
        reason: !user ? "USER_NOT_FOUND" : !user.isActive ? "ACCOUNT_DISABLED" : "BAD_PASSWORD",
      },
      requestId,
    });
    return jsonError(401, "INVALID_CREDENTIALS", "Tên đăng nhập hoặc mật khẩu không đúng.", requestId);
  }

  clearLoginFailures(rateKey);

  const roles = Array.from(new Set(user.scopes.map((s) => s.role.code))).sort();
  const ttl = getAccessTokenTtlSeconds();
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ttl * 1000);

  await prisma.userSession.create({
    data: {
      jti,
      userId: user.id,
      expiresAt,
      ipAddress: clientIp.slice(0, 64),
      userAgent: (req.headers.get("user-agent") ?? "").slice(0, 255) || null,
    },
  });

  const token = await signAccessToken(user.id, roles, jti, ttl);

  await recordAuditLog({
    actorId: user.id,
    action: "AUTH_LOGIN",
    entityType: "user",
    entityId: user.id,
    scope: "AUTH",
    redactedAfter: { username: user.username, jti },
    requestId,
  });

  const response = NextResponse.json({
    access_token: token,
    token_type: "bearer",
    expires_in: ttl,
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
    secure: shouldUseSecureCookie(req),
    maxAge: ttl,
  });

  return response;
}
