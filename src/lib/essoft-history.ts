import { Prisma, type EssoftObservation } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AcademicSnapshot, parseStoredSnapshot, snapshotHash, SUMMARY_SCOPE as scope } from "@/lib/essoft-summary";

const newest = [{ endedAt: "desc" }, { id: "desc" }] as const;
const latest = { where: { scope }, orderBy: [...newest] };

function observation(row: EssoftObservation) {
  return {
    id: row.id, at: row.endedAt.toISOString(), imported: row.importedAt.toISOString(),
    version: row.metricVersion, schema: row.schemaVersion, contentHash: row.contentHash,
    startedAt: row.startedAt?.toISOString() ?? null, previousId: row.previousId,
    sourceUpdatedAt: row.sourceUpdatedAt?.toISOString() ?? null,
    scope: row.scope, status: row.status as "ok" | "unchanged",
    classCount: row.classCount, studentCount: row.studentCount, anomalyCount: row.anomalyCount,
  };
}

export async function listObservations() {
  return (await prisma.essoftObservation.findMany(latest)).reverse().map(observation);
}

export async function listAttempts() {
  const rows = await prisma.essoftCollectionAttempt.findMany({
    where: { scope }, orderBy: { endedAt: "desc" }, take: 100,
  });
  return rows.map(row => ({
    runId: row.runId, reason: row.reason, status: row.status as "failed" | "partial",
    startedAt: row.startedAt?.toISOString() ?? null, endedAt: row.endedAt.toISOString(),
    imported: row.importedAt.toISOString(),
  }));
}

export async function loadObservations(ids: string[]) {
  if (!ids.length) return [];
  const rows = await prisma.essoftObservation.findMany({ where: { scope, id: { in: ids } } });
  const hashes = [...new Set(rows.map(row => row.payloadHash))];
  const documents = await prisma.essoftSummaryHistory.findMany({
    where: { scope, hash: { in: hashes } }, select: { hash: true, payload: true },
  });
  const snapshots = new Map(documents.map(doc => [doc.hash, parseStoredSnapshot(doc.payload)]));
  const byId = new Map(rows.map(row => [row.id, row]));
  return ids.flatMap(id => {
    const row = byId.get(id);
    if (!row) return [];
    const payload = snapshots.get(row.payloadHash);
    if (!payload || Date.parse(row.generatedAt) !== row.endedAt.getTime()) throw new Error("Snapshot reference mismatch");
    const summary = { ...payload, meta: { ...payload.meta, generated_at: row.generatedAt } };
    if (snapshotHash(summary) !== id) throw new Error("Snapshot hash mismatch");
    return [{ id, summary }];
  });
}

export async function readAcademicSnapshot(requestedHash: string | null) {
  // All referenced rows are immutable, so readers need no transaction or locks.
  const rows = await prisma.essoftObservation.findMany({ ...latest, take: 100 });
  if (!rows.length) return null;
  const row = requestedHash ? rows.find(item => item.id === requestedHash) ??
    await prisma.essoftObservation.findUnique({ where: { id: requestedHash, scope } }) : rows[0];
  if (!row) return null;
  const [{ summary }] = await loadObservations([row.id]);
  const history = rows.map(item => ({
    hash: item.id, sourceAt: item.endedAt, syncedAt: item.importedAt,
    class_count: item.classCount, student_count: item.studentCount,
  }));
  return { hash: row.id, sourceAt: row.endedAt, syncedAt: row.importedAt, summary, history };
}

const timestamp = z.string().datetime({ offset: true }).transform(value => new Date(value));
export const collectionSchema = z.object({
  runId: z.string().uuid().optional(),
  startedAt: timestamp.optional(),
  endedAt: timestamp.optional(),
});
export const attemptSchema = collectionSchema.extend({
  runId: z.string().uuid(), endedAt: timestamp,
  status: z.enum(["failed", "partial"]),
  reason: z.enum(["collection_failed", "incomplete", "validation_failed", "delivery_failed"]),
}).strict().refine(data => !data.startedAt || data.startedAt <= data.endedAt);

