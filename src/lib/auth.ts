import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "dnu_fic_session";

export const RoleCode = {
  TECH_ADMIN: "TECH_ADMIN",
  FACULTY_LEAD: "FACULTY_LEAD",
  DEPT_HEAD: "DEPT_HEAD",
  ACADEMIC_STAFF: "ACADEMIC_STAFF",
  LECTURER: "LECTURER",
  QA_OFFICER: "QA_OFFICER",
  AUDITOR: "AUDITOR",
} as const;

export const ScopeType = {
  ALL: "ALL",
  DEPARTMENT: "DEPARTMENT",
  UNIT: "UNIT",
  SELF: "SELF",
} as const;

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET ?? "dev-only-insecure-secret-key-do-not-use-in-prod-8f4b2a9e";
  return new TextEncoder().encode(secret);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function signAccessToken(userId: string, roles: string[]): Promise<string> {
  const ttl = Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? "28800");
  return new SignJWT({ sub: userId, roles })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(getSecretKey());
}

export async function verifyAccessToken(token: string): Promise<{ sub: string; roles: string[] } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (typeof payload.sub !== "string") return null;
    const roles = Array.isArray(payload.roles) ? payload.roles.map(String) : [];
    return { sub: payload.sub, roles };
  } catch {
    return null;
  }
}

export interface AuthContext {
  user: {
    id: string;
    username: string;
    email: string;
    fullName: string;
    isSynthetic: boolean;
    lecturerId: string | null;
  };
  roles: Set<string>;
  scopes: {
    roleCode: string;
    roleName: string;
    scopeType: string;
    departmentId: string | null;
    departmentCode: string | null;
    unitId: string | null;
  }[];
  hasAnyRole: (allowed: string[]) => boolean;
  authorizedDepartmentIds: () => string[] | null;
}

export async function getAuthContext(req?: NextRequest): Promise<AuthContext | null> {
  let token: string | undefined;
  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else {
      token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  if (!token) return null;
  const verified = await verifyAccessToken(token);
  if (!verified) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: verified.sub },
    include: {
      scopes: {
        include: {
          role: true,
          department: true,
        },
      },
    },
  });

  if (!dbUser || !dbUser.isActive) return null;

  const scopes = dbUser.scopes.map((s) => ({
    roleCode: s.role.code,
    roleName: s.role.name,
    scopeType: s.scopeType,
    departmentId: s.departmentId,
    departmentCode: s.department?.code ?? null,
    unitId: s.unitId,
  }));
  const roles = new Set(scopes.map((s) => s.roleCode));

  return {
    user: {
      id: dbUser.id,
      username: dbUser.username,
      email: dbUser.email,
      fullName: dbUser.fullName,
      isSynthetic: dbUser.isSynthetic,
      lecturerId: dbUser.lecturerId,
    },
    roles,
    scopes,
    hasAnyRole(allowed: string[]) {
      return allowed.some((r) => roles.has(r));
    },
    authorizedDepartmentIds() {
      if (scopes.some((s) => s.scopeType === ScopeType.ALL)) return null;
      return scopes.map((s) => s.departmentId).filter((id): id is string => Boolean(id));
    },
  };
}

export async function recordAuditLog(params: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  scope: string;
  redactedBefore?: Record<string, unknown> | null;
  redactedAfter?: Record<string, unknown> | null;
  requestId: string;
}): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId: params.actorId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      scope: params.scope,
      redactedBefore: (params.redactedBefore ?? undefined) as object | undefined,
      redactedAfter: (params.redactedAfter ?? undefined) as object | undefined,
      requestId: params.requestId,
    },
  });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  requestId: string,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    {
      code,
      message,
      details: details ?? null,
      request_id: requestId,
    },
    { status }
  );
}
