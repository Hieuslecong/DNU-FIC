import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError, RoleCode } from "@/lib/auth";
import { queryFacultyDirectory } from "@/services/schedule/faculty-query";

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  if (
    !auth.hasAnyRole([
      RoleCode.TECH_ADMIN,
      RoleCode.FACULTY_LEAD,
      RoleCode.DEPT_HEAD,
      RoleCode.ACADEMIC_STAFF,
      RoleCode.AUDITOR,
    ])
  ) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xuất danh sách giảng viên.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const weekNoRaw = sp.get("week_no")?.trim();
  const weekNo = weekNoRaw ? Number(weekNoRaw) : null;

  const res = await queryFacultyDirectory({
    auth,
    semesterId: sp.get("semester_id")?.trim() || null,
    weekNo: Number.isFinite(weekNo) ? weekNo : null,
    departmentId: sp.get("department_id")?.trim() || null,
    m1Status: sp.get("m1_status")?.trim() || null,
    q: sp.get("q")?.trim() || null,
    sortBy: sp.get("sort_by")?.trim() || null,
    sortDir: sp.get("sort_dir")?.trim() || null,
  });

  if (res.forbidden) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền xuất dữ liệu ngoài khoa.", requestId);
  }

  const lines: string[] = [];
  lines.push(
    [
      "MaGV",
      "HoTen",
      "HocHamHocVi",
      "ChuyenMon",
      "KhoaChuQuan",
      "BoMon",
      "PhanLoaiM1",
      "SoHocPhan",
      "SoLopHocPhan",
      "TongTietKeHoachKy",
      "TietTuanChon",
      "BuoiTuanChon",
      "CanhBaoXungDot",
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  for (const item of res.items) {
    lines.push(
      [
        item.employee_code ?? "",
        item.full_name,
        item.degree ?? "",
        item.specialization ?? "",
        item.department_name ?? "",
        item.unit_name ?? "",
        item.m1_status,
        item.course_count,
        item.section_count,
        item.assigned_periods,
        item.week_periods,
        item.week_sessions,
        item.conflict_count,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return new NextResponse(`\uFEFF${lines.join("\r\n")}\r\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="faculty-directory-export.csv"`,
    },
  });
}
