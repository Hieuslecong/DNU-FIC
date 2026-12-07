import crypto from "crypto";
import { AuthContext, RoleCode } from "@/lib/auth";

const SAFE_URL_PROTOCOLS = new Set(["http:", "https:"]);

/**
 * Neutralizes HTML/XSS payloads in free-text fields, reviews, and evidence descriptions.
 */
export function sanitizePlainText(input: string, maxLength = 4000): string {
  const withoutScripts = input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/javascript:/gi, "")
    .replace(/vbscript:/gi, "")
    .replace(/on\w+\s*=/gi, "");
  return withoutScripts.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLength);
}

/**
 * Validates external or relative evidence URLs and strips dangerous schemes.
 */
export function validateSafeReferenceUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.slice(0, 512);
  }
  try {
    const parsed = new URL(trimmed);
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.toString().slice(0, 512);
  } catch {
    return null;
  }
}

export function hashSensitiveIdentifier(raw: string): string {
  const pepper = process.env.AUTH_SECRET ?? "dnu-fic-default-pepper";
  return crypto
    .createHmac("sha256", pepper)
    .update(raw.normalize("NFC").trim().toUpperCase())
    .digest("hex");
}

export function hashSurveyToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function generateRawSurveyToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/**
 * TECH_ADMIN without explicit HR/leadership/QA role cannot read HR review commentary
 * or raw survey feedback payloads.
 */
export function hasHrQualityReadPrivilege(auth: AuthContext): boolean {
  return auth.hasAnyRole([
    RoleCode.FACULTY_LEAD,
    RoleCode.DEPT_HEAD,
    RoleCode.QA_OFFICER,
    RoleCode.AUDITOR,
    RoleCode.LECTURER,
    RoleCode.ACADEMIC_STAFF,
  ]);
}

export function canAccessLecturerQualityRecord(
  auth: AuthContext,
  targetLecturerId: string,
  targetDepartmentId: string | null
): boolean {
  if (!hasHrQualityReadPrivilege(auth)) {
    return false;
  }
  const deptIds = auth.authorizedDepartmentIds();
  if (deptIds === null) {
    if (auth.roles.size === 1 && auth.roles.has(RoleCode.LECTURER)) {
      return auth.user.lecturerId === targetLecturerId;
    }
    return true;
  }
  if (auth.user.lecturerId === targetLecturerId) {
    return true;
  }
  return Boolean(targetDepartmentId && deptIds.includes(targetDepartmentId));
}

export function canManageDepartmentQuality(
  auth: AuthContext,
  targetDepartmentId: string | null,
  allowedRoles: string[]
): boolean {
  if (!auth.hasAnyRole(allowedRoles)) {
    return false;
  }
  const deptIds = auth.authorizedDepartmentIds();
  if (deptIds === null) {
    return true;
  }
  return Boolean(targetDepartmentId && deptIds.includes(targetDepartmentId));
}
