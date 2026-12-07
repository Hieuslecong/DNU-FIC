import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { prisma as sharedPrisma } from "@/lib/prisma";
import { DEMO_PASSWORD } from "../prisma/seed";

const BASE_URL = process.env.BENCH_BASE_URL ?? "http://127.0.0.1:3001";
const WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function argVal(flag: string, def: string): string {
  const hit = process.argv.find((a) => a.startsWith(`${flag}=`));
  return hit ? hit.slice(flag.length + 1) : def;
}

const MODE = argVal("--mode", "baseline");
const OUT_FILE = argVal("--out", `docs/evidence/rc3/${MODE}-benchmark.json`);
const PER_EP_TARGET = Number(argVal("--per-ep", MODE === "after" ? "200" : "25"));
const STEADY_REPS = Number(argVal("--reps", "3"));

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

let prevCpuSample: { pid: number; ticks: number; atMs: number } | null = null;
let cachedClkTck = 100;
try {
  cachedClkTck = Number(execSync("getconf CLK_TCK", { encoding: "utf8" }).trim()) || 100;
} catch {
  cachedClkTck = 100;
}

function getStandaloneServerStats(): { pid: number; cpu_pct: number; rss_mb: number } | null {
  try {
    const out = execSync("ps -eo pid,rss,args --no-headers", { encoding: "utf8" });
    const line = out
      .split("\n")
      .find((l) => (l.includes(".next/standalone/server.js") || l.includes("next-server")) && !l.includes("grep"));
    if (!line) return null;
    const parts = line.trim().split(/\s+/);
    const pid = Number(parts[0] ?? 0);
    const rssMb = Math.round((Number(parts[1] ?? 0) / 1024 + Number.EPSILON) * 100) / 100;
    let cpuPct = 0;
    try {
      const statStr = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
      const rparen = statStr.lastIndexOf(")");
      if (rparen !== -1) {
        const fields = statStr.slice(rparen + 2).trim().split(/\s+/);
        // field[11]=utime, field[12]=stime after ')' (0-indexed from field #3 state)
        const ticks = Number(fields[11] ?? 0) + Number(fields[12] ?? 0);
        const now = performance.now();
        if (prevCpuSample && prevCpuSample.pid === pid && now > prevCpuSample.atMs) {
          const dtSec = (now - prevCpuSample.atMs) / 1000;
          const dTicks = Math.max(0, ticks - prevCpuSample.ticks);
          cpuPct = Math.round(((dTicks / cachedClkTck) / dtSec) * 10000) / 100;
        }
        prevCpuSample = { pid, ticks, atMs: now };
      }
    } catch {
      cpuPct = 0;
    }
    return { pid, cpu_pct: cpuPct, rss_mb: rssMb };
  } catch {
    return null;
  }
}

async function runPool<T>(
  concurrency: number,
  items: T[],
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= items.length) return;
        await worker(items[idx]);
      }
    })
  );
}

interface EndpointSpec {
  id: string;
  target_p95_ms: number;
  url: string;
}

async function measureEndpointBurst(
  token: string,
  spec: EndpointSpec,
  concurrency: number,
  totalReqs: number
) {
  const latencies: number[] = [];
  let bytesSum = 0;
  let failures = 0;
  const tStart = performance.now();

  await runPool(concurrency, Array.from({ length: totalReqs }, (_, i) => i), async () => {
    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}${spec.url}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const buf = await res.arrayBuffer();
    latencies.push(performance.now() - t0);
    bytesSum += buf.byteLength;
    if (!res.ok) failures += 1;
  });

  const wallMs = performance.now() - tStart;
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    endpoint_id: spec.id,
    target_p95_ms: spec.target_p95_ms,
    concurrency,
    requests: totalReqs,
    failures,
    error_rate_pct: Math.round((failures / totalReqs) * 10000) / 100,
    throughput_rps: Math.round(((totalReqs / (wallMs / 1000)) + Number.EPSILON) * 100) / 100,
    p50_ms: percentile(sorted, 50),
    p95_ms: percentile(sorted, 95),
    p99_ms: percentile(sorted, 99),
    avg_payload_kb: Math.round((bytesSum / totalReqs / 1024) * 100) / 100,
    meets_pilot_target: percentile(sorted, 95) <= spec.target_p95_ms && failures === 0,
  };
}

