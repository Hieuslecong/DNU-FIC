import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";

const createSemesterSchema = z
  .object({
    academic_year_code: z.string().trim().min(4).max(32),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(200),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(["PROVISIONAL", "APPROVED", "ARCHIVED"]).default("PROVISIONAL"),
    is_active: z.boolean().default(false),
  })
  .refine((v) => v.start_date <= v.end_date, {
    message: "start_date phải nhỏ hơn hoặc bằng end_date.",
  });

export async function GET(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }

  const rows = await prisma.semester.findMany({
    include: { academicYear: true },
    orderBy: [{ startDate: "desc" }, { code: "asc" }],
  });

  return NextResponse.json(
    rows.map((s) => ({
      id: s.id,
      academic_year_id: s.academicYearId,
      academic_year_code: s.academicYear.code,
      code: s.code,
      name: s.name,
      start_date: s.startDate.toISOString().slice(0, 10),
      end_date: s.endDate.toISOString().slice(0, 10),
      status: s.status,
      is_active: s.isActive,
    }))
  );
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  if (!verifyCsrfOrigin(req)) {
    return jsonError(403, "CSRF_ORIGIN_MISMATCH", "Yêu cầu không hợp lệ về nguồn gốc (CSRF).", requestId);
  }
  const auth = await getAuthContext(req);
  if (!auth) {
    return jsonError(401, "UNAUTHORIZED", "Yêu cầu đăng nhập.", requestId);
  }
  if (!auth.hasAnyRole([RoleCode.TECH_ADMIN, RoleCode.FACULTY_LEAD, RoleCode.ACADEMIC_STAFF])) {
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền tạo học kỳ.", requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = createSemesterSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Dữ liệu học kỳ không hợp lệ.", requestId, parsed.error.flatten());
  }

  const data = parsed.data;
  const startDate = new Date(`${data.start_date}T00:00:00Z`);
  const endDate = new Date(`${data.end_date}T00:00:00Z`);

  let year = await prisma.academicYear.findUnique({ where: { code: data.academic_year_code } });
  if (!year) {
    year = await prisma.academicYear.create({
      data: { code: data.academic_year_code, startDate, endDate },
    });
  }

  const existing = await prisma.semester.findUnique({
    where: { academicYearId_code: { academicYearId: year.id, code: data.code } },
  });
  if (existing) {
    return jsonError(409, "SEMESTER_EXISTS", "Học kỳ này đã tồn tại trong năm học.", requestId);
  }

  if (data.is_active) {
    await prisma.semester.updateMany({ data: { isActive: false } });
  }

  const sem = await prisma.semester.create({
    data: {
      academicYearId: year.id,
      code: data.code,
      name: data.name,
      startDate,
      endDate,
      status: data.status,
      isActive: data.is_active,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "SEMESTER_CREATE",
    entityType: "semester",
    entityId: sem.id,
    scope: "SEMESTER",
    redactedAfter: { code: sem.code, year: year.code, status: sem.status },
    requestId,
  });

  return NextResponse.json(
    {
      id: sem.id,
      academic_year_id: sem.academicYearId,
      academic_year_code: year.code,
      code: sem.code,
      name: sem.name,
      start_date: sem.startDate.toISOString().slice(0, 10),
      end_date: sem.endDate.toISOString().slice(0, 10),
      status: sem.status,
      is_active: sem.isActive,
    },
    { status: 201 }
  );
}
