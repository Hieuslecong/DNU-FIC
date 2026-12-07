import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  normalizeKeyPart,
  normalizeNameKey,
  parseTkbWorkbook,
  ParsedImportRow,
  ParsedWorkbookResult,
  RowIssue,
} from "@/services/import/excel-parser";
import { ImportValidationError } from "@/services/import/excel-parser";
import { recordAuditLog } from "@/lib/auth";

export type RowClassification =
  | "NEW"
  | "UPDATED"
  | "UNCHANGED"
  | "DUPLICATE"
  | "CONFLICT"
  | "MISSING_REQUIRED_FIELD"
  | "UNRESOLVED_IDENTITY"
  | "NOT_IN_NEW_FILE";

export interface BatchSummaryStats {
  total_tkb_rows: number;
  total_k20_rows: number;
  hidden_tkb_rows: number;
  has_auto_filter: boolean;
  new_count: number;
  updated_count: number;
  unchanged_count: number;
  duplicate_count: number;
  conflict_count: number;
  missing_required_count: number;
  unresolved_identity_count: number;
  not_in_new_file_count: number;
  k20_issue_count: number;
  department_ids: string[];
  department_names: string[];
  error_message?: string;
}

interface PendingRowRecord {
  sourceSheet: "TKB" | "K20";
  sourceRow: number;
  isHidden: boolean;
  businessKey: string;
  classification: RowClassification;
  normalized: ParsedImportRow & { resolvedDepartmentId: string | null; resolvedLecturerId: string | null };
  diff: Record<string, { before: unknown; after: unknown }> | null;
  issues: RowIssue[];
}

interface PendingIssueRecord {
  issueType: string;
  severity: "ERROR" | "WARNING" | "INFO";
  sourceSheet: string;
  sourceRow: number | null;
  businessKey: string | null;
  message: string;
  details: Record<string, unknown> | null;
}

function datesOverlap(
  aStart: string | null,
  aEnd: string | null,
  bStart: string | null,
  bEnd: string | null
): boolean {
  if (!aStart || !aEnd || !bStart || !bEnd) return true; // If range open/unknown on same slot, treat as potential overlap
  return aStart <= bEnd && bStart <= aEnd;
}

function canonicalComparableSnapshot(row: {
  courseName: string | null;
  plannedPeriods: number | null;
  periodCount: number | null;
  dayOfWeek: number | null;
  sessionOfDay: string | null;
  startDate: string | null;
  endDate: string | null;
  phaseType: string;
  roomCodeRaw: string | null;
  lecturerCodeRaw: string | null;
  lecturerNameRaw: string | null;
  sourceEmploymentRaw: string | null;
}) {
  return {
    courseName: row.courseName ?? null,
    plannedPeriods: row.plannedPeriods !== null ? Number(row.plannedPeriods) : null,
    periodCount: row.periodCount ?? null,
    dayOfWeek: row.dayOfWeek ?? null,
    sessionOfDay: row.sessionOfDay ?? null,
    startDate: row.startDate ?? null,
    endDate: row.endDate ?? null,
    phaseType: row.phaseType,
    roomCodeRaw: row.roomCodeRaw ?? null,
    lecturerCodeRaw: row.lecturerCodeRaw ?? null,
    lecturerNameRaw: row.lecturerNameRaw ?? null,
    sourceEmploymentRaw: row.sourceEmploymentRaw ?? null,
  };
}

function computeDiff(
  before: ReturnType<typeof canonicalComparableSnapshot>,
  after: ReturnType<typeof canonicalComparableSnapshot>
): Record<string, { before: unknown; after: unknown }> | null {
  const diff: Record<string, { before: unknown; after: unknown }> = {};
  (Object.keys(after) as Array<keyof typeof after>).forEach((k) => {
    if (before[k] !== after[k]) {
      diff[k] = { before: before[k], after: after[k] };
    }
  });
  return Object.keys(diff).length > 0 ? diff : null;
}

function sanitizeJsonSafe<T>(obj: T): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(obj)) as Prisma.InputJsonValue;
}

