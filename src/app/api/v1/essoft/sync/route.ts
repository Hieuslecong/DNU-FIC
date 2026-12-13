import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { importAcademicSnapshot, collectionSchema, attemptSchema, recordAttempt } from "@/lib/essoft-history";
import {
  matchesBearerToken,
  parseSummaryPayload,
  summaryIngestEnabled,
  summaryPublishEnabled,
} from "@/lib/essoft-summary";
import { runDueAcademicReports } from "@/lib/report-scheduler";

const MAX_BODY_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const requestId = crypto.randomUUID();
  const headers = { "Cache-Control": "no-store" };
  const deny = (status: number, code: string, message: string) =>
    NextResponse.json({ code, message, request_id: requestId }, { status, headers });

  if (!summaryIngestEnabled()) return deny(403, "SYNC_DISABLED", "ESSoft summary ingest is disabled.");
  const expected = process.env.DNU_FIC_SYNC_TOKEN!;
  if (!matchesBearerToken(req.headers.get("authorization"), expected)) {
    return deny(401, "UNAUTHORIZED", "Invalid service authorization.");
  }
  const modes = req.nextUrl.searchParams.getAll("mode");
  const mode = modes[0] ?? "commit";
  if (modes.length > 1 || (mode !== "validate" && mode !== "dry-run" && mode !== "commit" && mode !== "attempt" && mode !== "reports")) {
    return deny(400, "INVALID_MODE", "Unknown sync mode.");
  }
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return deny(415, "UNSUPPORTED_MEDIA_TYPE", "JSON content type required.");
  }
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return deny(413, "PAYLOAD_TOO_LARGE", "Payload exceeds the size limit.");

  let raw: string;
  try {
    const reader = req.body?.getReader();
    if (!reader) return deny(400, "INVALID_BODY", "Missing request body.");
    let length = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return deny(413, "PAYLOAD_TOO_LARGE", "Payload exceeds the size limit.");
      }
      chunks.push(chunk.value);
    }
    raw = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    return deny(400, "INVALID_BODY", "Unable to read request body.");
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return deny(400, "INVALID_JSON", "Request body is not valid JSON.");
  }

  if (mode === "reports") {
    if (!summaryPublishEnabled()) return deny(403, "REPORTS_DISABLED", "Academic report generation is disabled.");
    if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson) || Object.keys(parsedJson).length !== 0) {
      return deny(422, "INVALID_REPORT_CHECK", "Report check accepts an empty JSON object only.");
    }
    try {
      const counts = await runDueAcademicReports();
      return NextResponse.json({ mode, scheduled: true, counts, request_id: requestId }, { headers });
    } catch {
      return deny(503, "REPORT_CHECK_UNAVAILABLE", "Scheduled reports could not be checked.");
    }
  }

  const conflict = () => deny(409, "RUN_ID_CONFLICT", "Run ID already used for another result.");
  if (mode === "attempt") {
    const attempt = attemptSchema.safeParse(parsedJson);
    if (!attempt.success || +attempt.data.endedAt > Date.now() + 300_000) return deny(422, "INVALID_ATTEMPT", "Invalid collection metadata.");
    try {
      const result = await recordAttempt(attempt.data, requestId);
      if (!result) return conflict();
      return NextResponse.json({ ...result, request_id: requestId }, { headers });
    } catch {
      return deny(503, "SYNC_UNAVAILABLE", "Attempt could not be stored.");
    }
  }

  let payload: ReturnType<typeof parseSummaryPayload>;
  try {
    payload = parseSummaryPayload(parsedJson);
  } catch {
    return deny(422, "INVALID_SUMMARY", "Summary failed schema, scope, completeness, or privacy checks.");
  }

  try {
    const collection = collectionSchema.safeParse({
      runId: req.headers.get("x-run-id") ?? undefined,
      startedAt: req.headers.get("x-collection-started-at") ?? undefined,
      endedAt: req.headers.get("x-collection-ended-at") ?? undefined,
    });
    const end = Date.parse(payload.meta.generated_at);
    if (!collection.success || end > Date.now() + 300_000 || (collection.data.startedAt && +collection.data.startedAt > end) ||
        (collection.data.endedAt && +collection.data.endedAt !== end)) {
      return deny(422, "INVALID_COLLECTION", "Invalid collection metadata.");
    }
    const result = await importAcademicSnapshot(payload, mode, requestId, collection.data);
    if ("conflict" in result) return conflict();
    if (mode === "commit" && "stale" in result && result.stale) {
      return deny(409, "STALE_SNAPSHOT", "A newer or conflicting snapshot is already stored.");
    }
    return NextResponse.json({ ...result, request_id: requestId }, { headers });
  } catch {
    return deny(503, "SYNC_UNAVAILABLE", "Summary could not be stored.");
  }
}
