import { createHash, randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import Excel from "exceljs";
import { prisma } from "@/lib/prisma";
import { importAcademicSnapshot } from "@/lib/essoft-history";
import { parseSummaryPayload, SUMMARY_SCOPE } from "@/lib/essoft-summary";
import { runDueAcademicReports } from "@/lib/report-scheduler";
import {
  createReportDraft,
  createReportWithArtifact,
  generateAcademicReport,
  finalizeReport,
  getReport,
  getReportArtifact,
  listReports,
  reconcileReports,
  finishReportExportAttempt,
  listReportExportAttempts,
  startReportExportAttempt,
  REPORT_ARTIFACT_MAX_BYTES,
  REPORT_EXPORT_STALE_AFTER_MS,
  REPORT_SCOPE_VERSION,
} from "@/lib/report-archive";

const enabled = process.env.REPORT_ARCHIVE_TEST_POSTGRES === "disposable";
const legacyId = "11111111-1111-4111-8111-111111111111";
const hex = (value: string) => createHash("sha256").update(value).digest("hex");
const bytes = Buffer.from("DNU-FIC isolated archive fixture workbook bytes\n");

function input(suffix: string, snapshot = "a") {
  const periodStart = "2020-01-01";
  const periodEnd = "2020-01-31";
  return {
    type: "MONTHLY" as const,
    periodStart,
    periodEnd,
    scope: `CNTT-K15-K20-${suffix}`,
    scopeVersion: "CNTT-K15-K20-v1",
    snapshotIds: [hex(`snapshot-a-${snapshot}`), hex(`snapshot-b-${snapshot}`)],
    snapshotHashes: [hex(`content-a-${snapshot}`), hex(`content-b-${snapshot}`)],
    metricVersion: "2.1.1-test",
    templateVersion: "2.1.1-test",
    metadata: {
      reportType: "MONTHLY",
      finalizationEligible: true,
      dataQualityNotes: [],
      fixture: suffix,
    },
    generatedAt: new Date("2020-02-01T00:00:00.000Z"),
  };
}

function syntheticObservation(generatedAt: string, activeCount: number) {
  const classes = Array.from({ length: 67 }, (_, index) => {
    const id = 1001 + index;
    const cohort = 15 + (index % 6);
    const active = index < activeCount ? 1 : 0;
    const status_counts = {
      "Đang học": active,
      "Bảo lưu": 0,
      "Thôi học": 1 - active,
      "Bỏ học": 0,
      "Tốt nghiệp": 0,
      "Khác": 0,
    };
    return {
      id_lop: id,
      ten_lop: `Synthetic K${cohort} Class ${String(index + 1).padStart(2, "0")}`,
      khoa_hoc: cohort,
      enrollment: 1,
      status_counts,
      percentages: Object.fromEntries(Object.entries(status_counts).map(([key, value]) => [key, value * 100])),
      decision_timeline: [],
    };
  });
  const status_counts = {
    "Đang học": activeCount,
    "Bảo lưu": 0,
    "Thôi học": 67 - activeCount,
    "Bỏ học": 0,
    "Tốt nghiệp": 0,
    "Khác": 0,
  };
  const percentages = Object.fromEntries(
    Object.entries(status_counts).map(([key, value]) => [key, (value * 100) / 67]),
  );
  return parseSummaryPayload({
    meta: {
      generated_at: generatedAt,
      scope: "CNTT K15-K20",
      catalog_class_count: 67,
      source_status: { qlsinhvien: "ok", nhapdiem: "ok", klgd: "ok" },
      pii_policy: "Synthetic test data contains no student identifiers",
    },
    summary: { student_count: 67, status_counts, percentages, class_count: 67 },
    class_catalog: classes.map(({ id_lop, ten_lop, khoa_hoc }) => ({ id: id_lop, name: ten_lop, cohort: khoa_hoc })),
    classes,
    decision_timeline: [],
    target_validation: null,
    courses_retake_top: [],
    risk_summary: { student_count: 67, students_at_risk: 0, risk_rate: 0 },
    teaching_load: [],
    extended_modules: {
      qlsinhvien: { status: "ok", decisions_without_valid_period: 0, history_missing_code_by_class: [] },
      nhapdiem: {
        status: "ok",
        provisional_debt_credits: 0,
        course_rows: 0,
        course_key_basis: "Ma_sv + Ky_hieu",
        coverage: classes.map((row) => ({
          id_lop: row.id_lop,
          years: ["2019-2020"],
          rows: { "Học lại": 0, "Thi lại": 0 },
          affected: 0,
          students_at_risk: 0,
          provisional_debt_credits: 0,
        })),
      },
      klgd: { status: "ok", records_total: 0, source_records_total: 0, records_total_consistent: true, used_data_length: false },
    },
  });
}

afterAll(async () => {
  if (enabled) await prisma.$disconnect();
});

it.skipIf(!enabled)("keeps the populated legacy UUID report unchanged after migration 005", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toBe("/essoft_disposable");
  const report = await prisma.essoftAcademicReport.findUniqueOrThrow({ where: { id: legacyId } });
  expect(report.metadata).toEqual({ legacy: "preserved-before-005" });
  expect(await prisma.essoftAcademicReportArchive.count()).toBe(0);
});

