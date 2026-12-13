import { createHash, randomUUID } from "node:crypto";
import { Prisma, type EssoftAcademicReportArchive } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SUMMARY_SCOPE, type SummaryPayload } from "@/lib/essoft-summary";

export const REPORT_ARTIFACT_MAX_BYTES = 8 * 1024 * 1024;
export const REPORT_EXPORT_STALE_AFTER_MS = 30 * 60 * 1000;
export const REPORT_TEMPLATE_VERSION = "2.1.1";
export const REPORT_SCOPE_VERSION = "CNTT-K15-K20-v1";
const XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const REPORT_TYPES = ["WEEKLY", "MONTHLY", "SEMESTER", "ACADEMIC_YEAR", "CUSTOM"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export type ReportStatus = "DRAFT" | "FINALIZED" | "INCOMPLETE" | "SUPERSEDED";

export type CreateReportInput = {
  type: ReportType;
  periodStart: string | Date;
  periodEnd: string | Date;
  scope: string;
  scopeVersion: string;
  cohort?: number | null;
  snapshotIds: string[];
  snapshotHashes: string[];
  metricVersion: string;
  templateVersion: string;
  calendarVersion?: string | null;
  qualityNotes?: readonly string[];
  metadata: Prisma.InputJsonObject;
  generatedAt?: Date;
};
export type CreateReportDraftInput = CreateReportInput & { initialStatus?: "DRAFT" | "INCOMPLETE" };
export type ReportRenderContext = { id: string; revision: number; supersedesReportId: string | null; generatedAt: Date };
export type ReportExportAttempt = { attemptId: string; seriesKey: string; inputHash: string };
export type CreateReportArtifactInput = CreateReportInput & { exportAttempt?: ReportExportAttempt } & (
  | { bytes: Uint8Array; filename: string; render?: never }
  | { render: (context: ReportRenderContext) => Promise<Uint8Array>; filename: string | ((context: ReportRenderContext) => string); bytes?: never }
);

type SaveResult = { id: string; revision: number; status: ReportStatus; generatedAt: Date; checksum?: string };

function dateOnly(date: string | Date): string {
  if (date instanceof Date) {
    if (!Number.isFinite(date.getTime())) throw new Error("report_date");
    return date.toISOString().slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || !new Date(date).toISOString().startsWith(date)) {
    throw new Error("report_date");
  }
  return date;
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;
}

function fingerprintMetadata(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(fingerprintMetadata);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => key !== "periodState" && key !== "open")
    .map(([key, item]) => [key, fingerprintMetadata(item)]));
}

