import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getAccessTokenTtlSeconds,
  jsonError,
  recordAuditLog,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
  signAccessToken,
} from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";
import { verifyAndConsumeSsoToken } from "@/lib/sso";

function resolveBaseOrigin(req: NextRequest): string {
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? req.headers.get("host")?.trim();
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const secret = process.env.SSO_SHARED_SECRET?.trim();
  if (!secret) {
    return jsonError(503, "SSO_NOT_CONFIGURED", "Chưa cấu hình SSO_SHARED_SECRET trên hệ thống.", requestId);
  }

  const baseOrigin = resolveBaseOrigin(req);
  const redirectLogin = (errorCode: string) =>
    NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(errorCode)}`, baseOrigin), 302);

  const rawToken = req.nextUrl.searchParams.get("token")?.trim();
  const allowedIssuer = process.env.SSO_ALLOWED_ISSUER?.trim() || "aiotserver.fitdnu.id.vn";
  const verified = verifyAndConsumeSsoToken({
    token: rawToken,
    secret,
    allowedIssuer,
    expectedAudience: "dnu-fic",
  });

  if (!verified.ok) {
    await recordAuditLog({
      actorId: null,
      action: "AUTH_SSO_FAILED",
      entityType: "user",
      entityId: "sso_token",
      scope: "AUTH",
      redactedAfter: { reason: verified.code },
      requestId,
    });
    return redirectLogin("sso_invalid");
  }

  const user = await prisma.user.findUnique({
    where: { username: verified.payload.sub },
    include: {
      scopes: {
        include: {
          role: true,
          department: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    await recordAuditLog({
      actorId: user?.id ?? null,
      action: "AUTH_SSO_FAILED",
      entityType: "user",
      entityId: user?.id ?? verified.payload.sub,
      scope: "AUTH",
      redactedAfter: {
        username: verified.payload.sub,
        reason: !user ? "USER_NOT_FOUND" : "ACCOUNT_DISABLED",
      },
      requestId,
    });
    return redirectLogin("sso_user_not_found");
  }

  const clientIp = getClientIp(req);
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

  const accessToken = await signAccessToken(user.id, roles, jti, ttl);

  await recordAuditLog({
    actorId: user.id,
    action: "AUTH_SSO_LOGIN",
    entityType: "user",
    entityId: user.id,
    scope: "AUTH",
    redactedAfter: {
      username: user.username,
      iss: verified.payload.iss,
      sso_jti: verified.payload.jti,
      session_jti: jti,
    },
    requestId,
  });

  const response = NextResponse.redirect(new URL("/dashboard", baseOrigin), 302);
  response.cookies.set(SESSION_COOKIE_NAME, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: shouldUseSecureCookie(req),
    maxAge: ttl,
  });
  return response;
}