export async function createImportPreview(params: {
  buffer: Buffer;
  fileName: string;
  semesterId: string;
  actorId: string;
  authorizedDepartmentIds: string[] | null;
  requestId: string;
}) {
  const semester = await prisma.semester.findUnique({ where: { id: params.semesterId } });
  if (!semester) {
    throw new ImportValidationError("SEMESTER_NOT_FOUND", "Không tìm thấy học kỳ đích.", 404);
  }

  const parsed: ParsedWorkbookResult = await parseTkbWorkbook(params.buffer);

  const [departments, lecturers, existingAssignments] = await Promise.all([
    prisma.department.findMany(),
    prisma.lecturer.findMany({
      select: { id: true, employeeCode: true, fullName: true, departmentId: true, verifiedStatus: true },
    }),
    prisma.teachingAssignment.findMany({
      where: {
        semesterId: params.semesterId,
        status: { in: ["ACTIVE", "INACTIVE_NOT_IN_FILE"] },
      },
      include: {
        courseSection: { include: { course: true } },
        room: true,
      },
    }),
  ]);

  const deptByNormName = new Map<string, { id: string; code: string; name: string }>();
  for (const d of departments) {
    const normFull = normalizeNameKey(d.name);
    deptByNormName.set(normFull, d);
    if (normFull.startsWith("KHOA ")) {
      deptByNormName.set(normFull.slice(5).trim(), d);
    }
    deptByNormName.set(normalizeNameKey(d.code), d);
  }

  const lecturerByCode = new Map<string, { id: string; employeeCode: string; fullName: string }>();
  for (const l of lecturers) {
    if (l.employeeCode) {
      lecturerByCode.set(normalizeKeyPart(l.employeeCode), {
        id: l.id,
        employeeCode: l.employeeCode,
        fullName: l.fullName,
      });
    }
  }

  const existingByKey = new Map<string, (typeof existingAssignments)[number]>();
  for (const ex of existingAssignments) {
    existingByKey.set(ex.businessKey, ex);
  }

  const pendingRows: PendingRowRecord[] = [];
  const pendingIssues: PendingIssueRecord[] = [];
  const seenBusinessKeys = new Set<string>();
  const matchedExistingKeys = new Set<string>();
  const batchDeptIds = new Set<string>();
  const batchDeptNames = new Set<string>();

  // Track slots for schedule overlap detection within uploaded TKB: key = `${dayOfWeek}|${sessionOfDay}`
  interface SlotEntry {
    courseCode: string | null;
    lecturerKey: string;
    roomKey: string | null;
    startDate: string | null;
    endDate: string | null;
    rowNum: number;
  }
  const slotMap = new Map<string, SlotEntry[]>();

  for (const row of parsed.tkbRows) {
    const rowIssues: RowIssue[] = [...row.issues];
    const resolvedDept = row.departmentNameRaw
      ? deptByNormName.get(normalizeNameKey(row.departmentNameRaw)) ?? null
      : null;
    if (resolvedDept) batchDeptIds.add(resolvedDept.id);
    if (row.departmentNameRaw) batchDeptNames.add(row.departmentNameRaw);

    // Identity resolution strictly by employee_code (never auto-merge by name)
    const matchedLecturer = row.lecturerCodeRaw
      ? lecturerByCode.get(normalizeKeyPart(row.lecturerCodeRaw)) ?? null
      : null;
    const resolvedLecturerId = matchedLecturer?.id ?? null;

    if (!row.lecturerCodeRaw) {
      rowIssues.push({
        code: "UNRESOLVED_IDENTITY",
        severity: "WARNING",
        field: "lecturerCodeRaw",
        message: "Thiếu mã giảng viên; giữ lecturer_id trống để rà soát thủ công.",
      });
    } else if (!matchedLecturer) {
      rowIssues.push({
        code: "UNRESOLVED_IDENTITY",
        severity: "WARNING",
        field: "lecturerCodeRaw",
        message: `Mã giảng viên "${row.lecturerCodeRaw}" chưa có trong danh mục nhân sự xác minh.`,
      });
    }

    const missingFields: string[] = [];
    if (!row.courseCode) missingFields.push("courseCode");
    if (!row.courseName) missingFields.push("courseName");
    if (!row.sectionNameRaw && !row.classRaw) missingFields.push("sectionNameRaw");
    if (row.plannedPeriods === null) missingFields.push("plannedPeriods");

    for (const iss of rowIssues) {
      if (iss.code === "FORMULA_NO_CACHE" || iss.code === "INVALID_DATE" || iss.code === "DATE_RANGE_INVALID") {
        pendingIssues.push({
          issueType: iss.code,
          severity: iss.severity,
          sourceSheet: "TKB",
          sourceRow: row.sourceRow,
          businessKey: row.businessKey,
          message: iss.message,
          details: { field: iss.field ?? null },
        });
      }
    }

    let classification: RowClassification;
    let diff: Record<string, { before: unknown; after: unknown }> | null = null;

    if (missingFields.length > 0) {
      classification = "MISSING_REQUIRED_FIELD";
      const msg = `Thiếu trường bắt buộc: ${missingFields.join(", ")}.`;
      rowIssues.push({ code: "MISSING_FIELD", severity: "ERROR", message: msg });
      pendingIssues.push({
        issueType: "MISSING_FIELD",
        severity: "ERROR",
        sourceSheet: "TKB",
        sourceRow: row.sourceRow,
        businessKey: row.businessKey,
        message: msg,
        details: { missing_fields: missingFields },
      });
    } else if (seenBusinessKeys.has(row.businessKey)) {
      classification = "DUPLICATE";
      const msg = `Dòng trùng hoàn toàn khóa nghiệp vụ với dòng trước đó trong file.`;
      rowIssues.push({ code: "DUPLICATE_ROW", severity: "WARNING", message: msg });
      pendingIssues.push({
        issueType: "DUPLICATE_ROW",
        severity: "WARNING",
        sourceSheet: "TKB",
        sourceRow: row.sourceRow,
        businessKey: row.businessKey,
        message: msg,
        details: null,
      });
    } else {
      seenBusinessKeys.add(row.businessKey);

      // Check date errors or slot overlap conflict
      const hasDateError = rowIssues.some(
        (i) => i.code === "INVALID_DATE" || i.code === "DATE_RANGE_INVALID"
      );

      let overlapConflictMsg: string | null = null;
      if (row.dayOfWeek !== null && row.sessionOfDay) {
        const slotKey = `${row.dayOfWeek}|${row.sessionOfDay}`;
        const existingSlotEntries = slotMap.get(slotKey) ?? [];
        const lKey = row.lecturerCodeRaw
          ? `CODE:${normalizeKeyPart(row.lecturerCodeRaw)}`
          : row.lecturerNameRaw
            ? `NAME:${normalizeNameKey(row.lecturerNameRaw)}`
            : "";
        const rKey = row.roomCodeRaw ? normalizeKeyPart(row.roomCodeRaw) : null;

        for (const prev of existingSlotEntries) {
          if (!datesOverlap(row.startDate, row.endDate, prev.startDate, prev.endDate)) continue;
          if (lKey && prev.lecturerKey === lKey && prev.courseCode !== row.courseCode) {
            overlapConflictMsg = `Nghi ngờ trùng lịch giảng viên với dòng ${prev.rowNum} (Thứ ${row.dayOfWeek}, ${row.sessionOfDay}).`;
            break;
          }
          if (rKey && prev.roomKey === rKey && prev.courseCode !== row.courseCode) {
            overlapConflictMsg = `Nghi ngờ trùng phòng học ${row.roomCodeRaw} với dòng ${prev.rowNum}.`;
            break;
          }
        }

        existingSlotEntries.push({
          courseCode: row.courseCode,
          lecturerKey: lKey,
          roomKey: rKey,
          startDate: row.startDate,
          endDate: row.endDate,
          rowNum: row.sourceRow,
        });
        slotMap.set(slotKey, existingSlotEntries);
      }

      if (overlapConflictMsg) {
        rowIssues.push({ code: "CONFLICT", severity: "WARNING", message: overlapConflictMsg });
        pendingIssues.push({
          issueType: "CONFLICT",
          severity: "WARNING",
          sourceSheet: "TKB",
          sourceRow: row.sourceRow,
          businessKey: row.businessKey,
          message: overlapConflictMsg,
          details: null,
        });
      }

      const existing = existingByKey.get(row.businessKey);
      if (existing) {
        matchedExistingKeys.add(row.businessKey);
        const beforeSnap = canonicalComparableSnapshot({
          courseName: existing.courseSection.course.name,
          plannedPeriods: existing.plannedPeriods ? Number(existing.plannedPeriods) : null,
          periodCount: existing.periodCount,
          dayOfWeek: existing.dayOfWeek,
          sessionOfDay: existing.sessionOfDay,
          startDate: existing.startDate ? existing.startDate.toISOString().slice(0, 10) : null,
          endDate: existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null,
          phaseType: existing.phaseType,
          roomCodeRaw: existing.room?.code ?? null,
          lecturerCodeRaw: existing.lecturerCodeRaw,
          lecturerNameRaw: existing.lecturerNameRaw,
          sourceEmploymentRaw: (existing.metadataJson as Record<string, unknown>)?.sourceEmploymentRaw as string ?? null,
        });
        const afterSnap = canonicalComparableSnapshot(row);
        diff = computeDiff(beforeSnap, afterSnap);

        if (hasDateError || overlapConflictMsg) {
          classification = "CONFLICT";
        } else if (diff === null && existing.status === "ACTIVE") {
          classification = "UNCHANGED";
        } else {
          classification = "UPDATED";
        }
      } else {
        if (hasDateError || overlapConflictMsg) {
          classification = "CONFLICT";
        } else if (!resolvedLecturerId) {
          classification = "UNRESOLVED_IDENTITY";
          pendingIssues.push({
            issueType: "UNRESOLVED_IDENTITY",
            severity: "WARNING",
            sourceSheet: "TKB",
            sourceRow: row.sourceRow,
            businessKey: row.businessKey,
            message: row.lecturerCodeRaw
              ? `Mã giảng viên ${row.lecturerCodeRaw} chưa khớp danh mục xác minh.`
              : `Thiếu mã giảng viên cho "${row.lecturerNameRaw ?? "Chưa rõ"}".`,
            details: null,
          });
        } else {
          classification = "NEW";
        }
      }
    }

    pendingRows.push({
      sourceSheet: "TKB",
      sourceRow: row.sourceRow,
      isHidden: row.isHidden,
      businessKey: row.businessKey,
      classification,
      normalized: {
        ...row,
        resolvedDepartmentId: resolvedDept?.id ?? null,
        resolvedLecturerId,
      },
      diff,
      issues: rowIssues,
    });
  }

  // Cross-department check for department-scoped uploaders
  if (params.authorizedDepartmentIds !== null) {
    const allowed = new Set(params.authorizedDepartmentIds);
    const foreignDept = Array.from(batchDeptIds).some((id) => !allowed.has(id));
    if (foreignDept || (batchDeptIds.size === 0 && params.authorizedDepartmentIds.length > 0)) {
      throw new ImportValidationError(
        "FORBIDDEN_DEPARTMENT_SCOPE",
        "File import chứa dữ liệu ngoài phạm vi khoa được phân quyền.",
        403
      );
    }
  }

  // Detect ACTIVE records in DB missing from new file (NOT_IN_NEW_FILE — never auto-delete)
  for (const ex of existingAssignments) {
    if (ex.status !== "ACTIVE") continue;
    if (!matchedExistingKeys.has(ex.businessKey)) {
      pendingRows.push({
        sourceSheet: ex.sourceSheet === "K20" ? "K20" : "TKB",
        sourceRow: ex.sourceRow,
        isHidden: false,
        businessKey: ex.businessKey,
        classification: "NOT_IN_NEW_FILE",
        normalized: {
          sourceSheet: "TKB",
          sourceRow: ex.sourceRow,
          isHidden: false,
          sourceSequence: null,
          cohort: null,
          classRaw: null,
          actualEnrollment: null,
          plannedEnrollment: null,
          curriculumTermNo: null,
          programRaw: null,
          courseCode: ex.courseSection.course.code,
          courseName: ex.courseSection.course.name,
          groupRaw: null,
          sectionNameRaw: ex.courseSection.code,
          credits: null,
          courseTheoryPeriods: null,
          coursePracticePeriods: null,
          plannedPeriods: ex.plannedPeriods ? Number(ex.plannedPeriods) : null,
          departmentNameRaw: ex.departmentCodeRaw,
          roomTypeRaw: null,
          buildingRaw: null,
          roomCodeRaw: ex.room?.code ?? null,
          teachingAudienceRaw: null,
          periodCount: ex.periodCount,
          sessionWeekdayRaw: null,
          sessionOfDay: ex.sessionOfDay,
          dayOfWeek: ex.dayOfWeek,
          dayOfWeekRaw: ex.dayOfWeek ? String(ex.dayOfWeek) : null,
          lecturerCodeRaw: ex.lecturerCodeRaw,
          lecturerNameRaw: ex.lecturerNameRaw,
          degreeRaw: null,
          specializationRaw: null,
          sourceEmploymentRaw: null,
          examTypeRaw: null,
          examTimeRaw: null,
          learningModeRaw: null,
          theory: {
            phaseRaw: null,
            weekCount: null,
            weekFrom: null,
            weekTo: null,
            startDate: null,
            endDate: null,
            startDateRaw: null,
            endDateRaw: null,
          },
          practice: {
            phaseRaw: null,
            weekCount: null,
            weekFrom: null,
            weekTo: null,
            startDate: null,
            endDate: null,
            startDateRaw: null,
            endDateRaw: null,
          },
          phaseType: (ex.phaseType as ParsedImportRow["phaseType"]) ?? "COMBINED",
          startDate: ex.startDate ? ex.startDate.toISOString().slice(0, 10) : null,
          endDate: ex.endDate ? ex.endDate.toISOString().slice(0, 10) : null,
          businessKey: ex.businessKey,
          reconciliationCourseKey: `${normalizeKeyPart(ex.courseSection.course.code)}|${normalizeKeyPart(ex.courseSection.code)}`,
          issues: [],
          resolvedDepartmentId: ex.departmentId,
          resolvedLecturerId: ex.lecturerId,
        },
        diff: null,
        issues: [
          {
            code: "NOT_IN_NEW_FILE",
            severity: "INFO",
            message: "Bản ghi đang ACTIVE trong học kỳ nhưng không xuất hiện trong file mới; không tự động xóa.",
          },
        ],
      });
    }
  }

  // Reconcile K20 sheet against TKB without auto-merging
  if (parsed.k20Rows.length > 0) {
    const tkbByCourseSection = new Map<string, ParsedImportRow[]>();
    for (const r of parsed.tkbRows) {
      const list = tkbByCourseSection.get(r.reconciliationCourseKey) ?? [];
      list.push(r);
      tkbByCourseSection.set(r.reconciliationCourseKey, list);
    }

    for (const kRow of parsed.k20Rows) {
      const matches = tkbByCourseSection.get(kRow.reconciliationCourseKey);
      if (!matches || matches.length === 0) {
        pendingIssues.push({
          issueType: "K20_ONLY",
          severity: "WARNING",
          sourceSheet: "K20",
          sourceRow: kRow.sourceRow,
          businessKey: kRow.businessKey,
          message: `Dòng K20 (${kRow.courseCode ?? "?"} / ${kRow.sectionNameRaw ?? "?"}) không xuất hiện trên sheet TKB.`,
          details: {
            course_code: kRow.courseCode,
            section: kRow.sectionNameRaw,
            lecturer_name: kRow.lecturerNameRaw,
            planned_periods: kRow.plannedPeriods,
          },
        });
      } else {
        const exactMatch = matches.some(
          (t) =>
            t.plannedPeriods === kRow.plannedPeriods &&
            normalizeNameKey(t.lecturerNameRaw) === normalizeNameKey(kRow.lecturerNameRaw) &&
            normalizeKeyPart(t.roomCodeRaw) === normalizeKeyPart(kRow.roomCodeRaw)
        );
        if (!exactMatch) {
          pendingIssues.push({
            issueType: "TKB_K20_DIFF",
            severity: "WARNING",
            sourceSheet: "K20",
            sourceRow: kRow.sourceRow,
            businessKey: kRow.businessKey,
            message: `Sai lệch giữa K20 và TKB tại lớp học phần ${kRow.sectionNameRaw ?? kRow.courseCode ?? "?"}.`,
            details: {
              k20: {
                lecturer_name: kRow.lecturerNameRaw,
                room: kRow.roomCodeRaw,
                planned_periods: kRow.plannedPeriods,
              },
              tkb_candidates: matches.map((m) => ({
                source_row: m.sourceRow,
                lecturer_name: m.lecturerNameRaw,
                room: m.roomCodeRaw,
                planned_periods: m.plannedPeriods,
              })),
            },
          });
        }
      }
    }
  }

  const countClass = (c: RowClassification) => pendingRows.filter((r) => r.classification === c).length;
  const k20IssueCount = pendingIssues.filter(
    (i) => i.issueType === "K20_ONLY" || i.issueType === "TKB_K20_DIFF"
  ).length;

  const summary: BatchSummaryStats = {
    total_tkb_rows: parsed.tkbRows.length,
    total_k20_rows: parsed.k20Rows.length,
    hidden_tkb_rows: parsed.tkbSummary.hiddenRowCount,
    has_auto_filter: parsed.tkbSummary.hasAutoFilter,
    new_count: countClass("NEW"),
    updated_count: countClass("UPDATED"),
    unchanged_count: countClass("UNCHANGED"),
    duplicate_count: countClass("DUPLICATE"),
    conflict_count: countClass("CONFLICT"),
    missing_required_count: countClass("MISSING_REQUIRED_FIELD"),
    unresolved_identity_count: countClass("UNRESOLVED_IDENTITY"),
    not_in_new_file_count: countClass("NOT_IN_NEW_FILE"),
    k20_issue_count: k20IssueCount,
    department_ids: Array.from(batchDeptIds),
    department_names: Array.from(batchDeptNames),
  };

  const batch = await prisma.$transaction(
    async (tx) => {
      const created = await tx.importBatch.create({
        data: {
          semesterId: params.semesterId,
          fileName: params.fileName.slice(0, 255),
          fileHash: parsed.fileHash,
          fileSizeBytes: parsed.fileSizeBytes,
          parserVersion: parsed.parserVersion,
          status: "PREVIEW_READY",
          previewVersion: 1,
          uploadedById: params.actorId,
          summaryJson: sanitizeJsonSafe(summary),
        },
      });

      const chunkSize = 500;
      for (let i = 0; i < pendingRows.length; i += chunkSize) {
        const chunk = pendingRows.slice(i, i + chunkSize);
        await tx.importRow.createMany({
          data: chunk.map((r) => ({
            batchId: created.id,
            sourceSheet: r.sourceSheet,
            sourceRow: r.sourceRow,
            isHidden: r.isHidden,
            businessKey: r.businessKey.slice(0, 512),
            classification: r.classification,
            normalizedJson: sanitizeJsonSafe(r.normalized),
            diffJson: r.diff ? sanitizeJsonSafe(r.diff) : Prisma.DbNull,
            issuesJson: sanitizeJsonSafe(r.issues),
          })),
        });
      }

      for (let i = 0; i < pendingIssues.length; i += chunkSize) {
        const chunk = pendingIssues.slice(i, i + chunkSize);
        await tx.importReconciliationIssue.createMany({
          data: chunk.map((iss) => ({
            batchId: created.id,
            issueType: iss.issueType,
            severity: iss.severity,
            sourceSheet: iss.sourceSheet,
            sourceRow: iss.sourceRow,
            businessKey: iss.businessKey ? iss.businessKey.slice(0, 512) : null,
            message: iss.message,
            detailsJson: iss.details ? sanitizeJsonSafe(iss.details) : Prisma.DbNull,
          })),
        });
      }

      return created;
    },
    { timeout: 60_000 }
  );

  await recordAuditLog({
    actorId: params.actorId,
    action: "IMPORT_PREVIEW_CREATED",
    entityType: "import_batch",
    entityId: batch.id,
    scope: `SEMESTER:${semester.code}`,
    redactedAfter: {
      file_name: batch.fileName,
      file_hash: batch.fileHash,
      summary,
    },
    requestId: params.requestId,
  });

  return {
    batch,
    summary,
  };
}

