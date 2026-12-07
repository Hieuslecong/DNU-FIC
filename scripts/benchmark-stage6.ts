import fs from "fs";
import { NextRequest } from "next/server";
import { performance } from "perf_hooks";
import { prisma } from "@/lib/prisma";
import { DEMO_PASSWORD, seedSyntheticData } from "../prisma/seed";
import { resetAllLoginRateLimits } from "@/lib/rate-limit";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as uploadImportPost } from "@/app/api/v1/imports/route";
import { POST as approveImportPost } from "@/app/api/v1/imports/[id]/approve/route";
import { GET as searchGet } from "@/app/api/v1/search/route";
import { GET as facultyListGet } from "@/app/api/v1/faculty/route";
import { GET as facultyDetailGet } from "@/app/api/v1/faculty/[id]/route";
import { GET as weeklyScheduleGet } from "@/app/api/v1/schedule/weekly/route";
import { GET as dashboardGet } from "@/app/api/v1/dashboard/summary/route";
import { GET as dqSummaryGet } from "@/app/api/v1/data-quality/summary/route";
import { GET as reportExportGet } from "@/app/api/v1/reports/[reportId]/export/route";

const REAL_WORKBOOK_PATH =
  "/home/aiot-ws1/.gemini/antigravity/brain/ebe39925-59fb-4506-bf29-b2b2e1f936af/.user_uploaded/media_1796636065006_e34960b8.xlsx";

function makeReq(url: string, token: string): NextRequest {
  const headers = new Headers();
  headers.set("authorization", `Bearer ${token}`);
  headers.set("host", "localhost:3001");
  return new NextRequest(new URL(url, "http://localhost:3001"), { headers });
}

async function login(username: string): Promise<string> {
  const res = await loginPost(
    new NextRequest(new URL("http://localhost:3001/api/v1/auth/login"), {
      method: "POST",
      headers: { "content-type": "application/json", host: "localhost:3001" },
      body: JSON.stringify({ username, password: DEMO_PASSWORD }),
    })
  );
  const body = await res.json();
  return body.access_token as string;
}

async function timeFn<T>(label: string, fn: () => Promise<T>): Promise<{ label: string; ms: number; res: T }> {
  const t0 = performance.now();
  const res = await fn();
  const ms = Math.round((performance.now() - t0) * 100) / 100;
  return { label, ms, res };
}

