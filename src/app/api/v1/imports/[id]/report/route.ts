import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError } from "@/lib/auth";
import { authorizeImportRequest, IMPORT_VIEW_ROLES, UUID_REGEX } from "@/services/import/import-http";
import {
  buildReconciliationCsv,
  checkBatchDepartmentAuthorization,
} from "@/services/import/import-service";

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

  const batch = await prisma.importBatch.findUnique({ where: { id } });
  if (!batch) {
    return jsonError(404, "BATCH_NOT_FOUND", "Không tìm thấy batch import.", requestId);
  }
  if (!checkBatchDepartmentAuthorization(batch.summaryJson, auth.authorizedDepartmentIds())) {
    return jsonError(403, "FORBIDDEN_DEPARTMENT_SCOPE", "Bạn không có quyền xuất báo cáo ngoài khoa.", requestId);
  }

  const [rows, issues] = await Promise.all([
    prisma.importRow.findMany({
      where: { batchId: batch.id },
      orderBy: [{ sourceRow: "asc" }],
    }),
    prisma.importReconciliationIssue.findMany({
      where: { batchId: batch.id },
      orderBy: [{ severity: "asc" }, { sourceRow: "asc" }],
    }),
  ]);

  const csv = buildReconciliationCsv({
    batchId: batch.id,
    fileName: batch.fileName,
    rows,
    issues,
  });

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="reconciliation-${batch.id.slice(0, 8)}.csv"`,
    },
  });
}
