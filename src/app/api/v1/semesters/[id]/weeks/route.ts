import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, jsonError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }

  const sem = await prisma.semester.findUnique({ where: { id } });
  if (!sem) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }

  const weeks = await prisma.academicWeek.findMany({
    where: { semesterId: id },
    orderBy: { weekNo: "asc" },
  });

  return NextResponse.json(
    weeks.map((w) => ({
      id: w.id,
      week_no: w.weekNo,
      start_date: w.startDate.toISOString().slice(0, 10),
      end_date: w.endDate.toISOString().slice(0, 10),
      label: w.label,
    }))
  );
}