async function main() {
  await seedSyntheticData(prisma);
  resetAllLoginRateLimits();

  const adminToken = await login("admin.demo");
  const deanToken = await login("dean.cntt");
  const year = await prisma.academicYear.findUniqueOrThrow({ where: { code: "2026-2027" } });
  const lec = await prisma.lecturer.findUniqueOrThrow({ where: { employeeCode: "SYN-CNTT-001" } });

  const benchSem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      code: `BENCH_S6_${Date.now()}`,
      name: "Benchmark Semester (Disposable)",
      startDate: new Date("2026-12-28T00:00:00.000Z"),
      endDate: new Date("2027-05-31T00:00:00.000Z"),
      status: "PROVISIONAL",
      isActive: false,
    },
  });

  // 20 weeks
  for (let weekNo = 1; weekNo <= 20; weekNo++) {
    const start = new Date("2026-12-28T00:00:00.000Z");
    start.setUTCDate(start.getUTCDate() + (weekNo - 1) * 7);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    await prisma.academicWeek.create({
      data: { semesterId: benchSem.id, weekNo, startDate: start, endDate: end, label: `Tuần ${weekNo}` },
    });
  }

  try {
    const wbBuf = fs.readFileSync(REAL_WORKBOOK_PATH);
    const form = new FormData();
    form.set("semester_id", benchSem.id);
    form.set(
      "file",
      new File([new Uint8Array(wbBuf)], "bench.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );

    const uploadBench = await timeFn("1. Excel Import Upload + Parse (3,878 TKB + 47 K20)", async () => {
      const r = await uploadImportPost(
        new NextRequest(new URL("http://localhost:3001/api/v1/imports"), {
          method: "POST",
          headers: { authorization: `Bearer ${adminToken}`, host: "localhost:3001" },
          body: form,
        })
      );
      return { status: r.status, json: await r.json() };
    });

    const approveBench = await timeFn("2. Excel Import Approve + Apply DB", async () => {
      const r = await approveImportPost(
        new NextRequest(
          new URL(`http://localhost:3001/api/v1/imports/${uploadBench.res.json.id}/approve`),
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${adminToken}`,
              "content-type": "application/json",
              host: "localhost:3001",
            },
            body: JSON.stringify({ preview_version: 1 }),
          }
        ),
        { params: Promise.resolve({ id: uploadBench.res.json.id }) }
      );
      return { status: r.status };
    });

    const searchBench = await timeFn("3. Global Search (?q=Hieu)", async () => {
      const r = await searchGet(
        makeReq(`http://localhost:3001/api/v1/search?q=Hieu&semester_id=${benchSem.id}`, deanToken)
      );
      return r.status;
    });

    const facultyListBench = await timeFn("4. Faculty Directory Query", async () => {
      const r = await facultyListGet(
        makeReq(`http://localhost:3001/api/v1/faculty?semester_id=${benchSem.id}&page=1&page_size=25`, deanToken)
      );
      return r.status;
    });

    const faculty360Bench = await timeFn("5. Faculty 360° Detail", async () => {
      const r = await facultyDetailGet(
        makeReq(`http://localhost:3001/api/v1/faculty/${lec.id}?semester_id=${benchSem.id}&week_no=19`, deanToken),
        { params: Promise.resolve({ id: lec.id }) }
      );
      return r.status;
    });

    const weeklyBench = await timeFn("6. Weekly Schedule Planner (week_no=19)", async () => {
      const r = await weeklyScheduleGet(
        makeReq(`http://localhost:3001/api/v1/schedule/weekly?semester_id=${benchSem.id}&week_no=19`, deanToken)
      );
      return r.status;
    });

    const dashBench = await timeFn("7. Executive Dashboard Summary", async () => {
      const r = await dashboardGet(
        makeReq(`http://localhost:3001/api/v1/dashboard/summary?semester_id=${benchSem.id}&week_no=19`, deanToken)
      );
      return r.status;
    });

    const dqBench = await timeFn("8. Data Quality & Reconciliation Summary (3,544 unresolved)", async () => {
      const r = await dqSummaryGet(
        makeReq(`http://localhost:3001/api/v1/data-quality/summary?semester_id=${benchSem.id}`, deanToken)
      );
      return r.status;
    });

    const xlsxBench = await timeFn("9. Export XLSX (RPT_WEEKLY_SCHEDULE week 19)", async () => {
      const r = await reportExportGet(
        makeReq(
          `http://localhost:3001/api/v1/reports/RPT_WEEKLY_SCHEDULE/export?semester_id=${benchSem.id}&week_no=19`,
          deanToken
        ),
        { params: Promise.resolve({ reportId: "RPT_WEEKLY_SCHEDULE" }) }
      );
      const buf = await r.arrayBuffer();
      return { status: r.status, bytes: buf.byteLength };
    });

    // EXPLAIN ANALYZE on core TeachingAssignment semester query
    const explainRows = await prisma.$queryRawUnsafe<Array<{ "QUERY PLAN": string }>>(
      `EXPLAIN ANALYZE SELECT id, lecturer_id, status, planned_periods FROM teaching_assignments WHERE semester_id = '${benchSem.id}'::uuid`
    );

    const mem = process.memoryUsage();
    console.log(
      JSON.stringify(
        {
          benchmarks: [
            { step: uploadBench.label, ms: uploadBench.ms, status: uploadBench.res.status },
            { step: approveBench.label, ms: approveBench.ms, status: approveBench.res.status },
            { step: searchBench.label, ms: searchBench.ms, status: searchBench.res },
            { step: facultyListBench.label, ms: facultyListBench.ms, status: facultyListBench.res },
            { step: faculty360Bench.label, ms: faculty360Bench.ms, status: faculty360Bench.res },
            { step: weeklyBench.label, ms: weeklyBench.ms, status: weeklyBench.res },
            { step: dashBench.label, ms: dashBench.ms, status: dashBench.res },
            { step: dqBench.label, ms: dqBench.ms, status: dqBench.res },
            {
              step: xlsxBench.label,
              ms: xlsxBench.ms,
              status: xlsxBench.res.status,
              bytes: xlsxBench.res.bytes,
            },
          ],
          memory_mb: {
            rss: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
            heapUsed: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
          },
          explain_analyze: explainRows.map((r) => r["QUERY PLAN"]),
        },
        null,
        2
      )
    );
  } finally {
    await prisma.teachingAssignment.deleteMany({ where: { semesterId: benchSem.id } });
    await prisma.importBatch.deleteMany({ where: { semesterId: benchSem.id } });
    await prisma.courseSection.deleteMany({ where: { semesterId: benchSem.id } });
    await prisma.academicWeek.deleteMany({ where: { semesterId: benchSem.id } });
    await prisma.semester.delete({ where: { id: benchSem.id } });
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
