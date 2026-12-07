import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  extractTokenFromRequest,
  jsonError,
  recordAuditLog,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookie,
  verifyAccessToken,
  verifyCsrfOrigin,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }

  const { token } = extractTokenFromRequest(req);
  if (token) {
    const verified = await verifyAccessToken(token);
    if (verified) {
      await prisma.userSession.updateMany({
        where: { jti: verified.jti, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await recordAuditLog({
        actorId: verified.sub,
        action: "AUTH_LOGOUT",
        entityType: "user_session",
        entityId: verified.jti,
        scope: "AUTH",
        requestId,
      });
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: shouldUseSecureCookie(req),
    maxAge: 0,
  });
  return response;
}
