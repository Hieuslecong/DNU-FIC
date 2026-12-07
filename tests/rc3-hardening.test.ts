import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { getAuthContext, hashPassword, RoleCode, ScopeType } from "@/lib/auth";
import {
  getClientIp,
  getRateLimitBucketCount,
  MAX_BUCKETS,
  recordLoginFailure,
  resetAllLoginRateLimits,
} from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as facultyExportGet } from "@/app/api/v1/faculty/export/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { GET as dashboardSummaryGet } from "@/app/api/v1/dashboard/summary/route";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";

function makeReq(url: string, options?: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> }) {
  const headers = new Headers();
  if (options?.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options?.body !== undefined) headers.set("content-type", "application/json");
  headers.set("host", "localhost:3001");
  if (options?.headers) {
    for (const [k, v] of Object.entries(options.headers)) headers.set(k, v);
  }
  return new NextRequest(new URL(url, "http://localhost:3001"), {
    method: options?.method ?? "GET",
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

async function loginAs(username: string): Promise<string> {
  const res = await loginPost(
    makeReq("http://localhost:3001/api/v1/auth/login", {
      method: "POST",
      body: { username, password: DEMO_PASSWORD },
    })
  );
  if (res.status !== 200) throw new Error(`Login failed for ${username}: ${res.status}`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

describe("RC.3 Hardening: DB Role Separation, Export Audit, Rate Limiter Bounds & Equivalence", () => {
  let semesterId = "";
  let cnttDeptId = "";
  let lec1Id = "";
  let deanToken = "";
  let lecToken = "";
  let headKtToken = "";
  let appPrisma: PrismaClient;

  beforeAll(async () => {
    resetAllLoginRateLimits();
    const seeded = await seedSyntheticData(prisma);
    semesterId = seeded.semesterId;
    cnttDeptId = seeded.cnttDeptId;

    const lec1 = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
    lec1Id = lec1.id;

    const ktDept = await prisma.department.findFirstOrThrow({ where: { code: "KT" } });
    const headRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.DEPT_HEAD } });
    const existingKtHead = await prisma.user.findUnique({ where: { username: "head.kt.rc3.test" } });
    if (!existingKtHead) {
      const u = await prisma.user.create({
        data: {
          username: "head.kt.rc3.test",
          email: "head.kt.rc3.test@synthetic.dnu.local",
          fullName: "Trưởng BM KT RC3 (Synthetic)",
          passwordHash: hashPassword(DEMO_PASSWORD),
          isActive: true,
          isSynthetic: true,
        },
      });
      await prisma.userScope.create({
        data: {
          userId: u.id,
          roleId: headRole.id,
          scopeType: ScopeType.DEPARTMENT,
          departmentId: ktDept.id,
        },
      });
    }

    deanToken = await loginAs("dean.cntt");
    lecToken = await loginAs("lecturer.demo");
    headKtToken = await loginAs("head.kt.rc3.test");

    const dbUrl = new URL(process.env.DATABASE_URL!);
    dbUrl.username = "dnu_fic_app";
    dbUrl.password = "dnu_fic_app_change_me_in_prod";
    appPrisma = new PrismaClient({ datasources: { db: { url: dbUrl.toString() } } });
    await appPrisma.$connect();
  });

  beforeEach(() => {
    resetAllLoginRateLimits();
  });

  afterAll(async () => {
    await appPrisma?.$disconnect();
  });

  it("Database role dnu_fic_app allows SELECT+INSERT on audit_logs & domain reads, but blocks UPDATE/DELETE/TRUNCATE/ALTER/TRIGGER", async () => {
    const inserted = await appPrisma.auditLog.create({
      data: {
        action: "RC3_ROLE_PROBE",
        entityType: "SecurityProbe",
        entityId: "rc3-role-probe",
        scope: "ALL",
        requestId: "req-rc3-role-probe",
      },
    });
    const fetched = await appPrisma.auditLog.findUnique({ where: { id: inserted.id } });
    expect(fetched?.id).toBe(inserted.id);

    await expect(
      appPrisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'HACKED' WHERE id = '${inserted.id}'`)
    ).rejects.toThrow();

    await expect(appPrisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE id = '${inserted.id}'`)).rejects.toThrow();

    await expect(appPrisma.$executeRawUnsafe(`TRUNCATE TABLE audit_logs`)).rejects.toThrow();

    await expect(appPrisma.$executeRawUnsafe(`ALTER TABLE audit_logs DISABLE TRIGGER ALL`)).rejects.toThrow();

    await expect(
      appPrisma.$executeRawUnsafe(`ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS rc3_evil text`)
    ).rejects.toThrow();

    // Non-owner runtime role cannot run DDL anywhere in schema public
    await expect(appPrisma.$executeRawUnsafe(`CREATE TABLE public.rc3_unauthorized_ddl (id int)`)).rejects.toThrow();

    // Domain table reads continue working seamlessly under dnu_fic_app
    const depts = await appPrisma.department.findMany({ take: 2 });
    expect(depts.length).toBeGreaterThan(0);
  });

  it("CSV faculty export logs REPORT_EXPORTED audit entry, redacts AD-AF, and enforces RBAC", async () => {
    const beforeCount = await prisma.auditLog.count({
      where: { action: "REPORT_EXPORTED", entityType: "FACULTY_DIRECTORY_CSV" },
    });

    const okRes = await facultyExportGet(
      makeReq(`http://localhost:3001/api/v1/faculty/export?semester_id=${semesterId}&week_no=19`, {
        token: deanToken,
      })
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toContain("text/csv");
    const csvText = await okRes.text();
    const headerLine = csvText.split(/\r?\n/)[0].replace(/^\uFEFF/, "");
    expect(headerLine).not.toMatch(/email|phone|salary|baseSalary|citizenship|tax/i);

    const afterCount = await prisma.auditLog.count({
      where: { action: "REPORT_EXPORTED", entityType: "FACULTY_DIRECTORY_CSV" },
    });
    expect(afterCount).toBe(beforeCount + 1);

    const lecRes = await facultyExportGet(
      makeReq(`http://localhost:3001/api/v1/faculty/export?semester_id=${semesterId}`, { token: lecToken })
    );
    expect(lecRes.status).toBe(403);

    const crossDeptRes = await facultyExportGet(
      makeReq(`http://localhost:3001/api/v1/faculty/export?semester_id=${semesterId}&department_id=${cnttDeptId}`, {
        token: headKtToken,
      })
    );
    expect(crossDeptRes.status).toBe(403);
  });

  it("Rate limiter ignores spoofed proxy headers unless TRUST_PROXY=true and bounds memory <= MAX_BUCKETS", () => {
    const prevTrust = process.env.TRUST_PROXY;
    try {
      delete process.env.TRUST_PROXY;
      const req = makeReq("http://localhost:3001/api/v1/auth/login", {
        headers: { "x-forwarded-for": "203.0.113.99, 10.0.0.1", "x-real-ip": "198.51.100.2" },
      });
      expect(getClientIp(req)).toBe("local");

      process.env.TRUST_PROXY = "true";
      expect(getClientIp(req)).toBe("203.0.113.99");
    } finally {
      if (prevTrust === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = prevTrust;
    }

    resetAllLoginRateLimits();
    for (let i = 0; i < MAX_BUCKETS + 50; i += 1) {
      recordLoginFailure(`rc3-flood-ip-${i}`);
    }
    expect(getRateLimitBucketCount()).toBeLessThanOrEqual(MAX_BUCKETS);
    resetAllLoginRateLimits();
  });

  it("Optimized weekOnly schedule bundle matches un-windowed calculation identically and preserves RBAC", async () => {
    const deanAuth = await getAuthContext(makeReq("http://localhost:3001/api/v1/search", { token: deanToken }));
    expect(deanAuth).not.toBeNull();

    const fullBundle = await loadSemesterScheduleBundle({
      auth: deanAuth!,
      semesterId,
      weekNo: 19,
      weekOnly: false,
    });
    const windowBundle = await loadSemesterScheduleBundle({
      auth: deanAuth!,
      semesterId,
      weekNo: 19,
      weekOnly: true,
    });

    const fullWeek19 = fullBundle.sessions
      .filter((s) => s.weekNo === 19)
      .map((s) => `${s.assignmentId}|${s.date}|${s.sessionOfDay}|${s.periodCount}|${s.status}|${s.roomCode}`)
      .sort();
    const winWeek19 = windowBundle.sessions
      .filter((s) => s.weekNo === 19)
      .map((s) => `${s.assignmentId}|${s.date}|${s.sessionOfDay}|${s.periodCount}|${s.status}|${s.roomCode}`)
      .sort();

    expect(winWeek19).toEqual(fullWeek19);

    const f360Res = await facultyDetailGet(
      makeReq(`http://localhost:3001/api/v1/faculty/${lec1Id}?semester_id=${semesterId}&week_no=19`, {
        token: deanToken,
      }),
      { params: Promise.resolve({ id: lec1Id }) }
    );
    expect(f360Res.status).toBe(200);

    const dashRes = await dashboardSummaryGet(
      makeReq(`http://localhost:3001/api/v1/dashboard/summary?semester_id=${semesterId}&week_no=19`, {
        token: deanToken,
      })
    );
    expect(dashRes.status).toBe(200);

    const crossFacultyRes = await facultyDetailGet(
      makeReq(`http://localhost:3001/api/v1/faculty/${lec1Id}?semester_id=${semesterId}&week_no=19`, {
        token: headKtToken,
      }),
      { params: Promise.resolve({ id: lec1Id }) }
    );
    expect([403, 404]).toContain(crossFacultyRes.status);
  });
});