async function lock(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('essoft_summary'), hashtext(${scope}))::text`;
}

export async function recordAttempt(attempt: z.infer<typeof attemptSchema>, requestId: string) {
  const { runId, reason, status, startedAt, endedAt } = attempt;
  return prisma.$transaction(async tx => {
    await lock(tx);
    const prev = await tx.essoftCollectionAttempt.findUnique({ where: { runId } });
    if (prev && (prev.reason !== reason || prev.status !== status ||
        prev.startedAt?.getTime() !== startedAt?.getTime() || +prev.endedAt !== +endedAt)) return null;
    if (!prev) {
      if (await tx.essoftObservation.findUnique({ where: { runId } })) return null;
      await tx.essoftCollectionAttempt.create({ data: { ...attempt, scope } });
      await tx.auditLog.create({ data: {
        actorId: null, action: "ESSOFT_COLLECTION_ATTEMPT", entityType: "essoft_collection_attempt",
        entityId: runId, scope, requestId, redactedAfter: { status, reason },
      } });
    }
    return { mode: "attempt", stored: true, runId, duplicate: !!prev };
  });
}

export async function importAcademicSnapshot(payload: AcademicSnapshot, mode: "validate" | "dry-run" | "commit",
  requestId: string, collection: z.infer<typeof collectionSchema> = {}) {
  const hash = snapshotHash(payload);
  const contentHash = snapshotHash({ ...payload, meta: { ...payload.meta, generated_at: "" } });
  const sourceAt = new Date(payload.meta.generated_at);
  const result = { valid: true, mode, hash, contentHash, sourceAt, scope, stored: false, anomalies: payload.anomalies };
  if (mode === "validate") return result;

  return prisma.$transaction(async tx => {
    if (mode === "commit") await lock(tx);
    const prior = await tx.essoftObservation.findFirst(latest);
    const { runId, startedAt } = collection;
    if (runId) {
      const existing = await tx.essoftObservation.findUnique({ where: { runId } });
      if ((existing && (existing.id !== hash || existing.startedAt?.getTime() !== startedAt?.getTime())) ||
          await tx.essoftCollectionAttempt.findUnique({ where: { runId } })) return { ...result, conflict: true };
    }
    const duplicate = prior?.id === hash;
    const stale = !duplicate && !!prior && prior.endedAt >= sourceAt;
    if (mode === "dry-run" || stale || duplicate) {
      return { ...result, duplicate, stale, stored: mode === "commit" && duplicate };
    }
    const data = { scope, sourceAt, syncedAt: new Date(), payload: payload as Prisma.InputJsonValue };
    const reusable = await tx.essoftObservation.findFirst({ where: { scope, contentHash }, select: { payloadHash: true } });
    if (!reusable) await tx.essoftSummaryHistory.create({ data: { ...data, hash } });
    await tx.essoftObservation.create({ data: {
      id: hash, runId, startedAt, endedAt: sourceAt, importedAt: data.syncedAt, generatedAt: payload.meta.generated_at,
      payloadHash: reusable?.payloadHash ?? hash, contentHash, previousId: prior?.id, scope,
      status: prior?.contentHash === contentHash ? "unchanged" : "ok",
      schemaVersion: "2.0", metricVersion: "2.0", classCount: payload.summary.class_count,
      studentCount: payload.summary.student_count, anomalyCount: payload.anomalies.length,
    } });
    await tx.essoftAcademicSummary.upsert({ where: { scope }, create: data, update: data });
    await tx.auditLog.create({
      data: {
        actorId: null, action: "ESSOFT_SUMMARY_SYNC", entityType: "essoft_academic_summary",
        entityId: scope, scope, requestId,
        redactedBefore: prior ? { hash: prior.id } : undefined,
        redactedAfter: {
          hash, contentHash, class_count: payload.summary.class_count, student_count: payload.summary.student_count,
          generated_at: payload.meta.generated_at, anomaly_count: payload.anomalies.length,
        },
      },
    });
    return { ...result, stored: true, duplicate: false, stale: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
