import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jsonError } from "@/lib/auth";
import { MAX_UPLOAD_BYTES } from "@/services/import/excel-parser";
import {
  authorizeImportRequest,
  handleImportError,
  IMPORT_VIEW_ROLES,
  IMPORT_WRITE_ROLES,
  UUID_REGEX,
} from "@/services/import/import-http";
import {
  checkBatchDepartmentAuthorization,
  createImportPreview,
} from "@/services/import/import-service";

export async function GET(req: NextRequest) {
  const authOrRes = await authorizeImportRequest(req, {
    mutating: false,
    allowedRoles: IMPORT_VIEW_ROLES,
  });
  if (authOrRes instanceof NextResponse) return authOrRes;
  const { auth, requestId } = authOrRes;

  const semesterId = req.nextUrl.searchParams.get("semester_id")?.trim() || null;
  if (semesterId && !UUID_REGEX.test(semesterId)) {
    return jsonError(422, "VALIDATION_ERROR", "semester_id không hợp lệ.", requestId);
  }

  const batches = await prisma.importBatch.findMany({
    where: semesterId ? { semesterId } : undefined,
    include: {
      semester: { include: { academicYear: true } },
      uploadedBy: { select: { id: true, username: true, fullName: true } },
      approvedBy: { select: { id: true, username: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const deptIds = auth.authorizedDepartmentIds();
  const filtered = batches.filter((b) => checkBatchDepartmentAuthorization(b.summaryJson, deptIds));

  return NextResponse.json(
    filtered.map((b) => ({
      id: b.id,
      semester_id: b.semesterId,
      semester_label: `${b.semester.academicYear.code} • ${b.semester.code}`,
      file_name: b.fileName,
      file_hash: b.fileHash,
      file_size_bytes: b.fileSizeBytes,
      parser_version: b.parserVersion,
      status: b.status,
      preview_version: b.previewVersion,
      uploaded_by: b.uploadedBy.fullName,
      approved_by: b.approvedBy?.fullName ?? null,
      approved_at: b.approvedAt?.toISOString() ?? null,
      applied_at: b.appliedAt?.toISOString() ?? null,
      rolled_back_at: b.rolledBackAt?.toISOString() ?? null,
      summary: b.summaryJson,
      created_at: b.createdAt.toISOString(),
    }))
  );
}

export async function POST(req: NextRequest) {
  const authOrRes = await authorizeImportRequest(req, {
    mutating: true,
    allowedRoles: IMPORT_WRITE_ROLES,
  });
  if (authOrRes instanceof NextResponse) return authOrRes;
  const { auth, requestId } = authOrRes;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError(400, "INVALID_FORM_DATA", "Yêu cầu multipart/form-data hợp lệ.", requestId);
  }

  const semesterIdRaw = formData.get("semester_id");
  const semesterId = typeof semesterIdRaw === "string" ? semesterIdRaw.trim() : "";
  if (!UUID_REGEX.test(semesterId)) {
    return jsonError(422, "SEMESTER_UNCONFIRMED", "Vui lòng chọn học kỳ đích hợp lệ.", requestId);
  }

  const fileEntry = formData.get("file");
  if (!fileEntry || !(fileEntry instanceof File)) {
    return jsonError(422, "MISSING_FILE", "Vui lòng chọn file Excel (.xlsx).", requestId);
  }

  if (fileEntry.size > MAX_UPLOAD_BYTES) {
    return jsonError(
      413,
      "FILE_TOO_LARGE",
      `Dung lượng file vượt quá giới hạn ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
      requestId
    );
  }

  const lowerName = fileEntry.name.toLowerCase();
  if (!lowerName.endsWith(".xlsx")) {
    return jsonError(422, "INVALID_FILE_EXTENSION", "Chỉ hỗ trợ định dạng workbook .xlsx.", requestId);
  }

  try {
    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await createImportPreview({
      buffer,
      fileName: fileEntry.name,
      semesterId,
      actorId: auth.user.id,
      authorizedDepartmentIds: auth.authorizedDepartmentIds(),
      requestId,
    });

    return NextResponse.json(
      {
        id: result.batch.id,
        semester_id: result.batch.semesterId,
        file_name: result.batch.fileName,
        file_hash: result.batch.fileHash,
        file_size_bytes: result.batch.fileSizeBytes,
        parser_version: result.batch.parserVersion,
        status: result.batch.status,
        preview_version: result.batch.previewVersion,
        summary: result.summary,
        created_at: result.batch.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleImportError(err, requestId);
  }
}