it.skipIf(!enabled)("atomically persists, checksums, downloads, and keeps finalized report rows immutable", async () => {
  const saved = await createReportWithArtifact({ ...input("single"), bytes, filename: "fixture.xlsx" });
  expect(saved).toMatchObject({ revision: 1, status: "FINALIZED", checksum: hex(bytes.toString()) });

  const report = await getReport(saved.id);
  expect(report).toMatchObject({ id: saved.id, revision: 1, status: "FINALIZED", filename: "fixture.xlsx", sizeBytes: bytes.byteLength });
  expect((await getReportArtifact(saved.id))?.bytes).toEqual(bytes);
  expect(await reconcileReports({ limit: 10 })).toMatchObject({ checked: 1, findings: [], nextCursor: null });
  const listed = await listReports({ type: "MONTHLY", scope: "CNTT-K15-K20-single", year: "2020" });
  expect(listed.reports.map((item) => item.id)).toContain(saved.id);

  const checksum = await prisma.$queryRaw<Array<{ valid: boolean }>>`
    SELECT encode(sha256("bytes"), 'hex') = "checksum" AS valid
    FROM "essoft_academic_report_artifacts" WHERE "report_id" = ${saved.id}::uuid`;
  expect(checksum).toEqual([{ valid: true }]);
  await expect(prisma.$executeRaw`UPDATE "essoft_academic_report_archive" SET "revision" = 9 WHERE "report_id" = ${saved.id}::uuid`).rejects.toThrow(/ESSOFT_APPEND_ONLY/);
  await expect(prisma.$executeRaw`UPDATE "essoft_academic_report_artifacts" SET "filename" = 'changed.xlsx' WHERE "report_id" = ${saved.id}::uuid`).rejects.toThrow(/ESSOFT_APPEND_ONLY/);
});

it.skipIf(!enabled)("rolls back draft metadata when artifact validation fails", async () => {
  const before = await prisma.essoftAcademicReport.count();
  await expect(createReportWithArtifact({ ...input("rollback"), bytes, filename: "../escape.xlsx" })).rejects.toThrow("report_filename");
  await expect(createReportWithArtifact({ ...input("too-large"), bytes: Buffer.alloc(REPORT_ARTIFACT_MAX_BYTES + 1), filename: "large.xlsx" })).rejects.toThrow("report_artifact_size");
  expect(await prisma.essoftAcademicReport.count()).toBe(before);
  expect(await prisma.essoftAcademicReportArchive.count()).toBe(before - 1); // Includes the pre-migration legacy UUID row.
});