async function profileQueryCounts(token: string, semId: string, lecId: string) {
  let queryCount = 0;
  const restorers: Array<() => void> = [];
  const pAny = sharedPrisma as unknown as Record<string, Record<string, (...args: unknown[]) => unknown>>;
  const modelOps = [
    "findMany",
    "findFirst",
    "findUnique",
    "findFirstOrThrow",
    "findUniqueOrThrow",
    "count",
    "aggregate",
    "groupBy",
    "create",
    "createMany",
    "update",
    "updateMany",
    "upsert",
    "delete",
    "deleteMany",
  ];

  for (const key of Object.keys(pAny)) {
    const delegate = pAny[key];
    if (!delegate || typeof delegate !== "object" || key.startsWith("$") || key.startsWith("_")) continue;
    for (const op of modelOps) {
      const orig = delegate[op];
      if (typeof orig === "function") {
        delegate[op] = (...args: unknown[]) => {
          queryCount += 1;
          return orig.apply(delegate, args);
        };
        restorers.push(() => {
          delegate[op] = orig;
        });
      }
    }
  }
  for (const rawOp of ["$queryRaw", "$queryRawUnsafe", "$executeRaw", "$executeRawUnsafe"]) {
    const fn = (sharedPrisma as unknown as Record<string, (...args: unknown[]) => unknown>)[rawOp];
    if (typeof fn === "function") {
      (sharedPrisma as unknown as Record<string, (...args: unknown[]) => unknown>)[rawOp] = (...args: unknown[]) => {
        queryCount += 1;
        return fn.apply(sharedPrisma, args);
      };
      restorers.push(() => {
        (sharedPrisma as unknown as Record<string, (...args: unknown[]) => unknown>)[rawOp] = fn;
      });
    }
  }

  try {
    const { GET: searchGet } = await import("@/app/api/v1/search/route");
    const { GET: facultyGet } = await import("@/app/api/v1/faculty/route");
    const { GET: facultyDetailGet } = await import("@/app/api/v1/faculty/[id]/route");
    const { GET: scheduleGet } = await import("@/app/api/v1/schedule/weekly/route");
    const { GET: dashboardGet } = await import("@/app/api/v1/dashboard/summary/route");
    const { GET: workloadGet } = await import("@/app/api/v1/workload/summary/route");
    const { GET: dqGet } = await import("@/app/api/v1/data-quality/summary/route");
    const { GET: exportGet } = await import("@/app/api/v1/reports/[reportId]/export/route");

    const mkReq = (u: string) =>
      new NextRequest(`http://127.0.0.1:3001${u}`, {
        headers: new Headers({ authorization: `Bearer ${token}`, host: "127.0.0.1:3001" }),
      });

    const cases: Array<{ id: string; fn: () => Promise<Response> }> = [
      { id: "search", fn: () => searchGet(mkReq(`/api/v1/search?q=Hieu&semester_id=${semId}`)) },
      { id: "faculty_directory", fn: () => facultyGet(mkReq(`/api/v1/faculty?semester_id=${semId}&week_no=19`)) },
      {
        id: "faculty_360",
        fn: () =>
          facultyDetailGet(mkReq(`/api/v1/faculty/${lecId}?semester_id=${semId}&week_no=19`), {
            params: Promise.resolve({ id: lecId }),
          }),
      },
      { id: "weekly_schedule", fn: () => scheduleGet(mkReq(`/api/v1/schedule/weekly?semester_id=${semId}&week_no=19`)) },
      { id: "dashboard_summary", fn: () => dashboardGet(mkReq(`/api/v1/dashboard/summary?semester_id=${semId}&week_no=19`)) },
      { id: "workload_summary", fn: () => workloadGet(mkReq(`/api/v1/workload/summary?semester_id=${semId}`)) },
      { id: "data_quality_summary", fn: () => dqGet(mkReq(`/api/v1/data-quality/summary?semester_id=${semId}`)) },
      {
        id: "excel_export",
        fn: () =>
          exportGet(mkReq(`/api/v1/reports/RPT_WEEKLY_SCHEDULE/export?semester_id=${semId}&week_no=19`), {
            params: Promise.resolve({ reportId: "RPT_WEEKLY_SCHEDULE" }),
          }),
      },
    ];

    const counts: Record<string, { queries: number; status: number }> = {};
    for (const c of cases) {
      queryCount = 0;
      const res = await c.fn();
      counts[c.id] = { queries: queryCount, status: res.status };
    }
    return counts;
  } finally {
    for (const restore of restorers) restore();
  }
}

