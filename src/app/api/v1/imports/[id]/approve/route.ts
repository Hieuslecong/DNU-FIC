import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/auth";
import {
  authorizeImportRequest,
  handleImportError,
  IMPORT_WRITE_ROLES,
  UUID_REGEX,
} from "@/services/import/import-http";
import { approveAndApplyImport } from "@/services/import/import-service";

const approveSchema = z.object({
  preview_version: z.number().int().positive(),
});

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", requestId);
  }

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(422, "VALIDATION_ERROR", "Thiếu hoặc sai preview_version.", requestId, parsed.error.flatten());
  }

  try {
    const result = await approveAndApplyImport({
      batchId: id,
      previewVersion: parsed.data.preview_version,
      actorId: auth.user.id,
      authorizedDepartmentIds: auth.authorizedDepartmentIds(),
      requestId,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleImportError(err, requestId);
  }
}