it.skipIf(!enabled)("deduplicates concurrent retries and appends a finalized revision without rewriting prior history", async () => {
  const initial = { ...input("concurrent"), bytes, filename: "race.xlsx" };
  const raced = await Promise.all([
    createReportWithArtifact(initial),
    createReportWithArtifact(initial),
  ]);
  expect(raced.map((result) => result.id)).toEqual([raced[0].id, raced[0].id]);
  expect(raced.map((result) => result.status)).toEqual(["FINALIZED", "FINALIZED"]);
  const retry = await createReportWithArtifact({
    ...initial,
    generatedAt: new Date("2020-03-01T00:00:00.000Z"),
  });
  expect(retry.generatedAt).toEqual(raced[0].generatedAt);
  expect(await prisma.essoftAcademicReportArchive.count({ where: { scope: "CNTT-K15-K20-concurrent" } })).toBe(1);

  const before = await getReport(raced[0].id);
  const revision = await createReportWithArtifact({ ...input("concurrent", "corrected"), bytes, filename: "race-revision.xlsx" });
  expect(revision).toMatchObject({ revision: 2, status: "FINALIZED" });
  expect(before).toMatchObject({ status: "FINALIZED" });
  expect(await getReport(raced[0].id)).toMatchObject({ id: raced[0].id, status: "SUPERSEDED", revision: 1 });
  expect((await getReport(raced[0].id))?.newerFinalizedRevision).toEqual({ id: revision.id, revision: 2 });
  await expect(createReportWithArtifact(initial)).rejects.toThrow("report_input_superseded");
  expect((await getReport(revision.id))?.supersedesReportId).toBe(raced[0].id);
  expect(await prisma.essoftAcademicReportEvent.count({ where: { reportId: raced[0].id, status: "FINALIZED" } })).toBe(1);

  const latestRevision = await createReportWithArtifact({ ...input("concurrent", "corrected-again"), bytes, filename: "race-revision-3.xlsx" });
  expect(latestRevision).toMatchObject({ revision: 3, status: "FINALIZED" });
  expect((await getReport(raced[0].id))?.newerFinalizedRevision).toEqual({ id: latestRevision.id, revision: 3 });
  expect((await getReport(revision.id))?.newerFinalizedRevision).toEqual({ id: latestRevision.id, revision: 3 });

  const draft = await createReportDraft({ ...input("draft"), periodStart: "2021-01-01", periodEnd: "2021-01-31", initialStatus: "DRAFT" });
  await expect(prisma.essoftAcademicReportEvent.create({ data: {
    id: randomUUID(), reportId: draft.id, status: "FINALIZED", details: {},
  } })).rejects.toThrow(/ESSOFT_REPORT_ARTIFACT_REQUIRED/);
  await expect(finalizeReport({ id: draft.id, bytes, filename: "../invalid.xlsx" })).rejects.toThrow("report_filename");
  expect(await getReport(draft.id)).toMatchObject({ status: "DRAFT", checksum: null });
});

it.skipIf(!enabled)("records export attempts separately and only records persisted after a stored artifact exists", async () => {
  const failed = await startReportExportAttempt(input("export-failed"));
  await finishReportExportAttempt({ ...failed, status: "FAILED", errorCode: "fixture_export_failure" });
  const failureEvents = await listReportExportAttempts({ limit: 10 });
  expect(failureEvents.events.filter((event) => event.attemptId === failed.attemptId).map((event) => event.eventType).sort()).toEqual(["FAILED", "STARTED"]);

  const persistedInput = input("export-persisted");
  const persisted = await startReportExportAttempt(persistedInput);
  const report = await createReportWithArtifact({
    ...persistedInput, bytes, filename: "exported.xlsx", exportAttempt: persisted,
  });
  const repeated = await createReportWithArtifact({
    ...persistedInput, bytes, filename: "exported.xlsx", exportAttempt: persisted,
  });
  expect(repeated.id).toBe(report.id);
  await finishReportExportAttempt({ ...persisted, status: "FAILED", errorCode: "ambiguous_commit" });
  const records = await listReportExportAttempts({ limit: 10 });
  const persistedEvents = records.events.filter((event) => event.attemptId === persisted.attemptId);
  expect(persistedEvents.map((event) => event.eventType).sort()).toEqual(["PERSISTED", "STARTED"]);
  expect(persistedEvents.find((event) => event.eventType === "STARTED")?.stale).toBe(false);
});

