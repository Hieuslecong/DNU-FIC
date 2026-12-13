import { beforeEach, describe, expect, it } from "vitest";
import { clearConsumedSsoJtisForTest, signSsoToken, verifyAndConsumeSsoToken } from "@/lib/sso";

const TEST_SECRET = "test-sso-shared-secret-minimum-32-chars-ok";

describe("SSO Token verification & replay protection", () => {
  beforeEach(() => {
    clearConsumedSsoJtisForTest();
  });

  it("accepts a valid single-use SSO token and extracts claims", () => {
    const now = 1_765_000_000;
    const token = signSsoToken({
      username: "admin.fic",
      secret: TEST_SECRET,
      issuer: "aiotserver.fitdnu.id.vn",
      ttlSeconds: 60,
      nowSeconds: now,
    });

    const result = verifyAndConsumeSsoToken({
      token,
      secret: TEST_SECRET,
      allowedIssuer: "aiotserver.fitdnu.id.vn",
      nowSeconds: now + 10,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payload.sub).toBe("admin.fic");
      expect(result.payload.iss).toBe("aiotserver.fitdnu.id.vn");
      expect(result.payload.aud).toBe("dnu-fic");
    }
  });

  it("rejects tampered payload or wrong shared secret", () => {
    const now = 1_765_000_000;
    const token = signSsoToken({
      username: "admin.fic",
      secret: TEST_SECRET,
      nowSeconds: now,
    });

    const wrongSecret = verifyAndConsumeSsoToken({
      token,
      secret: "another-wrong-secret-0123456789abcdef",
      nowSeconds: now + 5,
    });
    expect(wrongSecret.ok).toBe(false);
    if (!wrongSecret.ok) {
      expect(wrongSecret.code).toBe("INVALID_SIGNATURE");
    }

    const [, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        sub: "super.admin",
        iss: "aiotserver.fitdnu.id.vn",
        aud: "dnu-fic",
        jti: "tampered-jti",
        iat: now,
        exp: now + 60,
      }),
      "utf8"
    ).toString("base64url");

    const tampered = verifyAndConsumeSsoToken({
      token: `${tamperedPayload}.${sig}`,
      secret: TEST_SECRET,
      nowSeconds: now + 5,
    });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) {
      expect(tampered.code).toBe("INVALID_SIGNATURE");
    }
  });

  it("rejects expired token", () => {
    const now = 1_765_000_000;
    const token = signSsoToken({
      username: "admin.fic",
      secret: TEST_SECRET,
      ttlSeconds: 30,
      nowSeconds: now,
    });

    const result = verifyAndConsumeSsoToken({
      token,
      secret: TEST_SECRET,
      nowSeconds: now + 120,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("EXPIRED_TOKEN");
    }
  });

  it("rejects disallowed issuer", () => {
    const now = 1_765_000_000;
    const token = signSsoToken({
      username: "admin.fic",
      secret: TEST_SECRET,
      issuer: "evil.example.com",
      nowSeconds: now,
    });

    const result = verifyAndConsumeSsoToken({
      token,
      secret: TEST_SECRET,
      allowedIssuer: "aiotserver.fitdnu.id.vn",
      nowSeconds: now + 5,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("INVALID_ISSUER");
    }
  });

  it("rejects replay of the same token jti", () => {
    const now = 1_765_000_000;
    const token = signSsoToken({
      username: "admin.fic",
      secret: TEST_SECRET,
      jti: "single-use-jti-123",
      nowSeconds: now,
    });

    const first = verifyAndConsumeSsoToken({
      token,
      secret: TEST_SECRET,
      nowSeconds: now + 2,
    });
    expect(first.ok).toBe(true);

    const second = verifyAndConsumeSsoToken({
      token,
      secret: TEST_SECRET,
      nowSeconds: now + 3,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.code).toBe("REPLAYED_TOKEN");
    }
  });
});
