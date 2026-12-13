import { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { canRead, pilot, roster } from "@/lib/essoft";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const headers = {"Cache-Control": "private, no-store"};
  const deny = (status: number) => new Response(null, {status, headers});
  const auth = await getAuthContext(req);
  if (!auth) return deny(401);
  if (!canRead(auth)) return deny(403);
  try {
    const config = pilot(process.env);
    if (!config.storage || !config.publish) return deny(403);
    const row = await prisma.essoftRoster.findUnique({where: {scope: config.scope}});
    if (!row) return deny(404);
    return Response.json({
      sourceAt: row.sourceAt, syncedAt: row.syncedAt, students: roster.parse(row.students),
    }, {headers});
  } catch {
    return deny(503);
  }
}
