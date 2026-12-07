import crypto from "crypto";
import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { hashPassword, SESSION_COOKIE_NAME, signAccessToken, verifyPassword } from "@/lib/auth";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { GET as healthGet } from "@/app/api/v1/health/route";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as logoutPost } from "@/app/api/v1/auth/logout/route";
import { GET as authMeGet } from "@/app/api/v1/auth/me/route";
import { GET as contextGet } from "@/app/api/v1/context/route";
import { GET as semestersGet, POST as semestersPost } from "@/app/api/v1/semesters/route";
import { GET as weeksGet } from "@/app/api/v1/semesters/[id]/weeks/route";
import { GET as searchGet } from "@/app/api/v1/search/route";
import { GET as facultyListGet } from "@/app/api/v1/faculty/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { GET as auditGet } from "@/app/api/v1/audit/route";

function makeReq(
  url: string,
  options?: {
    method?: string;
    token?: string;
    cookieToken?: string;
    origin?: string;
    host?: string;
    ip?: string;
    body?: unknown;
  }
): NextRequest {
  const headers = new Headers();
  if (options?.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options?.cookieToken) headers.set("cookie", `${SESSION_COOKIE_NAME}=${options.cookieToken}`);
  if (options?.origin) headers.set("origin", options.origin);
  headers.set("host", options?.host ?? "localhost:3001");
  if (options?.ip) headers.set("x-forwarded-for", options.ip);
  if (options?.body) headers.set("content-type", "application/json");
  return new NextRequest(new URL(url, "http://localhost:3001"), {
    method: options?.method ?? "GET",
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });
}

async function loginAs(username: string): Promise<string> {
  const res = await loginPost(
    makeReq("http://localhost:3001/api/v1/auth/login", {
      method: "POST",
      body: { username, password: DEMO_PASSWORD },
    })
  );
  expect(res.status).toBe(200);
  const data = await res.json();
  return data.access_token as string;
}

