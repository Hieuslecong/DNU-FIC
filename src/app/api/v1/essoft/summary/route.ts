import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { canRead } from "@/lib/essoft";
import { summaryPublishEnabled } from "@/lib/essoft-summary";
import { readAcademicSnapshot } from "@/lib/essoft-history";

async function respond(req: NextRequest, check: boolean) {
  const headers = { "Cache-Control": "private, no-store" };
  const deny = (status: number) => new Response(null, { status, headers });
  try {
    const auth = await getAuthContext(req);
    if (!auth) return deny(401);
    const reader = process.env.ESSOFT_ACADEMIC_READER_ID?.trim();
    if (!reader || auth.user.id !== reader || !canRead(auth) || !summaryPublishEnabled()) return deny(403);
    const query = req.nextUrl.searchParams;
    const hash = query.get("hash");
    const mode = query.get("mode");
    if (hash !== null && (!/^[a-f0-9]{64}$/.test(hash) || query.getAll("hash").length !== 1)) return deny(400);
    if (check && (query.getAll("mode").length !== 1 || (mode !== "validate" && mode !== "dry-run"))) return deny(400);
    const selected = await readAcademicSnapshot(hash);
    if (!selected) return deny(404);
    if (!check) return NextResponse.json(selected, { headers });
    const duplicate = selected.hash === selected.history[0].hash;
    return NextResponse.json({
      valid: true, mode, hash: selected.hash, sourceAt: selected.sourceAt, stored: false,
      duplicate, stale: !duplicate, anomalies: selected.summary.anomalies,
    }, { headers });
  } catch {
    return deny(503);
  }
}

export function GET(req: NextRequest) { return respond(req, false); }
export function POST(req: NextRequest) { return respond(req, true); }