function digest(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalized(input: CreateReportInput) {
  const start = dateOnly(input.periodStart);
  const end = dateOnly(input.periodEnd);
  if (end < start || !REPORT_TYPES.includes(input.type) || !input.scope.trim() || !input.scopeVersion.trim()) throw new Error("report_identity");
  if (!input.metricVersion.trim() || !input.templateVersion.trim()) throw new Error("report_version");
  if (input.snapshotIds.length !== input.snapshotHashes.length || input.snapshotIds.length > 93 ||
    input.snapshotIds.some((id) => !/^[0-9a-f]{64}$/.test(id)) ||
    input.snapshotHashes.some((hash) => !/^[0-9a-f]{64}$/.test(hash))) throw new Error("report_snapshots");
  if (!input.metadata || typeof input.metadata !== "object" || Array.isArray(input.metadata)) throw new Error("report_metadata");
  const notes = [...(input.qualityNotes ?? [])];
  if (notes.some((note) => typeof note !== "string" || note.length > 300)) throw new Error("report_quality_notes");
  const cohort = input.cohort ?? null;
  if (cohort !== null && (!Number.isInteger(cohort) || cohort < 15 || cohort > 20)) throw new Error("report_cohort");
  const seriesKey = digest(canonical([input.type, input.scope, input.scopeVersion, cohort, start, end]));
  const inputHash = digest(canonical({
    snapshotIds: input.snapshotIds,
    snapshotHashes: input.snapshotHashes,
    metricVersion: input.metricVersion,
    templateVersion: input.templateVersion,
    calendarVersion: input.calendarVersion ?? null,
    metadata: fingerprintMetadata(input.metadata),
    qualityNotes: notes,
  }));
  return { start, end, notes, seriesKey, inputHash, snapshotIds: input.snapshotIds };
}

function safeFilename(value: string): string {
  if (!/^[A-Za-z0-9_-]+\.xlsx$/.test(value) || value.length > 120 || value.includes("..")) throw new Error("report_filename");
  return value;
}

function hcmcDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (name: string) => parts.find((part) => part.type === name)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function finalizationAllowed(metadata: Prisma.InputJsonObject, input: Pick<ReturnType<typeof normalized>, "start" | "end" | "notes" | "snapshotIds">) {
  const reportType = metadata.reportType;
  return input.end < hcmcDate() && metadata.finalizationEligible === true &&
    input.notes.length === 0 && input.snapshotIds.length >= 2 &&
    (reportType !== "SEMESTER" && reportType !== "ACADEMIC_YEAR" || metadata.calendarStatus === "VERIFIED");
}

async function lockSeries(tx: Prisma.TransactionClient, seriesKey: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${seriesKey}, 0))`;
}

async function serializableRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? (error as { code?: string }).code : undefined;
      if (attempt >= 3 || (code !== "P2034" && code !== "P2002")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}

async function existingForInput(tx: Prisma.TransactionClient, seriesKey: string, inputHash: string) {
  return tx.essoftAcademicReportArchive.findUnique({ where: { seriesKey_inputHash: { seriesKey, inputHash } } });
}

async function statusFor(tx: Prisma.TransactionClient, id: string): Promise<ReportStatus> {
  const finalized = await tx.essoftAcademicReportEvent.findFirst({ where: { reportId: id, status: "FINALIZED" } });
  if (finalized) {
    const replacement = await tx.essoftAcademicReportArchive.findFirst({
      where: { supersedesReportId: id, events: { some: { status: "FINALIZED" } } }, select: { reportId: true },
    });
    if (replacement) return "SUPERSEDED";
    return "FINALIZED";
  }
  const incomplete = await tx.essoftAcademicReportEvent.findFirst({ where: { reportId: id, status: "INCOMPLETE" } });
  if (incomplete) return "INCOMPLETE";
  const initial = await tx.essoftAcademicReportEvent.findFirst({ where: { reportId: id, status: "DRAFT" } });
  if (!initial) throw new Error("report_state_missing");
  return initial.status as ReportStatus;
}

async function createDraftInTransaction(tx: Prisma.TransactionClient, input: CreateReportDraftInput): Promise<{ row: EssoftAcademicReportArchive; status: ReportStatus; generatedAt: Date; created: boolean }> {
  const norm = normalized(input);
  await lockSeries(tx, norm.seriesKey);
  const existing = await existingForInput(tx, norm.seriesKey, norm.inputHash);
  if (existing) {
    let status = await statusFor(tx, existing.reportId);
    if (status === "SUPERSEDED") throw new Error("report_input_superseded");
    if (status === "DRAFT" && input.initialStatus === "INCOMPLETE" && norm.end < hcmcDate() && input.metadata.finalizationEligible !== true) {
      await tx.essoftAcademicReportEvent.create({ data: {
        id: randomUUID(), reportId: existing.reportId, status: "INCOMPLETE",
        details: { periodState: "CLOSED", qualityNotes: norm.notes } satisfies Prisma.InputJsonObject,
      } });
      status = "INCOMPLETE";
    }
    const report = await tx.essoftAcademicReport.findUniqueOrThrow({ where: { id: existing.reportId }, select: { generatedAt: true } });
    return { row: existing, status, generatedAt: report.generatedAt, created: false };
  }

  const latest = await tx.essoftAcademicReportArchive.findFirst({
    where: { seriesKey: norm.seriesKey }, orderBy: { revision: "desc" },
  });
  const revision = (latest?.revision ?? 0) + 1;
  const priorFinalized = await tx.essoftAcademicReportArchive.findFirst({
    where: { seriesKey: norm.seriesKey, events: { some: { status: "FINALIZED" } } }, orderBy: { revision: "desc" },
  });
  const supersedesReportId = priorFinalized ? priorFinalized.reportId : null;
  const id = randomUUID();
  const generatedAt = input.generatedAt ?? new Date();
  const metadata: Prisma.InputJsonObject = {
    ...input.metadata,
    reportId: id,
    reportType: input.type,
    periodStart: norm.start,
    periodEnd: norm.end,
    scope: input.scope,
    scopeVersion: input.scopeVersion,
    cohort: input.cohort ?? null,
    snapshotIds: input.snapshotIds,
    snapshotContentHashes: input.snapshotHashes,
    metricCalculationVersion: input.metricVersion,
    templateVersion: input.templateVersion,
    calendarVersion: input.calendarVersion ?? null,
    generatedAt: generatedAt.toISOString(),
    dataQualityNotes: norm.notes,
    revision,
    supersedesReportId,
  };
  const report = await tx.essoftAcademicReport.create({ data: { id, generatedAt, metadata } });
  const row = await tx.essoftAcademicReportArchive.create({ data: {
    reportId: report.id,
    reportType: input.type,
    periodStart: new Date(`${norm.start}T00:00:00.000Z`),
    periodEnd: new Date(`${norm.end}T00:00:00.000Z`),
    scope: input.scope,
    scopeVersion: input.scopeVersion,
    cohort: input.cohort ?? null,
    seriesKey: norm.seriesKey,
    inputHash: norm.inputHash,
    revision,
    supersedesReportId,
  } });
  const initialStatus = input.initialStatus ?? (norm.notes.length ? "INCOMPLETE" : "DRAFT");
  await tx.essoftAcademicReportEvent.create({ data: {
    id: randomUUID(), reportId: report.id, status: initialStatus,
    details: {
      source: "server", inputHash: norm.inputHash, qualityNotes: norm.notes,
      periodState: norm.end >= hcmcDate() ? "OPEN" : "CLOSED",
    } satisfies Prisma.InputJsonObject,
  } });
  return { row, status: initialStatus, generatedAt, created: true };
}

async function persistArtifact(tx: Prisma.TransactionClient, id: string, bytesInput: Uint8Array, filenameInput: string) {
  if (!(bytesInput instanceof Uint8Array) || bytesInput.byteLength === 0 || bytesInput.byteLength > REPORT_ARTIFACT_MAX_BYTES) throw new Error("report_artifact_size");
  const bytes = Buffer.from(bytesInput);
  const checksum = digest(bytes);
  const filename = safeFilename(filenameInput);
  const existing = await tx.essoftAcademicReportArtifact.findUnique({ where: { reportId: id }, select: { checksum: true } });
  if (existing) {
    if (existing.checksum !== checksum) throw new Error("report_artifact_immutable");
    return checksum;
  }
  await tx.essoftAcademicReportArtifact.create({ data: {
    reportId: id, bytes, checksum, filename,
    mediaType: XLSX_MEDIA_TYPE, sizeBytes: bytes.byteLength,
  } });
  return checksum;
}

async function finalizeInTransaction(tx: Prisma.TransactionClient, id: string, bytes: Uint8Array, filename: string) {
  const archive = await tx.essoftAcademicReportArchive.findUnique({ where: { reportId: id } });
  const report = await tx.essoftAcademicReport.findUnique({ where: { id }, select: { metadata: true } });
  if (!archive || !report || !report.metadata || typeof report.metadata !== "object" || Array.isArray(report.metadata)) throw new Error("report_not_found");
  const metadata = report.metadata as Prisma.InputJsonObject;
  const input: Pick<ReturnType<typeof normalized>, "start" | "end" | "notes" | "snapshotIds"> = {
    start: archive.periodStart.toISOString().slice(0, 10), end: archive.periodEnd.toISOString().slice(0, 10),
    notes: Array.isArray(metadata.dataQualityNotes) ? metadata.dataQualityNotes : [],
    snapshotIds: Array.isArray(metadata.snapshotIds) ? metadata.snapshotIds : [],
  };
  if (!finalizationAllowed(metadata, input)) throw new Error("report_not_finalizable");
  await lockSeries(tx, archive.seriesKey);
  const status = await statusFor(tx, id);
  if (status === "FINALIZED" || status === "SUPERSEDED") {
    const artifact = await tx.essoftAcademicReportArtifact.findUnique({ where: { reportId: id }, select: { checksum: true } });
    if (!artifact) throw new Error("report_artifact_missing");
    return { id, status, checksum: artifact.checksum };
  }
  if (status !== "DRAFT") throw new Error("report_not_finalizable");
  const checksum = await persistArtifact(tx, id, bytes, filename);
  await tx.essoftAcademicReportEvent.create({ data: {
    id: randomUUID(), reportId: id, status: "FINALIZED",
    details: { checksum, sizeBytes: bytes.byteLength } satisfies Prisma.InputJsonObject,
  } });
  return { id, status: "FINALIZED" as const, checksum };
}

function assertExportAttempt(input: ReportExportAttempt) {
  if (!/^[0-9a-f-]{36}$/.test(input.attemptId) || !/^[0-9a-f]{64}$/.test(input.seriesKey) || !/^[0-9a-f]{64}$/.test(input.inputHash)) {
    throw new Error("report_export_attempt");
  }
}

async function lockExportAttempt(tx: Prisma.TransactionClient, attemptId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${attemptId}, 1))`;
}

