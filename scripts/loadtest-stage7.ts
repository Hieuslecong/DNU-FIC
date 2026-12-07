import fs from "fs";
import { execSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { DEMO_PASSWORD } from "../prisma/seed";

const BASE_URL = process.env.LOADTEST_BASE_URL ?? "http://127.0.0.1:3001";
const WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function getStandaloneServerStats(): { rss_mb: number; cpu_pct: number } | null {
  try {
    const out = execSync("ps -C node -o pid,%cpu,rss,args --no-headers", { encoding: "utf8" });
    const line = out
      .split("\n")
      .find((l) => l.includes(".next/standalone/server.js") || l.includes("server.js"));
    if (!line) return null;
    const parts = line.trim().split(/\s+/);
    return {
      cpu_pct: Number(parts[1] ?? 0),
      rss_mb: Math.round(((Number(parts[2] ?? 0) / 1024) + Number.EPSILON) * 100) / 100,
    };
  } catch {
    return null;
  }
}

async function main() {
  const prisma = new PrismaClient();
  const loginRes = await fetch(`${BASE_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "127.0.0.1:3001", origin: BASE_URL },
    body: JSON.stringify({ username: "dean.cntt", password: DEMO_PASSWORD }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login failed: ${loginRes.status} ${await loginRes.text()}`);
  }
  const { access_token: token } = (await loginRes.json()) as { access_token: string };

  const year = await prisma.academicYear.findFirstOrThrow({ where: { code: "2026-2027" } });
  const tempSemCode = `HK2_S7_LOAD_${Date.now()}`;
  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      code: tempSemCode,
      name: `Stage 7 Loadtest (${tempSemCode})`,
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
    // Upload + apply real workbook via running standalone HTTP API
    const buf = fs.readFileSync(WORKBOOK_PATH);
    const form = new FormData();
    form.set("semester_id", sem.id);
    form.set(
      "file",
      new File([new Uint8Array(buf)], "TKB_loadtest.xlsx", {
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
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ preview_version: upJson.preview_version }),
    });
    if (!appRes.ok) throw new Error(`Approve failed: ${appRes.status}`);

    const endpoints = [
      `/api/v1/dashboard/summary?semester_id=${sem.id}&week_no=19`,
      `/api/v1/search?q=Hieu&semester_id=${sem.id}`,
      `/api/v1/faculty?semester_id=${sem.id}&week_no=19`,
      `/api/v1/schedule/weekly?semester_id=${sem.id}&week_no=19`,
      `/api/v1/data-quality/summary?semester_id=${sem.id}`,
      `/api/v1/reports/RPT_WEEKLY_SCHEDULE?semester_id=${sem.id}&week_no=19`,
    ];

    const results: Array<Record<string, unknown>> = [];
    let pollingHits = 0;
    const triggerPoll = () => {
      pollingHits += 1;
      void fetch(`${BASE_URL}/api/v1/context?semester_id=${sem.id}`, {
        headers: { authorization: `Bearer ${token}` },
      }).catch(() => {});
      void fetch(`${BASE_URL}/api/v1/dashboard/summary?semester_id=${sem.id}&week_no=19`, {
        headers: { authorization: `Bearer ${token}` },
      }).catch(() => {});
    };

    // Simulate active 30s background polling alongside concurrency tiers
    triggerPoll();
    const pollTimer = setInterval(triggerPoll, 30_000);

    try {
      for (const concurrency of [1, 5, 10, 20]) {
        const iterationsPerUser = concurrency === 20 ? 3 : 4;
        const latencies: number[] = [];
        let failures = 0;
        const tierStart = performance.now();

        await Promise.all(
          Array.from({ length: concurrency }, async (_, userIdx) => {
            for (let iter = 0; iter < iterationsPerUser; iter++) {
              const path = endpoints[(userIdx + iter) % endpoints.length];
              const t0 = performance.now();
              const res = await fetch(`${BASE_URL}${path}`, {
                headers: { authorization: `Bearer ${token}` },
              });
              await res.arrayBuffer();
              latencies.push(performance.now() - t0);
              if (!res.ok) failures += 1;
            }
          })
        );

        const wallMs = performance.now() - tierStart;
        const sorted = [...latencies].sort((a, b) => a - b);
        const totalReqs = latencies.length;
        const dbStats = await prisma.$queryRawUnsafe<Array<{ state: string | null; cnt: bigint }>>(
          `SELECT state, count(*) AS cnt FROM pg_stat_activity WHERE datname = current_database() GROUP BY state`
        );
        const srv = getStandaloneServerStats();

        results.push({
          concurrency,
          total_requests: totalReqs,
          failures,
          error_rate_pct: Math.round((failures / totalReqs) * 10000) / 100,
          wall_ms: Math.round(wallMs * 100) / 100,
          throughput_rps: Math.round(((totalReqs / (wallMs / 1000)) + Number.EPSILON) * 100) / 100,
          p50_ms: percentile(sorted, 50),
          p95_ms: percentile(sorted, 95),
          p99_ms: percentile(sorted, 99),
          server_cpu_pct: srv?.cpu_pct ?? null,
          server_rss_mb: srv?.rss_mb ?? null,
          db_connections: dbStats.map((d) => ({ state: d.state ?? "unknown", count: Number(d.cnt) })),
        });
      }
    } finally {
      clearInterval(pollTimer);
    }

    console.log(
      JSON.stringify(
        {
          dataset: "Real DNU TKB (3878 + 47 rows -> isolated semester)",
          simulated_polling_ticks_30s: pollingHits,
          tiers: results,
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