export function checkBatchDepartmentAuthorization(
  summaryJson: unknown,
  authorizedDepartmentIds: string[] | null
): boolean {
  if (authorizedDepartmentIds === null) return true;
  if (authorizedDepartmentIds.length === 0) return false;
  const summary = summaryJson as Partial<BatchSummaryStats> | null;
  const batchDeptIds = Array.isArray(summary?.department_ids) ? summary.department_ids : [];
  if (batchDeptIds.length === 0) return false;
  const allowed = new Set(authorizedDepartmentIds);
  return batchDeptIds.every((id) => allowed.has(id));
}

export async function approveAndApplyImport(
  params: {
    batchId: string;
    previewVersion: number;
    actorId: string;
    authorizedDepartmentIds: string[] | null;
    requestId: string;
  },
  hooks?: { beforeCommit?: () => Promise<void> }
) {
  const preCheck = await prisma.importBatch.findUnique({
    where: { id: params.batchId },
    include: { semester: true },
  });
  if (!preCheck) {
    throw new ImportValidationError("BATCH_NOT_FOUND", "Không tìm thấy batch import.", 404);
  }
  if (!checkBatchDepartmentAuthorization(preCheck.summaryJson, params.authorizedDepartmentIds)) {
    throw new ImportValidationError(
      "FORBIDDEN_DEPARTMENT_SCOPE",
      "Bạn không có quyền phê duyệt batch ngoài phạm vi khoa của mình.",
      403
    );
  }

  // Atomic optimistic lock preventing stale preview approval & concurrent double-approve
  const claim = await prisma.importBatch.updateMany({
    where: {
      id: params.batchId,
      status: "PREVIEW_READY",
      previewVersion: params.previewVersion,
    },
    data: {
      status: "APPROVING",
      approvedById: params.actorId,
      approvedAt: new Date(),
    },
  });

  if (claim.count === 0) {
    throw new ImportValidationError(
      "CONFLICT_STALE_OR_ALREADY_APPROVED",
      "Batch đã được phê duyệt trước đó hoặc phiên bản xem trước (preview_version) không còn hiệu lực.",
      409
    );
  }

  const rows = await prisma.importRow.findMany({
    where: { batchId: params.batchId },
    orderBy: [{ sourceRow: "asc" }],
  });

  const applicableRows = rows.filter(
    (r) =>
      r.classification === "NEW" ||
      r.classification === "UPDATED" ||
      r.classification === "UNRESOLVED_IDENTITY" ||
      r.classification === "CONFLICT"
  );

  let appliedCreated = 0;
  let appliedUpdated = 0;
  let skippedManualEdits = 0;

  try {
    await prisma.$transaction(
      async (tx) => {
        // Preload catalogs for O(1) lookup inside transaction
        const [courses, classes, rooms, sections, assignments] = await Promise.all([
          tx.course.findMany(),
          tx.academicClass.findMany(),
          tx.room.findMany(),
          tx.courseSection.findMany({ where: { semesterId: preCheck.semesterId } }),
          tx.teachingAssignment.findMany({ where: { semesterId: preCheck.semesterId } }),
        ]);

        const courseMap = new Map(courses.map((c) => [c.code, c]));
        const classMap = new Map(classes.map((c) => [c.code, c]));
        const roomMap = new Map(rooms.map((r) => [r.code, r]));
        const sectionMap = new Map(sections.map((s) => [s.code, s]));
        const assignmentMap = new Map(assignments.map((a) => [a.businessKey, a]));

        const lineages: Array<{
          batchId: string;
          entityType: string;
          entityId: string;
          action: string;
          previousStateJson: Prisma.InputJsonValue | typeof Prisma.DbNull;
          newStateJson: Prisma.InputJsonValue;
        }> = [];
        const newAssignmentRecords: Array<{
          id: string;
          semesterId: string;
          businessKey: string;
          courseSectionId: string;
          lecturerId: string | null;
          lecturerCodeRaw: string | null;
          lecturerNameRaw: string | null;
          departmentId: string | null;
          departmentCodeRaw: string | null;
          roomId: string | null;
          dayOfWeek: number | null;
          sessionOfDay: string | null;
          startPeriod: number | null;
          periodCount: number | null;
          plannedPeriods: Prisma.Decimal | null;
          startDate: Date | null;
          endDate: Date | null;
          phaseType: string;
          sourceSheet: string;
          sourceRow: number;
          importBatchId: string;
          isManuallyEdited: boolean;
          status: string;
          metadataJson: Prisma.InputJsonValue;
        }> = [];

        for (const row of applicableRows) {
          const norm = row.normalizedJson as unknown as PendingRowRecord["normalized"];
          const courseCode = normalizeKeyPart(norm.courseCode);
          const courseName = norm.courseName ?? courseCode;
          if (!courseCode || !row.businessKey) continue;

          // Upsert Course
          let course = courseMap.get(courseCode);
          if (!course) {
            course = await tx.course.create({
              data: {
                code: courseCode,
                name: courseName.slice(0, 255),
                credits: norm.credits !== null ? new Prisma.Decimal(norm.credits) : null,
                departmentId: norm.resolvedDepartmentId,
              },
            });
            courseMap.set(courseCode, course);
          }

          // Upsert AcademicClass if present
          let academicClassId: string | null = null;
          if (norm.classRaw) {
            const classCode = normalizeKeyPart(norm.classRaw).slice(0, 64);
            let acClass = classMap.get(classCode);
            if (!acClass) {
              acClass = await tx.academicClass.create({
                data: {
                  code: classCode,
                  name: norm.classRaw.slice(0, 200),
                  cohort: norm.cohort ? norm.cohort.slice(0, 32) : null,
                  departmentId: norm.resolvedDepartmentId,
                },
              });
              classMap.set(classCode, acClass);
            }
            academicClassId = acClass.id;
          }

          // Upsert CourseSection scoped by semester
          const sectionCode = (norm.sectionNameRaw || `${courseCode}#${norm.classRaw ?? row.sourceRow}`).slice(0, 120);
          let section = sectionMap.get(sectionCode);
          if (!section) {
            section = await tx.courseSection.create({
              data: {
                semesterId: preCheck.semesterId,
                code: sectionCode,
                name: (norm.sectionNameRaw ?? courseName).slice(0, 255),
                courseId: course.id,
                academicClassId,
                studentCount: norm.actualEnrollment ?? norm.plannedEnrollment ?? null,
              },
            });
            sectionMap.set(sectionCode, section);
          }

          // Upsert Room
          let roomId: string | null = null;
          if (norm.roomCodeRaw) {
            const roomCode = norm.roomCodeRaw.slice(0, 64);
            let room = roomMap.get(roomCode);
            if (!room) {
              room = await tx.room.create({
                data: {
                  code: roomCode,
                  campus: norm.buildingRaw ? norm.buildingRaw.slice(0, 64) : null,
                },
              });
              roomMap.set(roomCode, room);
            }
            roomId = room.id;
          }

          const metadata = {
            sourceEmploymentRaw: norm.sourceEmploymentRaw,
            degreeRaw: norm.degreeRaw,
            specializationRaw: norm.specializationRaw,
            examTypeRaw: norm.examTypeRaw,
            learningModeRaw: norm.learningModeRaw,
            theory: norm.theory,
            practice: norm.practice,
            classification: row.classification,
          };

          const existing = assignmentMap.get(row.businessKey);
          if (!existing) {
            const newId = crypto.randomUUID();
            const recordData = {
              id: newId,
              semesterId: preCheck.semesterId,
              businessKey: row.businessKey.slice(0, 512),
              courseSectionId: section.id,
              lecturerId: norm.resolvedLecturerId,
              lecturerCodeRaw: norm.lecturerCodeRaw ? norm.lecturerCodeRaw.slice(0, 64) : null,
              lecturerNameRaw: norm.lecturerNameRaw ? norm.lecturerNameRaw.slice(0, 200) : null,
              departmentId: norm.resolvedDepartmentId,
              departmentCodeRaw: norm.departmentNameRaw ? norm.departmentNameRaw.slice(0, 64) : null,
              roomId,
              dayOfWeek: norm.dayOfWeek,
              sessionOfDay: norm.sessionOfDay ? norm.sessionOfDay.slice(0, 32) : null,
              startPeriod: null,
              periodCount: norm.periodCount !== null ? Math.trunc(norm.periodCount) : null,
              plannedPeriods: norm.plannedPeriods !== null ? new Prisma.Decimal(norm.plannedPeriods) : null,
              startDate: norm.startDate ? new Date(`${norm.startDate}T00:00:00Z`) : null,
              endDate: norm.endDate ? new Date(`${norm.endDate}T00:00:00Z`) : null,
              phaseType: norm.phaseType,
              sourceSheet: row.sourceSheet,
              sourceRow: row.sourceRow,
              importBatchId: params.batchId,
              isManuallyEdited: false,
              status: "ACTIVE",
              metadataJson: sanitizeJsonSafe(metadata),
            };
            newAssignmentRecords.push(recordData);
            assignmentMap.set(row.businessKey, recordData as unknown as (typeof assignments)[number]);
            appliedCreated++;

            lineages.push({
              batchId: params.batchId,
              entityType: "teaching_assignment",
              entityId: newId,
              action: "CREATED",
              previousStateJson: Prisma.DbNull,
              newStateJson: sanitizeJsonSafe({
                status: "ACTIVE",
                plannedPeriods: norm.plannedPeriods,
                startDate: norm.startDate,
                endDate: norm.endDate,
              }),
            });
          } else {
            if (existing.isManuallyEdited) {
              skippedManualEdits++;
              continue;
            }
            if (row.diffJson === null && existing.status === "ACTIVE") {
              continue;
            }
            const prevSnap = {
              lecturerId: existing.lecturerId,
              lecturerCodeRaw: existing.lecturerCodeRaw,
              lecturerNameRaw: existing.lecturerNameRaw,
              roomId: existing.roomId,
              dayOfWeek: existing.dayOfWeek,
              sessionOfDay: existing.sessionOfDay,
              periodCount: existing.periodCount,
              plannedPeriods: existing.plannedPeriods ? Number(existing.plannedPeriods) : null,
              startDate: existing.startDate ? existing.startDate.toISOString().slice(0, 10) : null,
              endDate: existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null,
              phaseType: existing.phaseType,
              status: existing.status,
              importBatchId: existing.importBatchId,
            };

            const updatedAssignment = await tx.teachingAssignment.update({
              where: { id: existing.id },
              data: {
                courseSectionId: section.id,
                lecturerId: norm.resolvedLecturerId,
                lecturerCodeRaw: norm.lecturerCodeRaw ? norm.lecturerCodeRaw.slice(0, 64) : null,
                lecturerNameRaw: norm.lecturerNameRaw ? norm.lecturerNameRaw.slice(0, 200) : null,
                departmentId: norm.resolvedDepartmentId,
                departmentCodeRaw: norm.departmentNameRaw ? norm.departmentNameRaw.slice(0, 64) : null,
                roomId,
                dayOfWeek: norm.dayOfWeek,
                sessionOfDay: norm.sessionOfDay ? norm.sessionOfDay.slice(0, 32) : null,
                periodCount: norm.periodCount !== null ? Math.trunc(norm.periodCount) : null,
                plannedPeriods: norm.plannedPeriods !== null ? new Prisma.Decimal(norm.plannedPeriods) : null,
                startDate: norm.startDate ? new Date(`${norm.startDate}T00:00:00Z`) : null,
                endDate: norm.endDate ? new Date(`${norm.endDate}T00:00:00Z`) : null,
                phaseType: norm.phaseType,
                sourceSheet: row.sourceSheet,
                sourceRow: row.sourceRow,
                importBatchId: params.batchId,
                status: "ACTIVE",
                metadataJson: sanitizeJsonSafe(metadata),
              },
            });
            assignmentMap.set(row.businessKey, updatedAssignment);
            appliedUpdated++;

            lineages.push({
              batchId: params.batchId,
              entityType: "teaching_assignment",
              entityId: updatedAssignment.id,
              action: "UPDATED",
              previousStateJson: sanitizeJsonSafe(prevSnap),
              newStateJson: sanitizeJsonSafe({
                status: "ACTIVE",
                plannedPeriods: norm.plannedPeriods,
                startDate: norm.startDate,
                endDate: norm.endDate,
              }),
            });
          }
        }

        const chunkSize = 500;
        for (let i = 0; i < newAssignmentRecords.length; i += chunkSize) {
          await tx.teachingAssignment.createMany({ data: newAssignmentRecords.slice(i, i + chunkSize) });
        }
        for (let i = 0; i < lineages.length; i += chunkSize) {
          await tx.importLineage.createMany({ data: lineages.slice(i, i + chunkSize) });
        }

        if (hooks?.beforeCommit) {
          await hooks.beforeCommit();
        }

        await tx.importBatch.update({
          where: { id: params.batchId },
          data: {
            status: "APPLIED",
            appliedAt: new Date(),
            previewVersion: { increment: 1 },
          },
        });
      },
      { timeout: 60_000 }
    );
  } catch (err) {
    const existingSummary = (preCheck.summaryJson as Record<string, unknown>) ?? {};
    await prisma.importBatch.update({
      where: { id: params.batchId },
      data: {
        status: "FAILED",
        summaryJson: sanitizeJsonSafe({
          ...existingSummary,
          error_message: err instanceof Error ? err.message : String(err),
        }),
      },
    });
    await recordAuditLog({
      actorId: params.actorId,
      action: "IMPORT_APPLY_FAILED",
      entityType: "import_batch",
      entityId: params.batchId,
      scope: `SEMESTER:${preCheck.semester.code}`,
      redactedAfter: { error: err instanceof Error ? err.message : String(err) },
      requestId: params.requestId,
    });
    throw err;
  }

  await recordAuditLog({
    actorId: params.actorId,
    action: "IMPORT_APPLIED",
    entityType: "import_batch",
    entityId: params.batchId,
    scope: `SEMESTER:${preCheck.semester.code}`,
    redactedAfter: {
      created_assignments: appliedCreated,
      updated_assignments: appliedUpdated,
      skipped_manual_edits: skippedManualEdits,
    },
    requestId: params.requestId,
  });

  return {
    batch_id: params.batchId,
    status: "APPLIED",
    created_assignments: appliedCreated,
    updated_assignments: appliedUpdated,
    skipped_manual_edits: skippedManualEdits,
  };
}

