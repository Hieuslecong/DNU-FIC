import crypto from "crypto";
import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, jsonError, recordAuditLog, RoleCode, verifyCsrfOrigin } from "@/lib/auth";
import { normalizeCellString, normalizeKeyPart } from "@/services/import/excel-parser";
import { normalizeEmploymentCategory } from "@/services/workload/policy-schema";

const ALLOWED_M1_TOKENS = new Set([
  "VERIFIED_M1",
  "M1",
  "OTHER_CORE",
  "OTHER_PERMANENT",
  "VISITING",
  "UNKNOWN",
]);

function mapExplicitClassificationToken(raw: string): string | null {
  const norm = raw.normalize("NFC").trim().toUpperCase().replace(/\s+/g, "_");
  if (!ALLOWED_M1_TOKENS.has(norm)) return null;
  if (norm === "M1") return "VERIFIED_M1";
  return normalizeEmploymentCategory(norm);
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
    return jsonError(403, "FORBIDDEN", "Bạn không có quyền import danh sách M1.", requestId);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError(400, "INVALID_FORM_DATA", "Yêu cầu multipart/form-data hợp lệ.", requestId);
  }

  const semesterId = String(formData.get("semester_id") ?? "").trim();
  const evidenceRef = String(formData.get("evidence_ref") ?? "").trim() || "M1_EXCEL_IMPORT";
  const file = formData.get("file");

  if (!semesterId || !(file instanceof File)) {
    return jsonError(422, "VALIDATION_ERROR", "Cần cung cấp semester_id và file .xlsx.", requestId);
  }
  if (file.size > 10 * 1024 * 1024) {
    return jsonError(413, "FILE_TOO_LARGE", "File import M1 tối đa 10 MB.", requestId);
  }

  const semester = await prisma.semester.findUnique({ where: { id: semesterId } });
  if (!semester) {
    return jsonError(404, "SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ.", requestId);
  }
  if (semester.status === "APPROVED" || semester.status === "ARCHIVED") {
    return jsonError(409, "SEMESTER_LOCKED", "Học kỳ đã chốt không thể import phân loại mới.", requestId);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
  } catch {
    return jsonError(422, "INVALID_FILE", "Không thể đọc file Excel .xlsx.", requestId);
  }

  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) {
    return jsonError(422, "SCHEMA_MISMATCH", "Workbook danh sách M1 trống hoặc thiếu header.", requestId);
  }

  // Locate header columns dynamically (require employee_code & m1_status)
  let codeCol = -1;
  let statusCol = -1;
  let notesCol = -1;
  const headerRow = ws.getRow(1);
  for (let c = 1; c <= ws.columnCount; c++) {
    const h = normalizeCellString(String(headerRow.getCell(c).value ?? "")).toUpperCase();
    if (h === "MÃ GIẢNG VIÊN" || h === "MA_GV" || h === "EMPLOYEE_CODE" || h === "MA_NV" || h === "MÃ NV") codeCol = c;
    else if (h === "PHÂN LOẠI M1" || h === "M1_STATUS" || h === "PHÂN LOẠI" || h === "PHAN_LOAI") statusCol = c;
    else if (h === "GHI CHÚ" || h === "NOTES") notesCol = c;
  }
  if (codeCol === -1 || statusCol === -1) {
    return jsonError(
      422,
      "SCHEMA_MISMATCH",
      "Thiếu cột bắt buộc 'MÃ GIẢNG VIÊN' (hoặc employee_code) và 'PHÂN LOẠI M1' (hoặc m1_status).",
      requestId
    );
  }

  const [lecturers, categories] = await Promise.all([
    prisma.lecturer.findMany({ select: { id: true, employeeCode: true, departmentId: true } }),
    prisma.employmentCategory.findMany(),
  ]);
  const lecByCode = new Map(
    lecturers.filter((l) => l.employeeCode).map((l) => [normalizeKeyPart(l.employeeCode!), l])
  );
  const catByCode = new Map(categories.map((c) => [c.code.toUpperCase(), c.id]));
  const deptIds = auth.authorizedDepartmentIds();

  let updatedCount = 0;
  const unmatchedCodes: string[] = [];
  const rejectedTokens: Array<{ row: number; value: string }> = [];

  await prisma.$transaction(async (tx) => {
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rawCode = normalizeCellString(String(row.getCell(codeCol).value ?? ""));
      const rawStatus = normalizeCellString(String(row.getCell(statusCol).value ?? ""));
      const notes = notesCol > 0 ? normalizeCellString(String(row.getCell(notesCol).value ?? "")) : null;
      if (!rawCode && !rawStatus) continue;

      const matchedLec = lecByCode.get(normalizeKeyPart(rawCode));
      if (!matchedLec) {
        if (rawCode) unmatchedCodes.push(rawCode);
        continue;
      }
      if (deptIds !== null && (!matchedLec.departmentId || !deptIds.includes(matchedLec.departmentId))) {
        continue;
      }

      const mappedStatus = mapExplicitClassificationToken(rawStatus);
      if (!mappedStatus) {
        rejectedTokens.push({ row: r, value: rawStatus });
        continue;
      }

      const latest = await tx.lecturerSemesterProfile.findFirst({
        where: { lecturerId: matchedLec.id, semesterId: semester.id },
        orderBy: [{ version: "desc" }],
      });

      await tx.lecturerSemesterProfile.create({
        data: {
          lecturerId: matchedLec.id,
          semesterId: semester.id,
          categoryId: catByCode.get(mappedStatus) ?? null,
          sourceEmploymentRaw: latest?.sourceEmploymentRaw ?? null,
          m1Status: mappedStatus,
          verificationStatus: "VERIFIED",
          effectiveFrom: semester.startDate,
          effectiveTo: semester.endDate,
          source: `M1_EXCEL:${evidenceRef}`,
          evidenceRef,
          notes: notes || null,
          verifiedBy: auth.user.id,
          version: (latest?.version ?? 0) + 1,
        },
      });
      updatedCount++;
    }
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: "FACULTY_M1_EXCEL_IMPORT",
    entityType: "lecturer_semester_profile",
    entityId: semester.id,
    scope: `SEMESTER:${semester.code}`,
    redactedAfter: {
      updated_count: updatedCount,
      unmatched_count: unmatchedCodes.length,
      rejected_tokens_count: rejectedTokens.length,
      evidence_ref: evidenceRef,
    },
    requestId,
  });

  return NextResponse.json({
    updated_count: updatedCount,
    unmatched_codes: unmatchedCodes,
    rejected_tokens: rejectedTokens,
  });
}
