import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { prisma } from "@/lib/prisma";
import { rows } from "@/lib/academic";
import { comparison, day, windows, type Observation, type Point } from "@/lib/academic-periods";
import { historyBook } from "@/lib/historical-excel";
import type { SummaryPayload } from "@/lib/essoft-summary";

const SCOPE = "CNTT-K15-K20";
const CLASS_COUNT = 67;
const DAYS = 1825;
const CHUNK = 200;
const hex = (value: string) => createHash("sha256").update(value).digest("hex");

function fixture(date: string, index: number) {
  const classes = Array.from({ length: CLASS_COUNT }, (_, i) => {
    const total = 35 + (i % 22);
    const active = Math.max(0, total - (i % 7) - Math.floor(index / 90));
    return {
      id_lop: i + 1,
      ten_lop: `Lớp kiểm thử ${String(i + 1).padStart(2, "0")}`,
      enrollment: total,
      khoa_hoc: 15 + Math.floor(i / 12),
      status_counts: { "Đang học": active, "Bảo lưu": total - active, "Thôi học": 0, "Bỏ học": 0, "Khác": 0, "Tốt nghiệp": 0 },
      decision_timeline: [{ count: index % 4 }],
    };
  });
  const coverage = classes.map((item) => ({
    id_lop: item.id_lop, rows: { "Học lại": index % 13, "Thi lại": index % 5 },
    students_at_risk: index % 3, provisional_debt_credits: index % 17,
  }));
  return {
    meta: { generated_at: `${date}T06:00:00+07:00`, scope: SCOPE },
    classes,
    summary: { class_count: CLASS_COUNT, student_count: classes.reduce((n, item) => n + item.enrollment, 0) },
    extended_modules: {
      nhapdiem: { coverage },
      qlsinhvien: { decisions_without_valid_period: index % 3, history_missing_code_by_class: [] },
    },
  };
}

type Sample = { id: string; at: Date; payload: ReturnType<typeof fixture> };

async function seed(): Promise<Sample[]> {
  const first = new Date("2022-01-01T23:00:00.000Z");
  const samples = Array.from({ length: DAYS }, (_, index) => {
    const at = new Date(first.getTime() + index * 86_400_000);
    const date = at.toISOString().slice(0, 10);
    const payload = fixture(date, index);
    const id = hex(`${SCOPE}|synthetic-daily-observation|${date}`);
    return { id, at, payload };
  });

  for (let offset = 0; offset < samples.length; offset += CHUNK) {
    const batch = samples.slice(offset, offset + CHUNK);
    await prisma.essoftSummaryHistory.createMany({ data: batch.map(({ id, at, payload }) => ({
      hash: id, scope: SCOPE, sourceAt: at, syncedAt: new Date(at.getTime() + 60_000), payload: payload as unknown as object,
    })) });
    await prisma.essoftObservation.createMany({ data: batch.map(({ id, at, payload }, index) => {
      const absolute = offset + index;
      return {
        id, payloadHash: id, contentHash: hex(`content-${id}`), previousId: absolute ? samples[absolute - 1].id : null,
        generatedAt: `${at.toISOString().slice(0, 10)}T06:00:00+07:00`,
        endedAt: at, importedAt: new Date(at.getTime() + 60_000), scope: SCOPE, status: absolute % 4 === 0 ? "unchanged" : "ok",
        schemaVersion: "synthetic-schema-v1", metricVersion: "synthetic-metric-v1", classCount: CLASS_COUNT,
        studentCount: payload.summary.student_count, anomalyCount: 0,
      };
    }) });
  }
  return samples;
}

function percentile(values: number[], quantile: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(quantile * sorted.length) - 1)] * 100) / 100;
}

async function measure<T>(fn: () => Promise<T>, rounds = 13) {
  const times: number[] = [];
  let value!: T;
  await fn(); // warm-up is excluded from the reported sample set
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    value = await fn();
    times.push(performance.now() - start);
  }
  return { p50Ms: percentile(times, 0.5), p95Ms: percentile(times, 0.95), rounds, value };
}

function makePoint(sample: Sample): Point {
  const observation: Observation = {
    id: sample.id, at: sample.at.toISOString(), imported: sample.at.toISOString(),
    contentHash: hex(`content-${sample.id}`), version: "synthetic-metric-v1", schema: "synthetic-schema-v1",
    scope: SCOPE, scopeVersion: "synthetic-scope-v1", mappingVersion: "synthetic-map-v1", status: "ok", classCount: CLASS_COUNT,
  };
  const snapshotRows = rows(sample.payload as unknown as SummaryPayload);
  return {
    label: day(observation.at), start: day(observation.at), end: day(observation.at), open: false,
    obs: observation, rows: snapshotRows, sourceRows: snapshotRows, invalid: 0,
  };
}

async function relationSizes() {
  return prisma.$queryRaw<Array<{ table: string; bytes: bigint }>>`
    SELECT c.relname AS table, pg_total_relation_size(c.oid)::bigint AS bytes
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relname IN ('essoft_summary_history','essoft_observations','essoft_academic_report_archive','essoft_academic_report_artifacts')
     ORDER BY c.relname`;
}

