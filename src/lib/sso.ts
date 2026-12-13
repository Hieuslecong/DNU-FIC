import crypto from "crypto";

export interface SsoTokenPayload {
  sub: string;
  iss: string;
  aud: string;
  jti: string;
  iat: number;
  exp: number;
}

export type SsoVerifyErrorCode =
  | "MISSING_SECRET"
  | "MISSING_TOKEN"
  | "MALFORMED_TOKEN"
  | "INVALID_SIGNATURE"
  | "INVALID_CLAIMS"
  | "INVALID_ISSUER"
  | "INVALID_AUDIENCE"
  | "EXPIRED_TOKEN"
  | "REPLAYED_TOKEN";

export type SsoVerifyResult =
  | { ok: true; payload: SsoTokenPayload }
  | { ok: false; code: SsoVerifyErrorCode; message: string };

const DEFAULT_ISSUER = "aiotserver.fitdnu.id.vn";
const DEFAULT_AUDIENCE = "dnu-fic";
const MAX_CLOCK_SKEW_SECONDS = 30;
const MAX_TOKEN_LIFETIME_SECONDS = 120;
const MAX_CACHE_ENTRIES = 10_000;

// Bounded in-memory cache of consumed single-use JTIs (jti -> exp epoch seconds).
const consumedJtis = new Map<string, number>();

function pruneConsumedJtis(nowSeconds: number): void {
  for (const [jti, exp] of consumedJtis.entries()) {
    if (exp + MAX_CLOCK_SKEW_SECONDS < nowSeconds) {
      consumedJtis.delete(jti);
    }
  }
  while (consumedJtis.size > MAX_CACHE_ENTRIES) {
    const oldestKey = consumedJtis.keys().next().value;
    if (oldestKey === undefined) break;
    consumedJtis.delete(oldestKey);
  }
}

export function clearConsumedSsoJtisForTest(): void {
  consumedJtis.clear();
}

function computeHmacSignature(payloadB64: string, secret: string): Buffer {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest();
}

export function signSsoToken(params: {
  username: string;
  secret: string;
  issuer?: string;
  audience?: string;
  ttlSeconds?: number;
  jti?: string;
  nowSeconds?: number;
}): string {
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.max(1, Math.min(60, Math.floor(params.ttlSeconds ?? 60)));
  const payload: SsoTokenPayload = {
    sub: params.username.trim(),
    iss: (params.issuer ?? DEFAULT_ISSUER).trim(),
    aud: (params.audience ?? DEFAULT_AUDIENCE).trim(),
    jti: params.jti ?? crypto.randomUUID(),
    iat: now,
    exp: now + ttl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = computeHmacSignature(payloadB64, params.secret).toString("base64url");
  return `${payloadB64}.${sigB64}`;
}

export function verifyAndConsumeSsoToken(params: {
  token: string | null | undefined;
  secret: string | null | undefined;
  allowedIssuer?: string;
  expectedAudience?: string;
  nowSeconds?: number;
}): SsoVerifyResult {
  const secret = params.secret?.trim();
  if (!secret) {
    return { ok: false, code: "MISSING_SECRET", message: "SSO_SHARED_SECRET chưa được cấu hình." };
  }

  const rawToken = params.token?.trim();
  if (!rawToken) {
    return { ok: false, code: "MISSING_TOKEN", message: "Thiếu SSO token." };
  }

  const parts = rawToken.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, code: "MALFORMED_TOKEN", message: "Định dạng SSO token không hợp lệ." };
  }

  const [payloadB64, sigB64] = parts;
  let receivedSig: Buffer;
  try {
    receivedSig = Buffer.from(sigB64, "base64url");
  } catch {
    return { ok: false, code: "MALFORMED_TOKEN", message: "Chữ ký token không đúng mã hóa." };
  }

  const expectedSig = computeHmacSignature(payloadB64, secret);
  if (receivedSig.length !== expectedSig.length || !crypto.timingSafeEqual(receivedSig, expectedSig)) {
    return { ok: false, code: "INVALID_SIGNATURE", message: "Chữ ký SSO token không khớp." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, code: "MALFORMED_TOKEN", message: "Payload token không phải JSON hợp lệ." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, code: "INVALID_CLAIMS", message: "Payload token trống." };
  }

  const obj = parsed as Record<string, unknown>;
  const sub = typeof obj.sub === "string" ? obj.sub.trim() : "";
  const iss = typeof obj.iss === "string" ? obj.iss.trim() : "";
  const aud = typeof obj.aud === "string" ? obj.aud.trim() : "";
  const jti = typeof obj.jti === "string" ? obj.jti.trim() : "";
  const iat = typeof obj.iat === "number" ? obj.iat : NaN;
  const exp = typeof obj.exp === "number" ? obj.exp : NaN;

  if (!sub || !iss || !aud || !jti || !Number.isFinite(iat) || !Number.isFinite(exp)) {
    return { ok: false, code: "INVALID_CLAIMS", message: "SSO token thiếu thông tin định danh bắt buộc." };
  }

  const expectedIss = (params.allowedIssuer ?? DEFAULT_ISSUER).trim();
  if (iss !== expectedIss) {
    return { ok: false, code: "INVALID_ISSUER", message: "Issuer của SSO token không được phép." };
  }

  const expectedAud = (params.expectedAudience ?? DEFAULT_AUDIENCE).trim();
  if (aud !== expectedAud) {
    return { ok: false, code: "INVALID_AUDIENCE", message: "Audience của SSO token không hợp lệ." };
  }

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (exp < now - MAX_CLOCK_SKEW_SECONDS || iat > now + MAX_CLOCK_SKEW_SECONDS || exp - iat > MAX_TOKEN_LIFETIME_SECONDS) {
    return { ok: false, code: "EXPIRED_TOKEN", message: "SSO token đã hết hạn hoặc thời hạn vượt mức cho phép." };
  }

  pruneConsumedJtis(now);
  if (consumedJtis.has(jti)) {
    return { ok: false, code: "REPLAYED_TOKEN", message: "SSO token đã được sử dụng trước đó (replay)." };
  }

  consumedJtis.set(jti, exp);
  return {
    ok: true,
    payload: { sub, iss, aud, jti, iat, exp },
  };
}
