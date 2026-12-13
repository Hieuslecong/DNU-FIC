import { readFileSync } from "node:fs";
import { listAttempts, listObservations, loadObservations } from "@/lib/essoft-history";
import { randomUUID, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { SUMMARY_APPROVAL } from "@/lib/essoft-summary";
import { POST as sync } from "@/app/api/v1/essoft/sync/route";
import { GET as trends, POST as report } from "@/app/api/v1/essoft/trends/route";
import { GET, POST } from "@/app/api/v1/essoft/summary/route";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ getAuthContext: session }));

// Opt-in only on an isolated, disposable local database. The runner generates the credentials.
it.skipIf(process.env.ESSOFT_TEST_POSTGRES !== "disposable")("imports atomically with immutable history and restricted reads", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.hostname).toEqual("127.0.0.1");
  expect(url.pathname).toEqual("/essoft_disposable");
  const token = randomBytes(32).toString("hex");
  vi.stubEnv("DNU_FIC_SYNC_TOKEN", token);
  vi.stubEnv("ESSOFT_SUMMARY_INGEST_APPROVED", SUMMARY_APPROVAL);
  vi.stubEnv("ESSOFT_SUMMARY_WEB_APPROVED", SUMMARY_APPROVAL);
  const input = JSON.parse(readFileSync(process.env.ESSOFT_TEST_FILE!, "utf8"));
  const source = "https://localhost/api/v1/essoft/";
  const incoming = (mode: string, authorization = "Bearer " + token) => sync(new NextRequest(source + "sync?mode=" + mode, {
    method: "POST", headers: { authorization, "content-type": "application/json" }, body: JSON.stringify(input),
  }));
  const req = (query = "") => new NextRequest(source + "summary" + query);
  try {
    expect((await incoming("commit", "Bearer invalid")).status).toBe(401);
    expect((await incoming("not-a-mode")).status).toBe(400);
    expect((await incoming("validate")).status).toBe(200);
    expect((await incoming("dry-run")).status).toBe(200);
    expect(await prisma.essoftAcademicSummary.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
    const concurrently = await Promise.all([incoming("commit"), incoming("commit"), incoming("commit")]);
    expect(concurrently.map(r => r.status)).toEqual([200, 200, 200]);
    const results = await Promise.all(concurrently.map(r => r.json()));
    expect(results.filter(r => r.duplicate)).toHaveLength(2);
    expect(await prisma.essoftSummaryHistory.count()).toBe(1);
    expect(await prisma.auditLog.count()).toBe(1);
    input.meta.generated_at = new Date(Date.parse(input.meta.generated_at) + 1000).toISOString();
    const second = await (await incoming("commit")).json();
    expect(second.hash).not.toBe(results[0].hash);
    input.meta.generated_at = new Date(Date.parse(input.meta.generated_at) - 2000).toISOString();
    expect((await incoming("commit")).status).toBe(409);
    expect((await (await incoming("dry-run")).json()).stale).toBe(true);
    input.meta.generated_at = new Date(Date.parse(input.meta.generated_at) + 3000).toISOString();
    // Force audit insert failure. Neither current nor version store may advance.
    await prisma.$executeRawUnsafe('ALTER TABLE "audit_logs" ADD CONSTRAINT reject_new CHECK (false) NOT VALID');
    expect((await incoming("commit")).status).toBe(503);
    expect(await prisma.auditLog.count()).toBe(2);
    expect(await prisma.essoftSummaryHistory.count()).toBe(1);
    expect(await prisma.essoftObservation.count()).toBe(2);
    expect(second.contentHash).toBe(results[0].contentHash);
    const catalog = await listObservations();
    expect(catalog[1]).toMatchObject({ id: second.hash, previousId: results[0].hash, status: "unchanged" });
    await prisma.$executeRawUnsafe('ALTER TABLE "audit_logs" DROP CONSTRAINT reject_new');
    const attempt = { runId: randomUUID(), status: "partial", reason: "incomplete", endedAt: input.meta.generated_at };
    const failed = (body: unknown) => sync(new NextRequest(source + "sync?mode=attempt", {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
    expect((await failed({ ...attempt, extra: "unsafe" })).status).toBe(422);
    expect((await failed(attempt)).status).toBe(200);
    expect((await (await failed(attempt)).json()).duplicate).toBe(true);
    expect((await failed({ ...attempt, status: "failed" })).status).toBe(409);
    expect((await failed({ ...attempt, runId: randomUUID(), status: "failed" })).status).toBe(200);
    expect(await listAttempts()).toHaveLength(2);
    expect(await listObservations()).toEqual(catalog);
    await expect(prisma.essoftObservation.deleteMany()).rejects.toThrow("ESSOFT_APPEND_ONLY");
    await expect(prisma.essoftSummaryHistory.updateMany({ data: { scope: "CNTT-K15-K20" } })).rejects.toThrow("ESSOFT_APPEND_ONLY");
    await expect(prisma.essoftAcademicReport.deleteMany()).rejects.toThrow("ESSOFT_APPEND_ONLY");
    await expect(prisma.essoftCollectionAttempt.deleteMany()).rejects.toThrow("ESSOFT_APPEND_ONLY");
    console.info("storage bytes", await prisma.$queryRaw`
      SELECT (SELECT pg_column_size(o) FROM essoft_observations o WHERE status='unchanged') observation,
        (SELECT pg_column_size(payload) FROM essoft_summary_history) document`);
    for (const [name, measure] of [
      ["catalog", listObservations], ["pair", () => loadObservations(catalog.map(row => row.id))]
    ] as const) {
      const times = [];
      for (let i = 0; i < 31; i++) {
        const t = performance.now();
        const batch = await measure();
        if (i) times.push(performance.now() - t);
        expect(batch.map(row => row.id)).toEqual(catalog.map(row => row.id));
      }
      console.info(name, "warm n=30 p95 ms", times.sort((a,b) => a-b)[28]);
    }
    input.classes.pop();
    expect((await incoming("commit")).status).toBe(422);
    expect((await GET(req())).status).toBe(401);
    const compareUrl = source + "trends?period=SNAPSHOT_COMPARE";
    const trendReq = () => new NextRequest(compareUrl);
    const save = (body: unknown, site = "same-origin") => report(new NextRequest(compareUrl, {
      method: "POST", headers: { "content-type": "application/json", "x-academic-report": "1", "sec-fetch-site": site },
      body: JSON.stringify(body),
    }));
    expect((await trends(trendReq())).status).toBe(401);
    vi.stubEnv("ESSOFT_ACADEMIC_READER_ID", "allowed");
    session.mockResolvedValue({ user: { id: "allowed", isSynthetic: false }, roles: new Set(), scopes: [] });
    expect((await GET(req())).status).toBe(403);
    session.mockResolvedValue({ user: { id: "allowed", isSynthetic: false }, roles: new Set(["ACADEMIC_STAFF"]),
      scopes: [{ roleCode: "ACADEMIC_STAFF", scopeType: "DEPARTMENT", departmentCode: "CNTT" }] });
    for (const reader of ["", "another-user"]) {
      vi.stubEnv("ESSOFT_ACADEMIC_READER_ID", reader);
      expect((await GET(req())).status).toBe(403);
      expect((await trends(trendReq())).status).toBe(403);
      expect((await save({})).status).toBe(403);
      expect((await POST(req("?mode=validate"))).status).toBe(403);
    }
    vi.stubEnv("ESSOFT_ACADEMIC_READER_ID", "allowed");
    const trend = await (await trends(trendReq())).json();
    expect(trend.catalog).toHaveLength(2);
    expect(trend.points).toHaveLength(2);
    expect(trend.attempts).toHaveLength(2);
    const body = { ids: catalog.map(row => row.id), classes: [trend.points[0].rows[0].id], metric: "total" };
    expect((await save(body, "cross-site")).status).toBe(403);
    expect((await save({ ...body, ids: [null, null] })).status).toBe(409);
    expect((await save({ ...body, classes: [99999999] })).status).toBe(400);
    const receipt = await (await save(body)).json();
    expect(receipt.id).toBeTruthy();
    const replay = await trends(new NextRequest(source + "trends?report=" + receipt.id));
    expect(replay.status).toBe(200);
    expect(replay.headers.get("cache-control")).toContain("no-store");
    const {default: Excel}=await import("exceljs");
    const file=new Excel.Workbook();
    await file.xlsx.load(await replay.arrayBuffer());
    expect(file.worksheets).toHaveLength(7);
    const classSheet=file.getWorksheet("Phân tích theo lớp");
    expect(classSheet).toBeDefined();
    const rows=classSheet!.getRows(1,classSheet!.rowCount)!;
    const classRow=rows.find(row=>row.getCell(2).value===trend.points[0].rows[0].id);
    expect(classRow?.getCell(6).value).toBe(trend.points[0].rows[0].total);
    const grandTotal=rows.find(row=>row.getCell(1).value==="Phạm vi báo cáo · Tổng");
    expect(grandTotal?.getCell(6).value).toBe(trend.points[0].rows[0].total);
    expect((await save({padding:"x".repeat(17000)})).status).toBe(413);
    expect((await trends(new NextRequest(compareUrl+"&cohort=typo"))).status).toBe(400);
    const archived = await prisma.essoftAcademicReport.findUniqueOrThrow({ where: { id: receipt.id } });
    expect(archived.metadata).toMatchObject({ mode: "SNAPSHOT_COMPARE", classes: body.classes, metric: body.metric });
    expect(await prisma.essoftAcademicReport.count()).toBe(1);
    const compareSamples = [];
    for (let i=0; i<30; i++) {
      const t = performance.now();
      expect((await (await trends(trendReq())).json()).points).toHaveLength(2);
      compareSamples.push(performance.now()-t);
    }
    console.info("GET trends compare warm n=30 p95 ms", compareSamples.sort((a,b) => a-b)[28]);
    const current = await (await GET(req())).json();
    expect(current.hash).toBe(second.hash);
    expect(current.history).toHaveLength(2);
    const samples:number[] = [];
    for(let i=0;i<30;i++){
      const start=performance.now();
      expect((await (await GET(req())).json()).hash).toBe(second.hash);
      samples.push(performance.now()-start);
    }
    console.info("GET summary warm n=30 p95 ms",samples.sort((a,b)=>a-b)[28]);
    const first = "?hash=" + results[0].hash;
    expect((await (await GET(req(first))).json()).hash).toBe(results[0].hash);
    expect((await (await POST(req(first + "&mode=dry-run"))).json()).stale).toBe(true);
    expect((await POST(req("?mode=commit"))).status).toBe(400);
    expect((await GET(req("?hash=invalid"))).status).toBe(400);
  } finally {
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  }
}, 30000);