async function main() {
  if (process.env.ACADEMIC_ARCHIVE_BENCHMARK !== "disposable") throw new Error("Refusing benchmark unless ACADEMIC_ARCHIVE_BENCHMARK=disposable");
  const before = process.memoryUsage();
  const cpuBefore = process.cpuUsage();
  const samples = await seed();
  const latest = samples.at(-1)!;
  const windowsToMeasure = [30, 90, 365, 1825] as const;
  const cases = [];
  for (const count of windowsToMeasure) {
    const start = new Date(latest.at.getTime() - (count - 1) * 86_400_000);
    const end = latest.at;
    const query = await measure(() => prisma.essoftObservation.findMany({
      where: { scope: SCOPE, endedAt: { gte: start, lte: end } },
      orderBy: [{ endedAt: "desc" }, { id: "desc" }], take: count,
    }));
    if (query.value.length !== count) throw new Error(`Expected ${count} observations; received ${query.value.length}`);
    const filter = await measure(async () => {
      const data = rows(latest.payload as unknown as SummaryPayload);
      return data.filter((row) => row.cohort === 17 && row.id % 2 === 0).length;
    }, 101);
    const cpuStart = process.cpuUsage();
    let comparisonReason = "";
    let exportBytes = 0;
    let exportMs = 0;
    const step = Math.max(1, Math.ceil(count / 93));
    const points = samples.filter((_, index) => index >= DAYS - count && (index - (DAYS - count)) % step === 0).slice(-93).map(makePoint);
    const compareRounds: number[] = [];
    for (let i = 0; i < 31; i++) {
      const start = performance.now();
      comparison(points[0], points.at(-1)!, "active");
      compareRounds.push(performance.now() - start);
    }
    comparisonReason = comparison(points[0], points.at(-1)!, "active").reason;
    const excelStart = performance.now();
    const workbook = await historyBook(points, "active", {
      id: `SYNTHETIC-${count}`, generated: latest.at.toISOString(), reportType: "CUSTOM",
      periodStart: day(points[0].obs!.at), periodEnd: day(points.at(-1)!.obs!.at),
      scope: SCOPE, status: "DRAFT", metricVersion: "synthetic-metric-v1", templateVersion: "2.1.1",
      revision: 1, dataQualityNotes: ["Dữ liệu tổng hợp cô lập; không phải số liệu vận hành."],
    }, "CUSTOM_RANGE");
    exportBytes = (await workbook.xlsx.writeBuffer()).byteLength;
    exportMs = performance.now() - excelStart;
    cases.push({
      observations: count, query: { p50Ms: query.p50Ms, p95Ms: query.p95Ms, returned: query.value.length },
      filter: { p50Ms: filter.p50Ms, p95Ms: filter.p95Ms, matchedSyntheticClasses: filter.value },
      comparison: { p50Ms: percentile(compareRounds, 0.5), p95Ms: percentile(compareRounds, 0.95), reason: comparisonReason },
      xlsx: { maxTimeMs: Math.round(exportMs * 100) / 100, bytes: exportBytes, sheets: workbook.worksheets.length, renderedPoints: points.length },
      nodeCpuMs: (() => { const cpu = process.cpuUsage(cpuStart); return Math.round((cpu.user + cpu.system) / 1000); })(),
    });
  }

  const now = day(latest.at.toISOString());
  const validObs: Observation[] = samples.slice(-100).map((sample) => ({
    id: sample.id, at: sample.at.toISOString(), imported: sample.at.toISOString(), contentHash: hex(sample.id),
    version: "synthetic-metric-v1", schema: "synthetic-schema-v1", scope: SCOPE, scopeVersion: "synthetic-scope-v1",
    mappingVersion: "synthetic-map-v1", status: "ok", classCount: CLASS_COUNT,
  }));
  const maxDaily = windows(validObs.slice(-93), "DAILY", day(validObs.at(-93)!.at), now, now);
  let boundaryRejected = false;
  try { windows(validObs.slice(-94), "DAILY", day(validObs.at(-94)!.at), now, now); }
  catch (error) { boundaryRejected = error instanceof Error && error.message === "limit"; }
  if (maxDaily.length !== 93 || !boundaryRejected) throw new Error("93-period bound failed");

  const db = await prisma.$queryRaw<Array<{ databaseBytes: bigint }>>`SELECT pg_database_size(current_database())::bigint AS "databaseBytes"`;
  const sizes = await relationSizes();
  const cpu = process.cpuUsage(cpuBefore);
  const memoryAfter = process.memoryUsage();
  const totalObservationCount = await prisma.essoftObservation.count({ where: { scope: SCOPE } });
  const report = {
    benchmark: "academic-archive-synthetic-v1", generatedAt: new Date().toISOString(),
    runtime: { node: process.version, platform: process.platform, arch: process.arch, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    fixture: { observations: totalObservationCount, classesPerSnapshot: CLASS_COUNT, scope: SCOPE, minDate: samples[0].at.toISOString(), maxDate: latest.at.toISOString(), source: "deterministic synthetic values only" },
    windows: cases,
    periodLimit: { allowed: maxDaily.length, rejected94th: boundaryRejected },
    storage: { databaseBytes: db[0].databaseBytes.toString(), tables: sizes.map((row) => ({ table: row.table, bytes: row.bytes.toString() })) },
    process: { rssBeforeBytes: before.rss, rssAfterBytes: memoryAfter.rss, heapBeforeBytes: before.heapUsed, heapAfterBytes: memoryAfter.heapUsed, cpuUserMs: Math.round(cpu.user / 1000), cpuSystemMs: Math.round(cpu.system / 1000) },
    limitations: ["Single local disposable PostgreSQL run; no staging, network, browser render, concurrent users, or field performance evidence.", "Storage values are synthetic payload-only and exclude container/image storage and external backups.", "XLSX generation measured in this Node process; no Excel Desktop validation."],
  };
  console.log(JSON.stringify(report, (_key, value) => typeof value === "bigint" ? value.toString() : value, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  await prisma.$disconnect();
  process.exitCode = 1;
});