export async function rollbackImportBatch(params: {
  batchId: string;
  actorId: string;
  authorizedDepartmentIds: string[] | null;
  requestId: string;
}) {
  const preCheck = await prisma.importBatch.findUnique({
    where: { id: params.batchId },
    include: { semester: true },
  });
  if (!preCheck) {
    throw new ImportValidationError("BATCH_NOT_FOUND", "Không tìm thấy batch import.", 404);
  }
  if (!checkBatchDepartmentAuthorization(preCheck.summaryJson, params.authorizedDepartmentIds)) {
    throw new ImportValidationError(
      "FORBIDDEN_DEPARTMENT_SCOPE",
      "Bạn không có quyền rollback batch ngoài phạm vi khoa của mình.",
      403
    );
  }

  const claim = await prisma.importBatch.updateMany({
    where: { id: params.batchId, status: "APPLIED" },
    data: { status: "ROLLING_BACK" },
  });
  if (claim.count === 0) {
    throw new ImportValidationError(
      "CONFLICT_NOT_APPLIED",
      "Chỉ có thể rollback batch đang ở trạng thái APPLIED.",
      409
    );
  }

  let revertedCount = 0;
  let preservedManualEditsCount = 0;
  let preservedSupersededCount = 0;

  try {
    await prisma.$transaction(
      async (tx) => {
        const lineages = await tx.importLineage.findMany({
          where: { batchId: params.batchId, entityType: "teaching_assignment" },
        });
        const targetIds = lineages.map((l) => l.entityId);
        const assignments = await tx.teachingAssignment.findMany({
          where: { id: { in: targetIds } },
        });
        const assignmentById = new Map(assignments.map((a) => [a.id, a]));

        const createdIdsToRollback: string[] = [];

        for (const lin of lineages) {
          const ta = assignmentById.get(lin.entityId);
          if (!ta) continue;
          if (ta.isManuallyEdited) {
            preservedManualEditsCount++;
            continue;
          }
          // Preserve assignments already superseded by a newer applied import batch
          if (ta.importBatchId && ta.importBatchId !== params.batchId) {
            preservedSupersededCount++;
            continue;
          }

          if (lin.action === "CREATED") {
            createdIdsToRollback.push(ta.id);
            revertedCount++;
          } else if (lin.action === "UPDATED" && lin.previousStateJson) {
            const prev = lin.previousStateJson as Record<string, unknown>;
            await tx.teachingAssignment.update({
              where: { id: ta.id },
              data: {
                lecturerId: (prev.lecturerId as string | null) ?? null,
                lecturerCodeRaw: (prev.lecturerCodeRaw as string | null) ?? null,
                lecturerNameRaw: (prev.lecturerNameRaw as string | null) ?? null,
                roomId: (prev.roomId as string | null) ?? null,
                dayOfWeek: typeof prev.dayOfWeek === "number" ? prev.dayOfWeek : null,
                sessionOfDay: (prev.sessionOfDay as string | null) ?? null,
                periodCount: typeof prev.periodCount === "number" ? prev.periodCount : null,
                plannedPeriods:
                  typeof prev.plannedPeriods === "number" ? new Prisma.Decimal(prev.plannedPeriods) : null,
                startDate: typeof prev.startDate === "string" ? new Date(`${prev.startDate}T00:00:00Z`) : null,
                endDate: typeof prev.endDate === "string" ? new Date(`${prev.endDate}T00:00:00Z`) : null,
                phaseType: typeof prev.phaseType === "string" ? prev.phaseType : ta.phaseType,
                status: typeof prev.status === "string" ? prev.status : "ACTIVE",
                importBatchId: (prev.importBatchId as string | null) ?? null,
              },
            });
            revertedCount++;
          }
        }

        const chunkSize = 500;
        for (let i = 0; i < createdIdsToRollback.length; i += chunkSize) {
          await tx.teachingAssignment.updateMany({
            where: { id: { in: createdIdsToRollback.slice(i, i + chunkSize) } },
            data: { status: "ROLLED_BACK" },
          });
        }

        await tx.importBatch.update({
          where: { id: params.batchId },
          data: {
            status: "ROLLED_BACK",
            rolledBackAt: new Date(),
          },
        });
      },
      { timeout: 60_000 }
    );
  } catch (err) {
    await prisma.importBatch.update({
      where: { id: params.batchId },
      data: { status: "APPLIED" },
    });
    throw err;
  }

  await recordAuditLog({
    actorId: params.actorId,
    action: "IMPORT_ROLLED_BACK",
    entityType: "import_batch",
    entityId: params.batchId,
    scope: `SEMESTER:${preCheck.semester.code}`,
    redactedAfter: {
      reverted_count: revertedCount,
      preserved_manual_edits: preservedManualEditsCount,
      preserved_superseded: preservedSupersededCount,
    },
    requestId: params.requestId,
  });

  return {
    batch_id: params.batchId,
    status: "ROLLED_BACK",
    reverted_count: revertedCount,
    preserved_manual_edits: preservedManualEditsCount,
    preserved_superseded: preservedSupersededCount,
  };
}

function escapeCsvFormulaCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildReconciliationCsv(params: {
  batchId: string;
  fileName: string;
  rows: Array<{
    sourceSheet: string;
    sourceRow: number;
    classification: string;
    isHidden: boolean;
    normalizedJson: unknown;
    issuesJson: unknown;
  }>;
  issues: Array<{
    issueType: string;
    severity: string;
    sourceSheet: string;
    sourceRow: number | null;
    message: string;
  }>;
}): string {
  const lines: string[] = [];
  lines.push(
    [
      "RecordType",
      "Sheet",
      "Row",
      "Hidden",
      "ClassificationOrIssue",
      "Severity",
      "CourseCode",
      "SectionName",
      "LecturerCode",
      "LecturerName",
      "PlannedPeriods",
      "Message",
    ]
      .map(escapeCsvFormulaCell)
      .join(",")
  );

  for (const r of params.rows) {
    const norm = (r.normalizedJson ?? {}) as Partial<ParsedImportRow>;
    const rowIssues = Array.isArray(r.issuesJson) ? (r.issuesJson as RowIssue[]) : [];
    const msg = rowIssues.map((i) => i.message).join("; ");
    lines.push(
      [
        "ROW",
        r.sourceSheet,
        r.sourceRow,
        r.isHidden ? "HIDDEN" : "VISIBLE",
        r.classification,
        rowIssues.some((i) => i.severity === "ERROR") ? "ERROR" : rowIssues.length > 0 ? "WARNING" : "INFO",
        norm.courseCode ?? "",
        norm.sectionNameRaw ?? "",
        norm.lecturerCodeRaw ?? "",
        norm.lecturerNameRaw ?? "",
        norm.plannedPeriods ?? "",
        msg,
      ]
        .map(escapeCsvFormulaCell)
        .join(",")
    );
  }

  for (const iss of params.issues) {
    lines.push(
      [
        "RECONCILIATION_ISSUE",
        iss.sourceSheet,
        iss.sourceRow ?? "",
        "",
        iss.issueType,
        iss.severity,
        "",
        "",
        "",
        "",
        "",
        iss.message,
      ]
        .map(escapeCsvFormulaCell)
        .join(",")
    );
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
