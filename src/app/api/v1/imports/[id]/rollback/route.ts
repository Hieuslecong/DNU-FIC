import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import {
  authorizeImportRequest,
  handleImportError,
  IMPORT_WRITE_ROLES,
  UUID_REGEX,
} from "@/services/import/import-http";
import { rollbackImportBatch } from "@/services/import/import-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authOrRes = await authorizeImportRequest(req, {
    mutating: true,
    allowedRoles: IMPORT_WRITE_ROLES,
  });
  if (authOrRes instanceof NextResponse) return authOrRes;
  const { auth, requestId } = authOrRes;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return jsonError(404, "BATCH_NOT_FOUND", "Không tìm thấy batch import.", requestId);
  }

  try {
    const result = await rollbackImportBatch({
      batchId: id,
      actorId: auth.user.id,
      authorizedDepartmentIds: auth.authorizedDepartmentIds(),
      requestId,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleImportError(err, requestId);
  }
}
