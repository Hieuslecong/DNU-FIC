import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { queryFacultyDirectory } from "@/services/schedule/faculty-query";

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const semesterId = sp.get("semester_id")?.trim() || null;
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw ? Number(weekNoRaw) : null;
  const departmentId = sp.get("department_id")?.trim() || null;
  const m1Status = sp.get("m1_status")?.trim() || null;
  const q = sp.get("q")?.trim() || null;
  const sortBy = sp.get("sort_by")?.trim() || null;
  const sortDir = sp.get("sort_dir")?.trim() || null;
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("page_size") ?? "25") || 25));

  const res = await queryFacultyDirectory({
    auth,
    semesterId,
    weekNo: Number.isFinite(weekNo) ? weekNo : null,
    departmentId,
    m1Status,
    q,
    sortBy,
    sortDir,
  });

  if (res.forbidden) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền truy cập khoa ngoài phạm vi.", requestId);
  }

  const total = res.items.length;
  const start = (page - 1) * pageSize;
  const items = res.items.slice(start, start + pageSize);

  return NextResponse.json({
    items,
    total,
    page,
    page_size: pageSize,
    semester_id: res.semester?.id ?? null,
    selected_week_no: res.selectedWeek?.weekNo ?? null,
    as_of: res.asOf,
  });
}
