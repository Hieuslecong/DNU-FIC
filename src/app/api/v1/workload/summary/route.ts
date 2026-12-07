import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { computeSemesterWorkloadReport } from "@/services/workload/workload-service";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const academicYearId = sp.get("academic_year_id")?.trim() || null;
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw && Number.isFinite(Number(weekNoRaw)) ? Number(weekNoRaw) : null;
  const departmentId = sp.get("department_id")?.trim() || null;
  const m1Status = sp.get("m1_status")?.trim() || null;
  const statusFilter = sp.get("status_filter")?.trim() || null;

  const report = await computeSemesterWorkloadReport({
    auth,
    semesterId,
    academicYearId,
    weekNo,
    departmentId,
    m1Status,
    statusFilter,
  });

  if (report.forbidden) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền truy cập dữ liệu giờ giảng ngoài khoa.", requestId);
  }

  return NextResponse.json(report);
}