it.skipIf(!enabled)("rolls back report and artifact when the persisted export receipt cannot be appended", async () => {
  const rejectedInput = input("export-atomic-rollback");
  const attempt = await startReportExportAttempt(rejectedInput);
  await finishReportExportAttempt({ ...attempt, status: "FAILED", errorCode: "fault_injection_terminal_conflict" });
  const reportCount = await prisma.essoftAcademicReport.count();
  const artifactCount = await prisma.essoftAcademicReportArtifact.count();

  await expect(createReportWithArtifact({
    ...rejectedInput, bytes, filename: "atomic-rollback.xlsx", exportAttempt: attempt,
  })).rejects.toThrow("report_export_attempt_failed");
  expect(await prisma.essoftAcademicReport.count()).toBe(reportCount);
  expect(await prisma.essoftAcademicReportArtifact.count()).toBe(artifactCount);
  expect(await prisma.essoftAcademicReportExportEvent.count({
    where: { attemptId: attempt.attemptId, eventType: "PERSISTED" },
  })).toBe(0);
});

it.skipIf(!enabled)("flags only old, unterminated STARTED export attempts as stale in bounded listing", async () => {
  const identity = await startReportExportAttempt(input("stale-export"));
  await finishReportExportAttempt({ ...identity, status: "FAILED" });
  const staleAttemptId = randomUUID();
  await prisma.essoftAcademicReportExportEvent.create({ data: {
    id: randomUUID(), attemptId: staleAttemptId, eventType: "STARTED", reportId: null,
    seriesKey: identity.seriesKey, inputHash: identity.inputHash,
    createdAt: new Date(Date.now() - REPORT_EXPORT_STALE_AFTER_MS - 1000),
    details: { sizeLimitBytes: REPORT_ARTIFACT_MAX_BYTES },
  } });

  const result = await listReportExportAttempts({ limit: 100 });
  expect(result.events.find((event) => event.attemptId === staleAttemptId)).toMatchObject({
    eventType: "STARTED", stale: true,
  });
  expect(result.events.find((event) => event.attemptId === identity.attemptId && event.eventType === "STARTED")?.stale).toBe(false);
});

it.skipIf(!enabled)("transitions a stale DRAFT to INCOMPLETE at close without a new report revision", async () => {
  const request = {
    ...input("draft-close"), metadata: {
      reportType: "MONTHLY", finalizationEligible: false, dataQualityNotes: ["Thiếu snapshot"],
      periodState: "OPEN", periods: [{ open: true, start: "2020-01-01", end: "2020-01-31" }],
    },
    qualityNotes: ["Thiếu snapshot"], initialStatus: "DRAFT" as const,
  };
  const draft = await createReportDraft(request);
  const closed = await createReportDraft({
    ...request, initialStatus: "INCOMPLETE",
    metadata: { ...request.metadata, periodState: "CLOSED", periods: [{ ...request.metadata.periods[0], open: false }] },
  });
  expect(closed).toMatchObject({ id: draft.id, revision: draft.revision, status: "INCOMPLETE" });
  expect(await getReport(draft.id)).toMatchObject({ status: "INCOMPLETE", periodState: "CLOSED" });
});