async function main() {
  const prisma = new PrismaClient();
  const loginRes = await fetch(`${BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "127.0.0.1:3001", origin: BASE_URL },
    body: JSON.stringify({ username: "dean.cntt", password: DEMO_PASSWORD }),
  });
  if (!loginRes.ok) throw new Error(`Login failed: ${loginRes.status}`);
  const { access_token: token } = (await loginRes.json()) as { access_token: string };

  const year = await prisma.academicYear.findFirstOrThrow({ where: { code: "2026-2027" } });
  const synLec = await prisma.lecturer.findFirstOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });
  const tempSemCode = `HK2_RC3_BENCH_${Date.now()}`;
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      code: tempSemCode,
      name: `RC3 Benchmark (${tempSemCode})`,
      startDate: new Date("2026-11-30T00:00:00Z"),
      endDate: new Date("2027-03-28T00:00:00Z"),
      status: "PROVISIONAL",
      isActive: false,
    },
  });

  const baseMs = new Date("2026-11-30T00:00:00Z").getTime();
  for (let i = 0; i < 12; i++) {
    await prisma.academicWeek.create({
      data: {
        semesterId: sem.id,
        weekNo: 18 + i,
        startDate: new Date(baseMs + i * 7 * 86_400_000),
        endDate: new Date(baseMs + (i * 7 + 6) * 86_400_000),
        label: `Tuần ${18 + i}`,
      },
    });
  }

  try {
    const buf = fs.readFileSync(WORKBOOK_PATH);
    const form = new FormData();
    form.set("semester_id", sem.id);
    form.set(
      "file",
      new File([new Uint8Array(buf)], "TKB_rc3_bench.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );
    const upRes = await fetch(`${BASE_URL}/api/v1/imports`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    if (!upRes.ok) throw new Error(`Upload failed: ${upRes.status}`);
    const upJson = (await upRes.json()) as { id: string; preview_version: number };

    const appRes = await fetch(`${BASE_URL}/api/v1/imports/${upJson.id}/approve`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ preview_version: upJson.preview_version }),
    });
    if (!appRes.ok) throw new Error(`Approve failed: ${appRes.status}`);

    const endpoints: EndpointSpec[] = [
      { id: "search", target_p95_ms: 300, url: `/api/v1/search?q=Hieu&semester_id=${sem.id}` },
      { id: "faculty_directory", target_p95_ms: 700, url: `/api/v1/faculty?semester_id=${sem.id}&week_no=19` },
      { id: "faculty_360", target_p95_ms: 1000, url: `/api/v1/faculty/${synLec.id}?semester_id=${sem.id}&week_no=19` },
      { id: "weekly_schedule", target_p95_ms: 1500, url: `/api/v1/schedule/weekly?semester_id=${sem.id}&week_no=19` },
      { id: "dashboard_summary", target_p95_ms: 1500, url: `/api/v1/dashboard/summary?semester_id=${sem.id}&week_no=19` },
      { id: "workload_summary", target_p95_ms: 1500, url: `/api/v1/workload/summary?semester_id=${sem.id}` },
      { id: "data_quality_summary", target_p95_ms: 2000, url: `/api/v1/data-quality/summary?semester_id=${sem.id}` },
      {
        id: "excel_export",
        target_p95_ms: 5000,
        url: `/api/v1/reports/RPT_WEEKLY_SCHEDULE/export?semester_id=${sem.id}&week_no=19`,
      },
    ];

    // 1. Prisma Query Counts + PostgreSQL EXPLAIN ANALYZE
    const queryCounts = await profileQueryCounts(token, sem.id, synLec.id);
    const explainAssign = (await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id, semester_id, lecturer_id, department_id FROM teaching_assignments WHERE semester_id = $1::uuid AND status = 'ACTIVE'`,
      sem.id
    )) as unknown[];
    const explainSearch = (await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id, employee_code, full_name FROM lecturers WHERE search_name ILIKE '%hieu%' OR employee_code ILIKE '%hieu%' LIMIT 15`
    )) as unknown[];

    // 2. Warm-up pass (2 requests per endpoint at c=1)
    for (const ep of endpoints) {
      await measureEndpointBurst(token, ep, 1, 2);
    }

    // 3. Concurrency Tier Sweep (1, 5, 10, 20 across mixed 8 endpoints)
    const tiers: Array<Record<string, unknown>> = [];
    for (const concurrency of [1, 5, 10, 20]) {
      const reqsPerWorker = concurrency === 20 ? 3 : 4;
      const lat: number[] = [];
      let fails = 0;
      const t0 = performance.now();
      await Promise.all(
        Array.from({ length: concurrency }, async (_, u) => {
          for (let i = 0; i < reqsPerWorker; i++) {
            const ep = endpoints[(u + i) % endpoints.length];
            const r0 = performance.now();
            const res = await fetch(`${BASE_URL}${ep.url}`, {
              headers: { authorization: `Bearer ${token}` },
            });
            await res.arrayBuffer();
            lat.push(performance.now() - r0);
            if (!res.ok) fails += 1;
          }
        })
      );
      const wallMs = performance.now() - t0;
      const sorted = [...lat].sort((a, b) => a - b);
      const dbStats = await prisma.$queryRawUnsafe<Array<{ state: string | null; cnt: bigint }>>(
        `SELECT state, count(*) AS cnt FROM pg_stat_activity WHERE datname = current_database() GROUP BY state`
      );
      tiers.push({
        concurrency,
        requests: lat.length,
        failures: fails,
        error_rate_pct: Math.round((fails / lat.length) * 10000) / 100,
        throughput_rps: Math.round(((lat.length / (wallMs / 1000)) + Number.EPSILON) * 100) / 100,
        p50_ms: percentile(sorted, 50),
        p95_ms: percentile(sorted, 95),
        p99_ms: percentile(sorted, 99),
        server_stats: getStandaloneServerStats(),
        db_connections: dbStats.map((d) => ({ state: d.state ?? "unknown", count: Number(d.cnt) })),
      });
    }

    // 4. Repeatable steady-state per-endpoint runs (3 reps at pilot concurrency = 10)
    const pilotRuns: Array<Record<string, unknown>> = [];
    for (let rep = 1; rep <= STEADY_REPS; rep++) {
      const epMetrics = [];
      for (const ep of endpoints) {
        epMetrics.push(await measureEndpointBurst(token, ep, 10, PER_EP_TARGET));
      }
      pilotRuns.push({
        repeat: rep,
        server_stats: getStandaloneServerStats(),
        endpoints: epMetrics,
      });
    }

    const report = {
      mode: MODE,
      timestamp: new Date().toISOString(),
      dataset: "Real DNU TKB (3878 + 47 rows -> 3637 assignments)",
      per_endpoint_target_requests: PER_EP_TARGET,
      steady_state_repeats: STEADY_REPS,
      query_counts: queryCounts,
      explain_analyze: {
        teaching_assignments_active: explainAssign,
        lecturer_search: explainSearch,
      },
      mixed_concurrency_tiers: tiers,
      pilot_c10_repeats: pilotRuns,
    };

    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify(
        {
          saved_to: OUT_FILE,
          query_counts: queryCounts,
          tiers: tiers.map((t) => ({
            c: t.concurrency,
            rps: t.throughput_rps,
            p50: t.p50_ms,
            p95: t.p95_ms,
            p99: t.p99_ms,
            err: t.error_rate_pct,
            srv: t.server_stats,
          })),
          rep1_endpoints: (pilotRuns[0] as { endpoints: Array<Record<string, unknown>> }).endpoints.map((e) => ({
            id: e.endpoint_id,
            p50: e.p50_ms,
            p95: e.p95_ms,
            p99: e.p99_ms,
            target: e.target_p95_ms,
            pass: e.meets_pilot_target,
            kb: e.avg_payload_kb,
          })),
        },
        null,
        2
      )
    );
  } finally {
    await prisma.teachingAssignment.deleteMany({ where: { semesterId: sem.id } });
    await prisma.importBatch.deleteMany({ where: { semesterId: sem.id } });
    await prisma.courseSection.deleteMany({ where: { semesterId: sem.id } });
    await prisma.academicWeek.deleteMany({ where: { semesterId: sem.id } });
    await prisma.semester.delete({ where: { id: sem.id } });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