async function appendPersistedExportAttempt(
  tx: Prisma.TransactionClient,
  attempt: ReportExportAttempt,
  reportId: string,
  checksum: string,
) {
  assertExportAttempt(attempt);
  await lockExportAttempt(tx, attempt.attemptId);
  const started = await tx.essoftAcademicReportExportEvent.findFirst({
    where: { attemptId: attempt.attemptId, eventType: "STARTED" },
  });
  if (!started || started.seriesKey !== attempt.seriesKey || started.inputHash !== attempt.inputHash) {
    throw new Error("report_export_attempt_mismatch");
  }
  const archive = await tx.essoftAcademicReportArchive.findUnique({
    where: { reportId }, select: { seriesKey: true, inputHash: true },
  });
  if (!archive || archive.seriesKey !== attempt.seriesKey || archive.inputHash !== attempt.inputHash) {
    throw new Error("report_export_report_mismatch");
  }
  const existing = await tx.essoftAcademicReportExportEvent.findFirst({
    where: { attemptId: attempt.attemptId, eventType: { in: ["PERSISTED", "FAILED"] } },
  });
  if (existing?.eventType === "PERSISTED") {
    if (existing.reportId !== reportId || (existing.details as { checksum?: string }).checksum !== checksum) {
      throw new Error("report_export_persisted_mismatch");
    }
    return existing;
  }
  if (existing) throw new Error("report_export_attempt_failed");
  return tx.essoftAcademicReportExportEvent.create({ data: {
    id: randomUUID(), attemptId: attempt.attemptId, eventType: "PERSISTED", reportId,
    seriesKey: attempt.seriesKey, inputHash: attempt.inputHash,
    details: { checksum },
  } });
}