it.skipIf(!enabled)("generates weekly and monthly XLSX artifacts from pinned synthetic observations and keeps the original after a template revision", async () => {
  const firstSnapshot = syntheticObservation("2020-01-06T01:00:00.000Z", 67);
  const secondSnapshot = syntheticObservation("2020-01-12T01:00:00.000Z", 66);
  const firstImport = await importAcademicSnapshot(firstSnapshot, "commit", "report-archive-fixture-a");
  const secondImport = await importAcademicSnapshot(secondSnapshot, "commit", "report-archive-fixture-b");
  expect(firstImport.stored).toBe(true);
  expect(secondImport.stored).toBe(true);

  const expectedSheetNames = [
    "Tổng quan điều hành",
    "Cơ cấu sinh viên",
    "Phân tích theo khóa",
    "Phân tích theo lớp",
    "Học vụ",
    "Chuỗi thời gian",
    "Chất lượng & phương pháp",
  ];
  const schedulerNow = new Date("2020-02-05T12:00:00.000Z");
  const firstPass = await runDueAcademicReports(schedulerNow);
  expect(firstPass).toMatchObject({ checked: 2, finalized: 2, failed: 0 });
  const pinned = {
    weekly: (await listReports({ type: "WEEKLY", scope: SUMMARY_SCOPE, year: "2020" })).reports.find(
      (report) => report.periodStart.toISOString().slice(0, 10) === "2020-01-06",
    ),
    monthly: (await listReports({ type: "MONTHLY", scope: SUMMARY_SCOPE, year: "2020" })).reports.find(
      (report) => report.periodStart.toISOString().slice(0, 10) === "2020-01-01",
    ),
  };
  expect(pinned.weekly).toBeDefined();
  expect(pinned.monthly).toBeDefined();
  const generatedReports = [
    await generateAcademicReport({ type: "WEEKLY", periodStart: "2020-01-06", periodEnd: "2020-01-12" }),
    await generateAcademicReport({ type: "MONTHLY", periodStart: "2020-01-01", periodEnd: "2020-01-31" }),
  ];
  expect(generatedReports.map((report) => report.id)).toEqual([pinned.weekly!.id, pinned.monthly!.id]);
  const repeatedPass = await runDueAcademicReports(schedulerNow);
  expect(repeatedPass).toMatchObject({ checked: 2, skippedPinned: 2, finalized: 0, failed: 0 });

  for (const report of generatedReports) {
    expect(report).toMatchObject({ status: "FINALIZED", snapshotIds: [firstImport.hash, secondImport.hash] });
    expect(report.checksum).toMatch(/^[a-f0-9]{64}$/);
    const metadata = await getReport(report.id);
    const artifact = await getReportArtifact(report.id);
    expect(metadata).toMatchObject({ id: report.id, status: "FINALIZED", checksum: report.checksum });
    expect(artifact?.checksum).toBe(report.checksum);

    const workbook = new Excel.Workbook();
    await workbook.xlsx.load(Uint8Array.from(artifact!.bytes).buffer as ArrayBuffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(expectedSheetNames);
    const overview = workbook.getWorksheet("Tổng quan điều hành")!;
    expect(overview.getCell("C8").value).toBe(67);
    expect(overview.getCell("D8").value).toBe(66);
    expect(overview.getCell("E8").value).toBe(-1);
    expect(overview.getCell("A4").value).toContain(firstImport.hash);
    expect(overview.getCell("A4").value).toContain(secondImport.hash);
    expect(workbook.worksheets.every((sheet) => Boolean(sheet.autoFilter))).toBe(true);
  }

  const weekly = generatedReports[0];
  const originalArtifact = await getReportArtifact(weekly.id);
  const originalChecksum = originalArtifact!.checksum;
  const revisedWorkbook = new Excel.Workbook();
  revisedWorkbook.addWorksheet("Template revision fixture").addRow(["Synthetic template revision"]);
  const revisedBytes = Buffer.from(await revisedWorkbook.xlsx.writeBuffer());
  const revised = await createReportWithArtifact({
    type: "WEEKLY",
    periodStart: "2020-01-06",
    periodEnd: "2020-01-12",
    scope: SUMMARY_SCOPE,
    scopeVersion: REPORT_SCOPE_VERSION,
    snapshotIds: [firstImport.hash, secondImport.hash],
    snapshotHashes: [firstImport.contentHash, secondImport.contentHash],
    metricVersion: "2.0",
    templateVersion: "2.1.2-test",
    metadata: { reportType: "WEEKLY", finalizationEligible: true, dataQualityNotes: [], templateChangeFixture: true },
    bytes: revisedBytes,
    filename: "DNU-FIC-WEEKLY-R2-20200106.xlsx",
  });
  expect(revised).toMatchObject({ revision: 2, status: "FINALIZED" });
  expect(await getReport(weekly.id)).toMatchObject({ status: "SUPERSEDED", revision: 1 });
  expect((await getReport(weekly.id))?.newerFinalizedRevision).toEqual({ id: revised.id, revision: 2 });
  const originalAfterTemplateChange = await getReportArtifact(weekly.id);
  expect(originalAfterTemplateChange).toMatchObject({ checksum: originalChecksum });
  expect(originalAfterTemplateChange?.bytes).toEqual(originalArtifact?.bytes);
});