describe("DNU-FIC V1.1 Stage 1 Foundation (Real PostgreSQL)", () => {
  beforeAll(async () => {
    await seedSyntheticData(prisma);
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  it("checks database connectivity and core health endpoint", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.db).toBe("connected");
    expect(body.architecture).toBe("v1.1-lean");
  });

  it("rejects unauthenticated requests with 401 and invalid login with 401", async () => {
    for (const handler of [
      () => contextGet(makeReq("http://localhost:3001/api/v1/context")),
      () => semestersGet(makeReq("http://localhost:3001/api/v1/semesters")),
      () => facultyListGet(makeReq("http://localhost:3001/api/v1/faculty")),
      () => searchGet(makeReq("http://localhost:3001/api/v1/search?q=nguyen")),
      () => auditGet(makeReq("http://localhost:3001/api/v1/audit")),
    ]) {
      const res = await handler();
      expect(res.status).toBe(401);
    }

    const badLogin = await loginPost(
      makeReq("http://localhost:3001/api/v1/auth/login", {
        method: "POST",
        body: { username: "dean.cntt", password: "wrong-password" },
      })
    );
    expect(badLogin.status).toBe(401);
  });

  it("enforces department scope isolation, M1 verified filter, and accentless Vietnamese search", async () => {
    const deanToken = await loginAs("dean.cntt");

    // Accentless search matches both distinct same-name CNTT lecturers
    const searchRes = await searchGet(
      makeReq("http://localhost:3001/api/v1/search?q=nguyen minh quan", { token: deanToken })
    );
    expect(searchRes.status).toBe(200);
    const hits = await searchRes.json();
    expect(hits.length).toBe(2);
    expect(hits[0].id).not.toBe(hits[1].id);

    // Department isolation: dean.cntt only sees CNTT lecturers, never KT
    const facRes = await facultyListGet(makeReq("http://localhost:3001/api/v1/faculty", { token: deanToken }));
    expect(facRes.status).toBe(200);
    const facBody = await facRes.json();
    expect(facBody.items.length).toBeGreaterThanOrEqual(5);
    expect(facBody.items.every((item: { department_code: string }) => item.department_code === "CNTT")).toBe(true);

    // M1 verified filter: raw Co huu stays UNKNOWN unless verified M1
    const m1Res = await facultyListGet(
      makeReq("http://localhost:3001/api/v1/faculty?m1_status=VERIFIED_M1", { token: deanToken })
    );
    expect(m1Res.status).toBe(200);
    const m1Body = await m1Res.json();
    expect(m1Body.items.length).toBe(1);
    expect(m1Body.items[0].employee_code).toBe("SYN-CNTT-002");
  });

  it("enforces lecturer self-scope and RBAC forbidden checks", async () => {
    const lecToken = await loginAs("lecturer.demo");

    const auditRes = await auditGet(makeReq("http://localhost:3001/api/v1/audit", { token: lecToken }));
    expect(auditRes.status).toBe(403);

    const semCreateRes = await semestersPost(
      makeReq("http://localhost:3001/api/v1/semesters", {
        method: "POST",
        token: lecToken,
        body: {
          academic_year_code: "2026-2027",
          code: "HK3",
          name: "Unauthorized",
          start_date: "2027-04-01",
          end_date: "2027-06-30",
        },
      })
    );
    expect(semCreateRes.status).toBe(403);

    const facRes = await facultyListGet(makeReq("http://localhost:3001/api/v1/faculty", { token: lecToken }));
    expect(facRes.status).toBe(200);
    const facBody = await facRes.json();
    expect(facBody.items.length).toBe(1);
    expect(facBody.items[0].employee_code).toBe("SYN-CNTT-001");

    const otherRes = await facultyDetailGet(
      makeReq(`http://localhost:3001/api/v1/faculty/${crypto.randomUUID()}`, { token: lecToken }),
      { params: Promise.resolve({ id: crypto.randomUUID() }) }
    );
    expect(otherRes.status).toBe(404);
  });

  it("loads context, 12 academic weeks, and audit logs for tech admin", async () => {
    const adminToken = await loginAs("admin.demo");

    const ctxRes = await contextGet(makeReq("http://localhost:3001/api/v1/context", { token: adminToken }));
    expect(ctxRes.status).toBe(200);
    const ctx = await ctxRes.json();
    expect(ctx.active_semester_id).toBeTruthy();
    expect(ctx.policy_status.D04_m1_official_list).toBe("UNKNOWN");

    const weeksRes = await weeksGet(
      makeReq(`http://localhost:3001/api/v1/semesters/${ctx.active_semester_id}/weeks`, { token: adminToken }),
      { params: Promise.resolve({ id: ctx.active_semester_id }) }
    );
    expect(weeksRes.status).toBe(200);
    const weeks = await weeksRes.json();
    expect(weeks.length).toBe(12);

    const auditRes = await auditGet(makeReq("http://localhost:3001/api/v1/audit", { token: adminToken }));
    expect(auditRes.status).toBe(200);
    const logs = await auditRes.json();
    expect(logs.length).toBeGreaterThanOrEqual(1);
  });

  it("enforces Stage 1.1 security controls: session revocation, expiry, rate limit, CSRF, IDOR, disabled accounts", async () => {
    // 1. Password hashing uses unique random salt
    const h1 = hashPassword("TestSecret@123");
    const h2 = hashPassword("TestSecret@123");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("TestSecret@123", h1)).toBe(true);
    expect(verifyPassword("WrongSecret", h1)).toBe(false);

    // 2. Session revocation on logout immediately invalidates JWT
    const token = await loginAs("dean.cntt");
    const meBefore = await authMeGet(makeReq("http://localhost:3001/api/v1/auth/me", { token }));
    expect(meBefore.status).toBe(200);

    const logoutRes = await logoutPost(
      makeReq("http://localhost:3001/api/v1/auth/logout", { method: "POST", token })
    );
    expect(logoutRes.status).toBe(200);

    const meAfter = await authMeGet(makeReq("http://localhost:3001/api/v1/auth/me", { token }));
    expect(meAfter.status).toBe(401);

    // 3. Expired session is rejected even if signature is valid
    const deanUser = await prisma.user.findUniqueOrThrow({ where: { username: "dean.cntt" } });
    const expiredJti = crypto.randomUUID();
    await prisma.userSession.create({
      data: {
        jti: expiredJti,
        userId: deanUser.id,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredJwt = await signAccessToken(deanUser.id, ["DEPT_HEAD"], expiredJti, 3600);
    const expiredRes = await authMeGet(
      makeReq("http://localhost:3001/api/v1/auth/me", { token: expiredJwt })
    );
    expect(expiredRes.status).toBe(401);

    // 4. CSRF blocks cross-origin cookie POST and allows same-origin cookie POST
    const freshToken = await loginAs("admin.demo");
    const csrfBlocked = await logoutPost(
      makeReq("http://localhost:3001/api/v1/auth/logout", {
        method: "POST",
        cookieToken: freshToken,
        origin: "https://evil.example.com",
      })
    );
    expect(csrfBlocked.status).toBe(403);

    const csrfAllowed = await logoutPost(
      makeReq("http://localhost:3001/api/v1/auth/logout", {
        method: "POST",
        cookieToken: freshToken,
        origin: "http://localhost:3001",
      })
    );
    expect(csrfAllowed.status).toBe(200);

    // 5. Cross-department IDOR: dean.cntt cannot read existing KT lecturer by UUID
    const deanToken2 = await loginAs("dean.cntt");
    const ktLecturer = await prisma.lecturer.findFirstOrThrow({
      where: { department: { code: "KT" } },
    });
    const idorRes = await facultyDetailGet(
      makeReq(`http://localhost:3001/api/v1/faculty/${ktLecturer.id}`, { token: deanToken2 }),
      { params: Promise.resolve({ id: ktLecturer.id }) }
    );
    expect(idorRes.status).toBe(404);

    // 6. Disabled account cannot log in and existing session is rejected
    const staffToken = await loginAs("staff.cntt");
    await prisma.user.update({ where: { username: "staff.cntt" }, data: { isActive: false } });
    try {
      const activeCheck = await authMeGet(
        makeReq("http://localhost:3001/api/v1/auth/me", { token: staffToken })
      );
      expect(activeCheck.status).toBe(401);

      const disabledLogin = await loginPost(
        makeReq("http://localhost:3001/api/v1/auth/login", {
          method: "POST",
          body: { username: "staff.cntt", password: DEMO_PASSWORD },
        })
      );
      expect(disabledLogin.status).toBe(401);
    } finally {
      await prisma.user.update({ where: { username: "staff.cntt" }, data: { isActive: true } });
    }

    // 7. Login rate limiting triggers 429 after 10 failures
    for (let i = 0; i < 10; i++) {
      const fail = await loginPost(
        makeReq("http://localhost:3001/api/v1/auth/login", {
          method: "POST",
          ip: "198.51.100.77",
          body: { username: "dean.cntt", password: "bad-password" },
        })
      );
      expect(fail.status).toBe(401);
    }
    const rateLimited = await loginPost(
      makeReq("http://localhost:3001/api/v1/auth/login", {
        method: "POST",
        ip: "198.51.100.77",
        body: { username: "dean.cntt", password: DEMO_PASSWORD },
      })
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get("Retry-After")).toBeTruthy();
  });
});