async function appendFailedExportAttempt(
  tx: Prisma.TransactionClient,
  input: ReportExportAttempt & { errorCode?: string },
) {
  assertExportAttempt(input);
  await lockExportAttempt(tx, input.attemptId);
  const started = await tx.essoftAcademicReportExportEvent.findFirst({
    where: { attemptId: input.attemptId, eventType: "STARTED" },
  });
  if (!started || started.seriesKey !== input.seriesKey || started.inputHash !== input.inputHash) {
    throw new Error("report_export_attempt_mismatch");
  }
  const existing = await tx.essoftAcademicReportExportEvent.findFirst({
    where: { attemptId: input.attemptId, eventType: { in: ["PERSISTED", "FAILED"] } },
  });
  if (existing) return existing;
  return tx.essoftAcademicReportExportEvent.create({ data: {
    id: randomUUID(), attemptId: input.attemptId, eventType: "FAILED",
    reportId: null, seriesKey: input.seriesKey, inputHash: input.inputHash,
    details: { errorCode: input.errorCode ?? "export_failed" },
  } });
}

export async function createReportDraft(input: CreateReportDraftInput): Promise<SaveResult> {
  const result = await serializableRetry(() => prisma.$transaction(async (tx) => createDraftInTransaction(tx, input), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  return { id: result.row.reportId, revision: result.row.revision, status: result.status, generatedAt: result.generatedAt };
}

export async function finalizeReport(input: { id: string; bytes: Uint8Array; filename: string }): Promise<SaveResult> {
  return serializableRetry(() => prisma.$transaction(async (tx) => {
    const row = await tx.essoftAcademicReportArchive.findUnique({ where: { reportId: input.id }, select: { revision: true, report: { select: { generatedAt: true } } } });
    if (!row) throw new Error("report_not_found");
    const result = await finalizeInTransaction(tx, input.id, input.bytes, input.filename);
    return { ...result, revision: row.revision, generatedAt: row.report.generatedAt };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
}

export async function createReportWithArtifact(input: CreateReportArtifactInput): Promise<SaveResult> {
  const result = await serializableRetry(() => prisma.$transaction(async (tx) => {
    const draft = await createDraftInTransaction(tx, { ...input, initialStatus: "DRAFT" });
    if (draft.status === "INCOMPLETE") {
      if (input.exportAttempt) await appendFailedExportAttempt(tx, { ...input.exportAttempt, errorCode: "report_incomplete" });
      return { id: draft.row.reportId, revision: draft.row.revision, status: draft.status, generatedAt: draft.generatedAt };
    }
    const report = await tx.essoftAcademicReport.findUniqueOrThrow({ where: { id: draft.row.reportId }, select: { generatedAt: true } });
    const context = { id: draft.row.reportId, revision: draft.row.revision, supersedesReportId: draft.row.supersedesReportId, generatedAt: report.generatedAt };
    if (draft.status === "FINALIZED" || draft.status === "SUPERSEDED") {
      if (draft.status === "SUPERSEDED") throw new Error("report_input_superseded");
      const artifact = await tx.essoftAcademicReportArtifact.findUnique({ where: { reportId: draft.row.reportId }, select: { checksum: true } });
      if (!artifact) throw new Error("report_artifact_missing");
      if (input.exportAttempt) {
        await appendPersistedExportAttempt(tx, input.exportAttempt, draft.row.reportId, artifact.checksum);
      }
      return { id: draft.row.reportId, revision: draft.row.revision, status: draft.status, checksum: artifact.checksum, generatedAt: report.generatedAt };
    }
    if (!finalizationAllowed({ ...input.metadata, reportType: input.type }, normalized(input))) throw new Error("report_not_finalizable");
    const bytes = input.render ? await input.render(context) : input.bytes!;
    const filename = typeof input.filename === "function" ? input.filename(context) : input.filename;
    const finalized = await finalizeInTransaction(tx, draft.row.reportId, bytes, filename);
    if (input.exportAttempt) {
      await appendPersistedExportAttempt(tx, input.exportAttempt, draft.row.reportId, finalized.checksum!);
    }
    return { ...finalized, revision: draft.row.revision, generatedAt: report.generatedAt };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 }));
  return result;
}

export async function getReport(id: string) {
  const row = await prisma.essoftAcademicReportArchive.findUnique({
    where: { reportId: id },
    include: { report: true, artifact: { select: { checksum: true, filename: true, mediaType: true, sizeBytes: true } } },
  });
  if (!row) return null;
  const [events, newerFinalizedRevision] = await Promise.all([
    prisma.essoftAcademicReportEvent.findMany({ where: { reportId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.essoftAcademicReportArchive.findFirst({
      where: {
        seriesKey: row.seriesKey,
        revision: { gt: row.revision },
        events: { some: { status: "FINALIZED" } },
      },
      orderBy: { revision: "desc" },
      select: { reportId: true, revision: true },
    }),
  ]);
  const status = await prisma.$transaction((tx) => statusFor(tx, id));
  return {
    id: row.reportId, generatedAt: row.report.generatedAt, metadata: row.report.metadata,
    type: row.reportType as ReportType, periodStart: row.periodStart, periodEnd: row.periodEnd,
    scope: row.scope, scopeVersion: row.scopeVersion, cohort: row.cohort, revision: row.revision,
    supersedesReportId: row.supersedesReportId, inputHash: row.inputHash, status,
    periodState: row.periodEnd.toISOString().slice(0, 10) < hcmcDate() ? "CLOSED" : "OPEN",
    checksum: row.artifact?.checksum ?? null, filename: row.artifact?.filename ?? null,
    mediaType: row.artifact?.mediaType ?? null, sizeBytes: row.artifact?.sizeBytes ?? null,
    newerFinalizedRevision: newerFinalizedRevision
      ? { id: newerFinalizedRevision.reportId, revision: newerFinalizedRevision.revision }
      : null,
    lifecycle: events.map(({ id: eventId, status: eventStatus, createdAt, details }) => ({ id: eventId, status: eventStatus, createdAt, details })),
  };
}

export async function getReportArtifact(id: string) {
  const artifact = await prisma.essoftAcademicReportArtifact.findUnique({ where: { reportId: id } });
  if (!artifact) return null;
  if (artifact.bytes.byteLength !== artifact.sizeBytes || digest(artifact.bytes) !== artifact.checksum) throw new Error("report_artifact_corrupt");
  return { bytes: Buffer.from(artifact.bytes), checksum: artifact.checksum, filename: artifact.filename, mediaType: artifact.mediaType };
}

export async function listReports(input: { type?: ReportType; scope?: string; year?: string; limit?: number; cursor?: string } = {}) {
  const take = Math.min(100, Math.max(1, Math.floor(input.limit ?? 50)));
  const cursor = input.cursor ? await prisma.essoftAcademicReportArchive.findUnique({
    where: { reportId: input.cursor }, select: { reportId: true, scope: true, reportType: true, periodStart: true },
  }) : null;
  if (input.cursor && !cursor) throw new Error("report_cursor");
  if (cursor && (input.scope && cursor.scope !== input.scope || input.type && cursor.reportType !== input.type ||
    input.year && cursor.periodStart.toISOString().slice(0, 4) !== input.year)) throw new Error("report_cursor_filter_mismatch");
  const filters: Prisma.EssoftAcademicReportArchiveWhereInput[] = [];
  if (input.type) filters.push({ reportType: input.type });
  if (input.scope) filters.push({ scope: input.scope });
  if (input.year) {
    if (!/^\d{4}$/.test(input.year)) throw new Error("report_year");
    filters.push({ periodStart: { gte: new Date(`${input.year}-01-01T00:00:00Z`), lt: new Date(`${Number(input.year) + 1}-01-01T00:00:00Z`) } });
  }
  if (cursor) {
    const pinned = await prisma.essoftAcademicReport.findUniqueOrThrow({ where: { id: cursor.reportId }, select: { generatedAt: true } });
    filters.push({ OR: [
      { report: { generatedAt: { lt: pinned.generatedAt } } },
      { report: { generatedAt: pinned.generatedAt }, reportId: { lt: cursor.reportId } },
    ] });
  }
  const rows = await prisma.essoftAcademicReportArchive.findMany({
    where: filters.length ? { AND: filters } : {},
    include: { report: { select: { generatedAt: true, metadata: true } }, artifact: { select: { checksum: true, filename: true, sizeBytes: true } } },
    orderBy: [{ report: { generatedAt: "desc" } }, { reportId: "desc" }], take: take + 1,
  });
  const hasMore = rows.length > take;
  const page = rows.slice(0, take);
  const eventRows = await prisma.essoftAcademicReportEvent.findMany({ where: { reportId: { in: page.map((row) => row.reportId) } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const latest = new Map<string, string>();
  for (const event of eventRows) {
    if (event.status === "FINALIZED" || event.status === "INCOMPLETE" && latest.get(event.reportId) !== "FINALIZED" || !latest.has(event.reportId)) {
      latest.set(event.reportId, event.status);
    }
  }
  const superseded = new Set((await prisma.essoftAcademicReportArchive.findMany({ where: { supersedesReportId: { in: page.map((row) => row.reportId) }, events: { some: { status: "FINALIZED" } } }, select: { supersedesReportId: true } })).flatMap((row) => row.supersedesReportId ? [row.supersedesReportId] : []));
  return {
    reports: page.map((row) => ({
      id: row.reportId, generatedAt: row.report.generatedAt, metadata: row.report.metadata,
      type: row.reportType as ReportType, periodStart: row.periodStart, periodEnd: row.periodEnd,
      scope: row.scope, scopeVersion: row.scopeVersion, cohort: row.cohort, revision: row.revision,
      periodState: row.periodEnd.toISOString().slice(0, 10) < hcmcDate() ? "CLOSED" : "OPEN",
      supersedesReportId: row.supersedesReportId, inputHash: row.inputHash,
      status: (superseded.has(row.reportId) ? "SUPERSEDED" : latest.get(row.reportId) ?? "INCOMPLETE") as ReportStatus,
      checksum: row.artifact?.checksum ?? null, filename: row.artifact?.filename ?? null, sizeBytes: row.artifact?.sizeBytes ?? null,
    })),
    nextCursor: hasMore ? page.at(-1)!.reportId : null,
  };
}

export async function reconcileReports(options: { cursor?: string; limit?: number } = {}) {
  const take = Math.min(50, Math.max(1, Math.floor(options.limit ?? 25)));
  const cursor = options.cursor ? await prisma.essoftAcademicReportArchive.findUnique({ where: { reportId: options.cursor }, include: { report: { select: { generatedAt: true } } } }) : null;
  if (options.cursor && !cursor) throw new Error("report_cursor");
  const rows = await prisma.essoftAcademicReportArchive.findMany({
    where: {
      events: { some: { status: "FINALIZED" } },
      ...(cursor ? { OR: [
        { report: { generatedAt: { lt: cursor.report.generatedAt } } },
        { report: { generatedAt: cursor.report.generatedAt }, reportId: { lt: cursor.reportId } },
      ] } : {}),
    },
    include: { report: { select: { generatedAt: true } } },
    orderBy: [{ report: { generatedAt: "desc" } }, { reportId: "desc" }], take: take + 1,
  });
  const hasMore = rows.length > take;
  const page = rows.slice(0, take);
  const findings: { id: string; issue: "ARTIFACT_MISSING" | "ARTIFACT_CHECKSUM_MISMATCH" }[] = [];
  for (const row of page) {
    const artifact = await prisma.essoftAcademicReportArtifact.findUnique({ where: { reportId: row.reportId } });
    if (!artifact) findings.push({ id: row.reportId, issue: "ARTIFACT_MISSING" });
    else if (artifact.bytes.byteLength !== artifact.sizeBytes || digest(artifact.bytes) !== artifact.checksum) findings.push({ id: row.reportId, issue: "ARTIFACT_CHECKSUM_MISMATCH" });
  }
  return { checked: page.length, findings, nextCursor: hasMore ? page.at(-1)!.reportId : null };
}

export async function startReportExportAttempt(input: CreateReportInput): Promise<{ attemptId: string; seriesKey: string; inputHash: string }> {
  const normalizedInput = normalized(input);
  const attemptId = randomUUID();
  await prisma.essoftAcademicReportExportEvent.create({ data: {
    id: randomUUID(), attemptId, eventType: "STARTED", reportId: null,
    seriesKey: normalizedInput.seriesKey, inputHash: normalizedInput.inputHash,
    details: { sizeLimitBytes: REPORT_ARTIFACT_MAX_BYTES } satisfies Prisma.InputJsonObject,
  } });
  return { attemptId, seriesKey: normalizedInput.seriesKey, inputHash: normalizedInput.inputHash };
}

export async function finishReportExportAttempt(input: {
  attemptId: string;
  seriesKey: string;
  inputHash: string;
  status: "FAILED";
  errorCode?: string;
}) {
  return serializableRetry(() => prisma.$transaction(
    (tx) => appendFailedExportAttempt(tx, input),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  ));
}

export async function listReportExportAttempts(input: { limit?: number; cursor?: string } = {}) {
  const take = Math.min(100, Math.max(1, Math.floor(input.limit ?? 50)));
  const rows = await prisma.essoftAcademicReportExportEvent.findMany({
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: take + 1,
  });
  const hasMore = rows.length > take;
  const page = rows.slice(0, take);
  const attemptIds = [...new Set(page.map((event) => event.attemptId))];
  const terminal = new Set((await prisma.essoftAcademicReportExportEvent.findMany({
    where: { attemptId: { in: attemptIds }, eventType: { in: ["FAILED", "PERSISTED"] } },
    select: { attemptId: true },
  })).map((event) => event.attemptId));
  const staleBefore = Date.now() - REPORT_EXPORT_STALE_AFTER_MS;
  return {
    events: page.map((event) => ({
      ...event,
      stale: event.eventType === "STARTED" && !terminal.has(event.attemptId) && event.createdAt.getTime() <= staleBefore,
    })),
    nextCursor: hasMore ? page.at(-1)!.id : null,
  };
}

type ReportGenerationInput = {
  type: ReportType;
  periodStart: string;
  periodEnd: string;
  cohort?: number | null;
  calendarYear?: string;
  calendarCode?: string;
};

function localToday(): string { return hcmcDate(); }

export async function generateAcademicReport(input: ReportGenerationInput) {
  const [history, academic, periods, calendarModule] = await Promise.all([
    import("@/lib/essoft-history"), import("@/lib/academic"), import("@/lib/academic-periods"), import("@/lib/academic-calendar"),
  ]);
  const { listObservations, loadObservations } = history;
  const { rows: summaryRows, invalidPeriods, sum } = academic;
  const { day, validDate, comparison } = periods;
  if (!validDate(input.periodStart) || !validDate(input.periodEnd) || input.periodEnd < input.periodStart) throw new Error("report_period");
  if (input.type === "WEEKLY" && (new Date(`${input.periodStart}T00:00:00Z`).getUTCDay() !== 1 || (Date.parse(input.periodEnd) - Date.parse(input.periodStart)) / 86400000 !== 6)) throw new Error("report_week_bounds");
  if (input.type === "MONTHLY") {
    const nextMonth = new Date(`${input.periodStart}T00:00:00Z`);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
    nextMonth.setUTCDate(0);
    if (input.periodStart.slice(8) !== "01" || input.periodEnd !== nextMonth.toISOString().slice(0, 10)) throw new Error("report_month_bounds");
  }
  const observedThrough = Date.now();
  const observations = (await listObservations()).filter((observation) => Date.parse(observation.at) <= observedThrough);
  const candidates = observations.filter((observation) => {
    const local = day(observation.at);
    return local >= input.periodStart && local <= input.periodEnd;
  });
  const first = candidates[0] ?? null;
  const last = candidates.at(-1) ?? null;
  const selected = [...new Map([first, last].filter((item): item is NonNullable<typeof item> => !!item).map((item) => [item.id, item])).values()];
  const summaries = new Map((await loadObservations(selected.map((observation) => observation.id))).map((item) => [item.id, item.summary]));
  const cohort = input.cohort ?? null;
  let calendarVersion: string | null = null;
  let calendarStatus = input.type === "SEMESTER" || input.type === "ACADEMIC_YEAR" ? "UNVERIFIED" : "NOT_REQUIRED";
  const calendarNotes: string[] = [];
  let selectedCalendar: import("@/lib/academic-periods").Calendar | null = null;
  if (input.type === "SEMESTER" || input.type === "ACADEMIC_YEAR") {
    const raw = process.env.ESSOFT_ACADEMIC_CALENDAR;
    const validation = calendarModule.parseAcademicCalendar(raw);
    const entry = validation.entries.find((item) =>
      item.cohort === cohort && item.start === input.periodStart && item.end === input.periodEnd &&
      (input.type === "ACADEMIC_YEAR" ? item.code === "YEAR" : item.code !== "YEAR") &&
      (!input.calendarYear || item.year === input.calendarYear) && (!input.calendarCode || item.code === input.calendarCode));
    if (entry && entry.verified && entry.source?.trim() && validation.issues.length === 0) {
      calendarStatus = "VERIFIED";
      calendarVersion = digest(canonical(entry));
      selectedCalendar = entry;
    } else {
      calendarNotes.push("Lịch học kỳ/năm học chưa được xác minh bằng nguồn có thẩm quyền");
    }
  }
  const metricVersion = new Set(selected.map((observation) => observation.version));
  const schemaVersion = new Set(selected.map((observation) => observation.schema));
  const notes = [...calendarNotes];
  if (!first || !last || first.id === last.id) notes.push("Thiếu hai snapshot độc lập trong kỳ");
  if (selected.some((observation) => !["ok", "unchanged"].includes(observation.status ?? ""))) notes.push("Snapshot có trạng thái không đầy đủ");
  if (metricVersion.size !== 1 || schemaVersion.size !== 1) notes.push("Snapshot khác phiên bản metric hoặc schema");
  const points = selected.map((observation) => {
    const summary = summaries.get(observation.id);
    if (!summary) throw new Error("report_snapshot_unavailable");
    const allRows = summaryRows(summary as SummaryPayload);
    const filtered = allRows.filter((row) => cohort === null || row.cohort === cohort);
    const invalid = invalidPeriods(summary as SummaryPayload);
    if (allRows.length !== 67 || filtered.length === 0) notes.push("Snapshot không đủ phạm vi lớp được phê duyệt");
    if (invalid !== null && invalid > 0) notes.push("Snapshot có chỉ báo chất lượng dữ liệu cần xem xét");
    const sourceStatus = (summary as SummaryPayload).meta.source_status;
    if (sourceStatus.qlsinhvien !== "ok" || sourceStatus.nhapdiem !== "ok" || sourceStatus.klgd !== "ok") {
      notes.push("Nguồn dữ liệu snapshot chưa đầy đủ");
    }
    return {
      label: day(observation.at), start: input.periodStart, end: input.periodEnd,
      open: input.periodEnd >= localToday(), obs: observation, rows: filtered, sourceRows: allRows, invalid,
    };
  });
  if (points.length === 2) {
    const result = comparison(points[0], points[1], "active");
    if (result.reason) notes.push(`Không thể xác minh tính tương thích của hai snapshot: ${result.reason}`);
  }
  const uniqueNotes = [...new Set(notes)];
  const generatedAt = new Date();
  const mode = input.type === "WEEKLY" ? "WEEKLY" : input.type === "MONTHLY" ? "MONTHLY" : input.type === "SEMESTER" ? "SEMESTER" : input.type === "ACADEMIC_YEAR" ? "ACADEMIC_YEAR" : "CUSTOM_RANGE";
  const snapshotIds = selected.map((item) => item.id);
  const snapshotHashes = selected.map((item) => item.contentHash);
  const currentTotals = points.at(-1) ? sum(points.at(-1)!.rows) : null;
  const metadata: Prisma.InputJsonObject = {
    mode, metric: "active", cohort, calendarStatus,
    periodState: input.periodEnd >= localToday() ? "OPEN" : "CLOSED",
    calendar: selectedCalendar ? {
      year: selectedCalendar.year, code: selectedCalendar.code, cohort: selectedCalendar.cohort,
      start: selectedCalendar.start, end: selectedCalendar.end, source: selectedCalendar.source ?? null,
      verified: selectedCalendar.verified,
    } : null,
    periods: points.map((point) => ({ label: point.label, start: point.start, end: point.end, open: point.open, obs: point.obs ? {
      id: point.obs.id, at: point.obs.at, imported: point.obs.imported, contentHash: point.obs.contentHash,
      schema: point.obs.schema, version: point.obs.version,
    } : null })),
    classes: [...new Set(points.flatMap((point) => point.rows.map((row) => row.id)))].sort((a, b) => a - b),
    classCount: points.at(-1)?.rows.length ?? null,
    studentCount: currentTotals?.total ?? null,
    activeCount: currentTotals?.active ?? null,
    finalizationEligible: uniqueNotes.length === 0 && points.length === 2,
    dataQualityNotes: uniqueNotes,
  };
  const saveInput: CreateReportInput = {
    type: input.type, periodStart: input.periodStart, periodEnd: input.periodEnd,
    scope: SUMMARY_SCOPE, scopeVersion: REPORT_SCOPE_VERSION, cohort,
    snapshotIds, snapshotHashes, metricVersion: [...metricVersion].sort().join(",") || "unknown",
    templateVersion: REPORT_TEMPLATE_VERSION, calendarVersion,
    qualityNotes: uniqueNotes, metadata, generatedAt,
  };
  if (!metadata.finalizationEligible || input.periodEnd >= localToday()) {
    const result = await createReportDraft({ ...saveInput, initialStatus: input.periodEnd >= localToday() ? "DRAFT" : "INCOMPLETE" });
    return { ...result, qualityNotes: uniqueNotes, snapshotIds };
  }
  const attempt = await startReportExportAttempt(saveInput);
  let result: SaveResult;
  try {
    result = await createReportWithArtifact({
    ...saveInput,
    exportAttempt: attempt,
    filename: ({ revision }) => `DNU-FIC-${input.type}-R${revision}-${input.periodStart.replaceAll("-", "")}.xlsx`,
    render: async ({ id, revision, supersedesReportId, generatedAt: pinnedGeneratedAt }) => {
      const { historyBook } = await import("@/lib/historical-excel");
      const workbook = await historyBook(points, "active", {
        id, generated: pinnedGeneratedAt.toISOString(), reportType: input.type,
        periodStart: input.periodStart, periodEnd: input.periodEnd, scope: SUMMARY_SCOPE,
        scopeLabel: cohort === null ? "Toàn khoa CNTT · K15–K20" : `Khóa K${cohort}`,
        scopeVersion: REPORT_SCOPE_VERSION, cohort, calendarVersion,
        status: "FINALIZED", metricVersion: [...metricVersion].sort().join(","),
        templateVersion: REPORT_TEMPLATE_VERSION, revision, supersedesReportId,
        dataQualityNotes: uniqueNotes,
      }, mode);
      return Buffer.from(await workbook.xlsx.writeBuffer());
    },
    });
  } catch (error) {
    // If the database cannot confirm the terminal event, leave STARTED visible for stale reconciliation.
    const failedEvent = await finishReportExportAttempt({
      ...attempt,
      status: "FAILED", errorCode: error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "render_or_persistence_failed",
    }).catch(() => null);
    if (failedEvent?.eventType === "PERSISTED" && failedEvent.reportId) {
      const persisted = await getReport(failedEvent.reportId);
      if (persisted?.checksum) {
        return {
          id: persisted.id,
          revision: persisted.revision,
          status: persisted.status,
          generatedAt: persisted.generatedAt,
          checksum: persisted.checksum,
          qualityNotes: uniqueNotes,
          snapshotIds,
        };
      }
    }
    throw error;
  }
  return { ...result, qualityNotes: uniqueNotes, snapshotIds };
}
