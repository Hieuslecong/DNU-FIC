import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { listPermittedReports } from "@/services/reporting/report-registry";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập để xem danh mục báo cáo.", requestId);
  }

  return NextResponse.json({
    reports: listPermittedReports(auth),
  });
}
