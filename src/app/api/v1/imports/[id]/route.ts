import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jsonError } from "@/lib/auth";
import { authorizeImportRequest, IMPORT_VIEW_ROLES, UUID_REGEX } from "@/services/import/import-http";
import { checkBatchDepartmentAuthorization } from "@/services/import/import-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authOrRes = await authorizeImportRequest(req, {
    mutating: false,
    allowedRoles: IMPORT_VIEW_ROLES,
  });
  if (authOrRes instanceof NextResponse) return authOrRes;
  const { auth, requestId } = authOrRes;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "BATCH_NOT_FOUND", "Không tìm thấy batch import.", requestId);
  }

  const batch = await prisma.importBatch.findUnique({
    where: { id },
    include: {
      semester: { include: { academicYear: true } },
      uploadedBy: { select: { id: true, fullName: true } },
      approvedBy: { select: { id: true, fullName: true } },
    },
  });

  if (!batch) {
    return jsonError(404, "BATCH_NOT_FOUND", "Không tìm thấy batch import.", requestId);
  }

  if (!checkBatchDepartmentAuthorization(batch.summaryJson, auth.authorizedDepartmentIds())) {
    return jsonError(403, "FORBIDDEN_DEPARTMENT_SCOPE", "Bạn không có quyền xem batch ngoài khoa của mình.", requestId);
  }

  const sp = req.nextUrl.searchParams;
  const classification = sp.get("classification")?.trim() || null;
  const q = sp.get("q")?.trim() || null;
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const pageSize = Math.min(200, Math.max(1, Number(sp.get("page_size") ?? "50") || 50));

  const rowWhere: Prisma.ImportRowWhereInput = { batchId: batch.id };
  if (classification && classification !== "ALL") {
    rowWhere.classification = classification;
  }
  if (q) {
    rowWhere.OR = [
      { businessKey: { contains: q, mode: "insensitive" } },
      { normalizedJson: { path: ["courseCode"], string_contains: q } },
      { normalizedJson: { path: ["lecturerNameRaw"], string_contains: q } },
      { normalizedJson: { path: ["sectionNameRaw"], string_contains: q } },
    ];
  }

  const [totalRows, rows, issues] = await Promise.all([
    prisma.importRow.count({ where: rowWhere }),
    prisma.importRow.findMany({
      where: rowWhere,
      orderBy: [{ sourceRow: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.importReconciliationIssue.findMany({
      where: { batchId: batch.id },
      orderBy: [{ severity: "asc" }, { sourceRow: "asc" }],
      take: 250,
    }),
  ]);

  return NextResponse.json({
    batch: {
      id: batch.id,
      semester_id: batch.semesterId,
      semester_label: `${batch.semester.academicYear.code} • ${batch.semester.code}`,
      file_name: batch.fileName,
      file_hash: batch.fileHash,
      file_size_bytes: batch.fileSizeBytes,
      parser_version: batch.parserVersion,
      status: batch.status,
      preview_version: batch.previewVersion,
      uploaded_by: batch.uploadedBy.fullName,
      approved_by: batch.approvedBy?.fullName ?? null,
      approved_at: batch.approvedAt?.toISOString() ?? null,
      applied_at: batch.appliedAt?.toISOString() ?? null,
      rolled_back_at: batch.rolledBackAt?.toISOString() ?? null,
      summary: batch.summaryJson,
      created_at: batch.createdAt.toISOString(),
    },
    rows: {
      items: rows.map((r) => ({
        id: r.id,
        source_sheet: r.sourceSheet,
        source_row: r.sourceRow,
        is_hidden: r.isHidden,
        business_key: r.businessKey,
        classification: r.classification,
        normalized: r.normalizedJson,
        diff: r.diffJson,
        issues: r.issuesJson,
      })),
      total: totalRows,
      page,
      page_size: pageSize,
    },
    issues: issues.map((i) => ({
      id: i.id,
      issue_type: i.issueType,
      severity: i.severity,
      source_sheet: i.sourceSheet,
      source_row: i.sourceRow,
      business_key: i.businessKey,
      message: i.message,
      details: i.detailsJson,
    })),
  });
}
