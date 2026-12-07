import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AuthContext, recordAuditLog, RoleCode } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeSearchText } from "@/lib/vietnamese";
import { detectScheduleConflicts } from "@/services/schedule/conflict-detector";
import { loadSemesterScheduleBundle } from "@/services/schedule/semester-data";

export interface UnresolvedEntityGroup {
  group_key: string;
  raw_lecturer_code: string | null;
  raw_lecturer_name: string | null;
  normalized_name: string;
  assignment_count: number;
  planned_periods_sum: number;
  course_codes: string[];
  department_codes_raw: string[];
  assignment_ids: string[];
  candidates: Array<{
    lecturer_id: string;
    employee_code: string | null;
    full_name: string;
    department_name: string | null;
    verified_status: string;
    match_reason: string;
  }>;
  reconciliation_status: string;
  latest_action: {
    id: string;
    action: string;
    status: string;
    created_at: string;
  } | null;
}

export const reconcileActionSchema = z.object({
  semester_id: z.string().uuid(),
  action: z.enum([
    "LINK_EXISTING",
    "CREATE_PROVISIONAL",
    "MARK_UNRESOLVED",
    "REJECT_CANDIDATE",
    "APPROVE",
    "UNDO_LINK",
  ]),
  raw_lecturer_code: z.string().trim().max(64).nullable().optional(),
  raw_lecturer_name: z.string().trim().max(200).nullable().optional(),
  target_lecturer_id: z.string().uuid().nullable().optional(),
  provisional_full_name: z.string().trim().min(2).max(200).optional(),
  provisional_employee_code: z.string().trim().max(64).nullable().optional(),
  provisional_department_id: z.string().uuid().nullable().optional(),
  assignment_ids: z.array(z.string().uuid()).max(500).optional(),
  action_id_to_undo: z.string().uuid().optional(),
  expected_assignment_versions: z.record(z.string(), z.number().int().min(1)).optional(),
  reason: z.string().trim().min(3).max(1000),
});

function buildGroupKey(code: string | null | undefined, name: string | null | undefined): string {
  return `${(code ?? "").trim().toUpperCase()}::${normalizeSearchText(name ?? "")}`;
}

export async function computeDataQualitySummary(params: {
  auth: AuthContext;
  semesterId?: string | null;
  departmentId?: string | null;
}) {
  const bundle = await loadSemesterScheduleBundle({
    auth: params.auth,
    semesterId: params.semesterId,
    departmentIdFilter: params.departmentId,
  });

  if (!bundle.semester) {
    return {
      semester: null,
      status_dimensions: {
        import_reconciliation_status: "NO_ACTIVE_SEMESTER",
        identity_verification_status: "NO_ACTIVE_SEMESTER",
        faculty_record_status: "NO_ACTIVE_SEMESTER",
        reporting_eligibility: "EXCLUDED_UNTIL_IMPORT_AND_VERIFICATION",
      },
      row_metrics: {
        source_rows_total: 0,
        unique_assignment_keys: 0,
        exact_duplicates_collapsed: 0,
        resolved_assignment_rows: 0,
        unresolved_identity_rows: 0,
        conflict_rows: 0,
      },
      entity_metrics: {
        verified_lecturer_entities: 0,
        provisional_lecturer_entities: 0,
        unresolved_lecturer_entities: 0,
        note: "Số dòng phân công UNRESOLVED_IDENTITY không phải là số lượng giảng viên.",
      },
      unresolved_groups: [] as UnresolvedEntityGroup[],
      recent_actions: [] as Array<{
        id: string;
        action: string;
        status: string;
        raw_lecturer_code: string | null;
        raw_lecturer_name: string | null;
        target_lecturer_name: string | null;
        affected_count: number;
        reason: string;
        actor_name: string | null;
        created_at: string;
        can_undo: boolean;
      }>,
      as_of: bundle.asOf,
    };
  }

  const semId = bundle.semester.id;

  const [importBatches, allAssignments, allLecturers, actions, rejectedActions] = await Promise.all([
    prisma.importBatch.findMany({
      where: { semesterId: semId, status: { in: ["APPLIED", "COMPLETED"] } },
      include: { _count: { select: { rows: true, issues: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.teachingAssignment.findMany({
      where: { semesterId: semId, status: "ACTIVE" },
      include: {
        courseSection: { include: { course: true } },
        lecturer: { include: { department: true } },
      },
      orderBy: [{ sourceRow: "asc" }],
    }),
    prisma.lecturer.findMany({
      include: { department: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.identityReconciliationAction.findMany({
      where: { semesterId: semId },
      include: {
        actor: { select: { fullName: true } },
        targetLecturer: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.identityReconciliationAction.findMany({
      where: { semesterId: semId, action: "REJECT_CANDIDATE" },
      select: { rawLecturerCode: true, normalizedName: true, targetLecturerId: true },
    }),
  ]);

  const rejectedSet = new Set(
    rejectedActions.map(
      (r) => `${buildGroupKey(r.rawLecturerCode, r.normalizedName)}::${r.targetLecturerId ?? ""}`
    )
  );

  // Scoped assignments by authorized departments
  const deptIds = params.auth.authorizedDepartmentIds();
  const scopedAssignments = allAssignments.filter((a) => {
    if (params.auth.roles.size === 1 && params.auth.roles.has(RoleCode.LECTURER)) {
      return a.lecturerId === params.auth.user.lecturerId;
    }
    if (deptIds !== null) {
      if (a.lecturer?.departmentId && deptIds.includes(a.lecturer.departmentId)) return true;
      if (a.departmentId && deptIds.includes(a.departmentId)) return true;
      return false;
    }
    if (params.departmentId) {
      return a.lecturer?.departmentId === params.departmentId || a.departmentId === params.departmentId;
    }
    return true;
  });

  const sourceRowsTotal = importBatches.reduce((sum, b) => {
    const s = b.summaryJson as Record<string, unknown> | null;
    const rawTotal = typeof s?.totalRows === "number" ? s.totalRows : b._count.rows;
    return sum + rawTotal;
  }, 0);

  const uniqueAssignmentKeys = scopedAssignments.length;
  const exactDuplicatesCollapsed =
    sourceRowsTotal >= uniqueAssignmentKeys ? sourceRowsTotal - uniqueAssignmentKeys : 0;

  const resolvedRows = scopedAssignments.filter((a) => a.lecturerId !== null);
  const unresolvedRows = scopedAssignments.filter((a) => a.lecturerId === null);

  const conflicts = detectScheduleConflicts({
    assignments: bundle.assignments,
    sessions: bundle.sessions,
  });
  const conflictAssignmentIds = new Set(conflicts.flatMap((c) => c.assignmentIds));

  const verifiedEntitySet = new Set<string>();
  const provisionalEntitySet = new Set<string>();
  for (const a of resolvedRows) {
    if (!a.lecturerId || !a.lecturer) continue;
    if (a.lecturer.verifiedStatus === "VERIFIED") verifiedEntitySet.add(a.lecturerId);
    else provisionalEntitySet.add(a.lecturerId);
  }

  // Group unresolved rows into distinct unresolved entities by (rawCode, normalizedName)
  const groupMap = new Map<
    string,
    {
      rawCode: string | null;
      rawName: string | null;
      normName: string;
      rows: typeof unresolvedRows;
      courses: Set<string>;
      depts: Set<string>;
      periodsSum: number;
    }
  >();

  for (const row of unresolvedRows) {
    const gKey = buildGroupKey(row.lecturerCodeRaw, row.lecturerNameRaw);
    const existing = groupMap.get(gKey) ?? {
      rawCode: row.lecturerCodeRaw,
      rawName: row.lecturerNameRaw,
      normName: normalizeSearchText(row.lecturerNameRaw ?? ""),
      rows: [],
      courses: new Set<string>(),
      depts: new Set<string>(),
      periodsSum: 0,
    };
    existing.rows.push(row);
    existing.courses.add(row.courseSection.course.code);
    if (row.departmentCodeRaw) existing.depts.add(row.departmentCodeRaw);
    existing.periodsSum += Number(row.plannedPeriods ?? 0);
    groupMap.set(gKey, existing);
  }

  const latestActionByGroup = new Map<string, (typeof actions)[number]>();
  for (const act of actions) {
    const gk = buildGroupKey(act.rawLecturerCode, act.rawLecturerName ?? act.normalizedName);
    if (!latestActionByGroup.has(gk)) latestActionByGroup.set(gk, act);
  }

  const unresolvedGroups: UnresolvedEntityGroup[] = Array.from(groupMap.entries())
    .map(([gKey, g]) => {
      const candidates: UnresolvedEntityGroup["candidates"] = [];
      for (const lec of allLecturers) {
        if (rejectedSet.has(`${gKey}::${lec.id}`)) continue;
        let reason: string | null = null;
        if (
          g.rawCode &&
          lec.employeeCode &&
          lec.employeeCode.trim().toUpperCase() === g.rawCode.trim().toUpperCase()
        ) {
          reason = "EXACT_EMPLOYEE_CODE";
        } else if (g.normName && lec.searchName === g.normName) {
          reason = "EXACT_NORMALIZED_NAME_SUGGESTION";
        } else if (g.normName.length >= 4 && lec.searchName.includes(g.normName)) {
          reason = "PARTIAL_NAME_CANDIDATE_REVIEW_REQUIRED";
        }
        if (reason) {
          candidates.push({
            lecturer_id: lec.id,
            employee_code: lec.employeeCode,
            full_name: lec.fullName,
            department_name: lec.department?.name ?? null,
            verified_status: lec.verifiedStatus,
            match_reason: reason,
          });
        }
        if (candidates.length >= 5) break;
      }

      const lastAct = latestActionByGroup.get(gKey) ?? null;
      return {
        group_key: gKey,
        raw_lecturer_code: g.rawCode,
        raw_lecturer_name: g.rawName,
        normalized_name: g.normName,
        assignment_count: g.rows.length,
        planned_periods_sum: Math.round(g.periodsSum * 100) / 100,
        course_codes: Array.from(g.courses),
        department_codes_raw: Array.from(g.depts),
        assignment_ids: g.rows.map((r) => r.id),
        candidates,
        reconciliation_status:
          lastAct?.action === "MARK_UNRESOLVED"
            ? "MARKED_UNRESOLVED"
            : "UNRESOLVED_IDENTITY_PENDING",
        latest_action: lastAct
          ? {
              id: lastAct.id,
              action: lastAct.action,
              status: lastAct.status,
              created_at: lastAct.createdAt.toISOString(),
            }
          : null,
      };
    })
    .sort((a, b) => b.assignment_count - a.assignment_count);

  return {
    semester: {
      id: bundle.semester.id,
      code: bundle.semester.code,
      name: bundle.semester.name,
    },
    status_dimensions: {
      import_reconciliation_status:
        exactDuplicatesCollapsed > 0
          ? "RECONCILED_WITH_DUPLICATES_COLLAPSED"
          : uniqueAssignmentKeys > 0
            ? "RECONCILED_CLEAN"
            : "NO_IMPORT_DATA",
      identity_verification_status:
        unresolvedRows.length > 0
          ? "PARTIALLY_UNRESOLVED_IDENTITY"
          : resolvedRows.length > 0
            ? "ALL_IDENTITIES_LINKED"
            : "NO_ASSIGNMENTS",
      faculty_record_status: `${verifiedEntitySet.size} VERIFIED / ${provisionalEntitySet.size} PROVISIONAL`,
      reporting_eligibility:
        unresolvedRows.length > 0
          ? "OFFICIAL_FACULTY_REPORTS_EXCLUDE_UNRESOLVED_ROWS"
          : "ELIGIBLE",
    },
    row_metrics: {
      source_rows_total: sourceRowsTotal,
      unique_assignment_keys: uniqueAssignmentKeys,
      exact_duplicates_collapsed: exactDuplicatesCollapsed,
      resolved_assignment_rows: resolvedRows.length,
      unresolved_identity_rows: unresolvedRows.length,
      conflict_rows: conflictAssignmentIds.size,
    },
    entity_metrics: {
      verified_lecturer_entities: verifiedEntitySet.size,
      provisional_lecturer_entities: provisionalEntitySet.size,
      unresolved_lecturer_entities: unresolvedGroups.length,
      note: "Các tổng hợp nhân sự chính thức tách biệt rõ thực thể giảng viên đã xác minh và các dòng UNRESOLVED_IDENTITY.",
    },
    unresolved_groups: unresolvedGroups.slice(0, 150),
    recent_actions: actions.map((a) => ({
      id: a.id,
      action: a.action,
      status: a.status,
      raw_lecturer_code: a.rawLecturerCode,
      raw_lecturer_name: a.rawLecturerName,
      target_lecturer_name: a.targetLecturer?.fullName ?? null,
      affected_count: a.affectedCount,
      reason: a.reason,
      actor_name: a.actor?.fullName ?? null,
      created_at: a.createdAt.toISOString(),
      can_undo:
        (a.action === "LINK_EXISTING" || a.action === "CREATE_PROVISIONAL") &&
        a.status === "APPLIED" &&
        a.affectedCount > 0,
    })),
    as_of: bundle.asOf,
  };
}

export async function executeIdentityReconciliation(params: {
  auth: AuthContext;
  input: z.infer<typeof reconcileActionSchema>;
  requestId: string;
}) {
  const { auth, input, requestId } = params;
  const semester = await prisma.semester.findUnique({ where: { id: input.semester_id } });
  if (!semester) {
    return { status: 404 as const, code: "SEMESTER_NOT_FOUND", message: "Không tìm thấy học kỳ." };
  }

  // Undo prior LINK_EXISTING or CREATE_PROVISIONAL safely
  if (input.action === "UNDO_LINK") {
    if (!input.action_id_to_undo) {
      return { status: 422 as const, code: "VALIDATION_ERROR", message: "Thiếu action_id_to_undo." };
    }
    const prior = await prisma.identityReconciliationAction.findUnique({
      where: { id: input.action_id_to_undo },
    });
    if (!prior || prior.semesterId !== input.semester_id) {
      return { status: 404 as const, code: "ACTION_NOT_FOUND", message: "Không tìm thấy thao tác đối soát." };
    }
    if (prior.status !== "APPLIED" || !["LINK_EXISTING", "CREATE_PROVISIONAL"].includes(prior.action)) {
      return {
        status: 409 as const,
        code: "ALREADY_UNDONE_OR_NON_REVERSIBLE",
        message: "Thao tác này đã được hoàn tác hoặc không thuộc nhóm có thể hoàn tác liên kết.",
      };
    }

    const ids = Array.isArray(prior.affectedAssignmentIdsJson)
      ? prior.affectedAssignmentIdsJson.map(String)
      : [];

    const result = await prisma.$transaction(async (tx) => {
      const claim = await tx.identityReconciliationAction.updateMany({
        where: { id: prior.id, status: "APPLIED" },
        data: { status: "UNDONE", undoneById: auth.user.id, undoneAt: new Date() },
      });
      if (claim.count === 0) return null;

      if (ids.length > 0) {
        await tx.teachingAssignment.updateMany({
          where: { id: { in: ids }, semesterId: input.semester_id },
          data: {
            lecturerId: prior.previousLecturerId ?? null,
            version: { increment: 1 },
          },
        });
      }

      return tx.identityReconciliationAction.create({
        data: {
          semesterId: input.semester_id,
          action: "UNDO_LINK",
          rawLecturerCode: prior.rawLecturerCode,
          rawLecturerName: prior.rawLecturerName,
          normalizedName: prior.normalizedName,
          targetLecturerId: prior.previousLecturerId,
          previousLecturerId: prior.targetLecturerId,
          affectedAssignmentIdsJson: ids as Prisma.InputJsonValue,
          affectedCount: ids.length,
          status: "APPLIED",
          reason: input.reason,
          actorId: auth.user.id,
        },
      });
    });

    if (!result) {
      return { status: 409 as const, code: "CONCURRENT_MODIFICATION", message: "Thao tác vừa bị thay đổi bởi phiên khác." };
    }

    await recordAuditLog({
      actorId: auth.user.id,
      action: "IDENTITY_RECONCILIATION_UNDO",
      entityType: "IdentityReconciliationAction",
      entityId: result.id,
      scope: "ALL",
      redactedBefore: { revertedActionId: prior.id, targetLecturerId: prior.targetLecturerId },
      redactedAfter: { restoredLecturerId: prior.previousLecturerId, affectedCount: ids.length },
      requestId,
    });

    return { status: 200 as const, record: result };
  }

  const normName = normalizeSearchText(input.raw_lecturer_name ?? "");
  const matchingAssignments = await prisma.teachingAssignment.findMany({
    where: {
      semesterId: input.semester_id,
      status: "ACTIVE",
      ...(input.assignment_ids && input.assignment_ids.length > 0
        ? { id: { in: input.assignment_ids } }
        : {
            lecturerId: null,
            ...(input.raw_lecturer_code ? { lecturerCodeRaw: input.raw_lecturer_code } : {}),
            ...(input.raw_lecturer_name ? { lecturerNameRaw: input.raw_lecturer_name } : {}),
          }),
    },
    select: { id: true, lecturerId: true, version: true },
  });

  if (input.expected_assignment_versions) {
    for (const a of matchingAssignments) {
      const exp = input.expected_assignment_versions[a.id];
      if (exp !== undefined && exp !== a.version) {
        return {
          status: 409 as const,
          code: "CONCURRENT_MODIFICATION",
          message: "Phân công đã được cập nhật bởi phiên khác trước khi đối soát.",
        };
      }
    }
  }

  const deptIds = auth.authorizedDepartmentIds();

  if (input.action === "LINK_EXISTING") {
    if (!input.target_lecturer_id) {
      return { status: 422 as const, code: "VALIDATION_ERROR", message: "Thiếu target_lecturer_id." };
    }
    const targetLec = await prisma.lecturer.findUnique({ where: { id: input.target_lecturer_id } });
    if (!targetLec) {
      return { status: 404 as const, code: "LECTURER_NOT_FOUND", message: "Không tìm thấy giảng viên đích." };
    }
    if (deptIds !== null && (!targetLec.departmentId || !deptIds.includes(targetLec.departmentId))) {
      return { status: 403 as const, code: "FORBIDDEN", message: "Không có quyền liên kết sang giảng viên thuộc khoa khác." };
    }
    if (matchingAssignments.length === 0) {
      return { status: 409 as const, code: "NO_UNRESOLVED_ROWS", message: "Không còn phân công chưa khớp danh tính để liên kết." };
    }

    const ids = matchingAssignments.map((m) => m.id);
    const created = await prisma.$transaction(async (tx) => {
      const upd = await tx.teachingAssignment.updateMany({
        where: { id: { in: ids }, lecturerId: null },
        data: { lecturerId: targetLec.id, version: { increment: 1 } },
      });
      if (upd.count === 0) return null;
      return tx.identityReconciliationAction.create({
        data: {
          semesterId: input.semester_id,
          action: "LINK_EXISTING",
          rawLecturerCode: input.raw_lecturer_code ?? null,
          rawLecturerName: input.raw_lecturer_name ?? null,
          normalizedName: normName,
          targetLecturerId: targetLec.id,
          previousLecturerId: null,
          affectedAssignmentIdsJson: ids as Prisma.InputJsonValue,
          affectedCount: upd.count,
          status: "APPLIED",
          reason: input.reason,
          actorId: auth.user.id,
        },
      });
    });

    if (!created) {
      return { status: 409 as const, code: "CONCURRENT_MODIFICATION", message: "Các dòng phân công đã được liên kết bởi phiên khác." };
    }

    await recordAuditLog({
      actorId: auth.user.id,
      action: "IDENTITY_RECONCILIATION_LINKED",
      entityType: "IdentityReconciliationAction",
      entityId: created.id,
      scope: targetLec.departmentId ?? "ALL",
      redactedAfter: { targetLecturerId: targetLec.id, affectedCount: created.affectedCount },
      requestId,
    });
    return { status: 201 as const, record: created };
  }

  if (input.action === "CREATE_PROVISIONAL") {
    const fullName = input.provisional_full_name ?? input.raw_lecturer_name ?? "";
    if (fullName.trim().length < 2) {
      return { status: 422 as const, code: "VALIDATION_ERROR", message: "Tên hồ sơ tạm không hợp lệ." };
    }
    if (
      input.provisional_department_id &&
      deptIds !== null &&
      !deptIds.includes(input.provisional_department_id)
    ) {
      return { status: 403 as const, code: "FORBIDDEN", message: "Không được tạo hồ sơ cho khoa khác." };
    }

    // Never inherit course_department implicitly; use explicit provisional_department_id only (nullable)
    const ids = matchingAssignments.map((m) => m.id);
    const created = await prisma.$transaction(async (tx) => {
      const lec = await tx.lecturer.create({
        data: {
          employeeCode: input.provisional_employee_code?.trim() || null,
          fullName: fullName.trim(),
          searchName: normalizeSearchText(fullName),
          departmentId: input.provisional_department_id ?? null,
          verifiedStatus: "PROVISIONAL",
          isSynthetic: Boolean(input.provisional_employee_code?.startsWith("SYN-")),
        },
      });
      if (ids.length > 0) {
        await tx.teachingAssignment.updateMany({
          where: { id: { in: ids }, lecturerId: null },
          data: { lecturerId: lec.id, version: { increment: 1 } },
        });
      }
      return tx.identityReconciliationAction.create({
        data: {
          semesterId: input.semester_id,
          action: "CREATE_PROVISIONAL",
          rawLecturerCode: input.raw_lecturer_code ?? null,
          rawLecturerName: input.raw_lecturer_name ?? fullName.trim(),
          normalizedName: normalizeSearchText(fullName),
          targetLecturerId: lec.id,
          previousLecturerId: null,
          affectedAssignmentIdsJson: ids as Prisma.InputJsonValue,
          affectedCount: ids.length,
          status: "APPLIED",
          reason: input.reason,
          actorId: auth.user.id,
        },
      });
    });

    await recordAuditLog({
      actorId: auth.user.id,
      action: "IDENTITY_PROVISIONAL_CREATED",
      entityType: "IdentityReconciliationAction",
      entityId: created.id,
      scope: input.provisional_department_id ?? "UNASSIGNED",
      redactedAfter: { targetLecturerId: created.targetLecturerId, affectedCount: created.affectedCount },
      requestId,
    });
    return { status: 201 as const, record: created };
  }

  if (input.action === "APPROVE") {
    if (!input.target_lecturer_id) {
      return { status: 422 as const, code: "VALIDATION_ERROR", message: "Thiếu target_lecturer_id để phê duyệt đối soát." };
    }
    const targetLec = await prisma.lecturer.findUnique({ where: { id: input.target_lecturer_id } });
    if (!targetLec) {
      return { status: 404 as const, code: "LECTURER_NOT_FOUND", message: "Không tìm thấy giảng viên." };
    }
    const updatedLec = await prisma.lecturer.update({
      where: { id: targetLec.id },
      data: { verifiedStatus: "VERIFIED", version: { increment: 1 } },
    });
    const act = await prisma.identityReconciliationAction.create({
      data: {
        semesterId: input.semester_id,
        action: "APPROVE",
        rawLecturerCode: updatedLec.employeeCode,
        rawLecturerName: updatedLec.fullName,
        normalizedName: updatedLec.searchName,
        targetLecturerId: updatedLec.id,
        affectedAssignmentIdsJson: [],
        affectedCount: 0,
        status: "APPLIED",
        reason: input.reason,
        actorId: auth.user.id,
      },
    });
    await recordAuditLog({
      actorId: auth.user.id,
      action: "IDENTITY_RECONCILIATION_APPROVED",
      entityType: "IdentityReconciliationAction",
      entityId: act.id,
      scope: updatedLec.departmentId ?? "ALL",
      redactedAfter: { lecturerId: updatedLec.id, verifiedStatus: updatedLec.verifiedStatus },
      requestId,
    });
    return { status: 200 as const, record: act };
  }

  // MARK_UNRESOLVED or REJECT_CANDIDATE
  const act = await prisma.identityReconciliationAction.create({
    data: {
      semesterId: input.semester_id,
      action: input.action,
      rawLecturerCode: input.raw_lecturer_code ?? null,
      rawLecturerName: input.raw_lecturer_name ?? null,
      normalizedName: normName,
      targetLecturerId: input.target_lecturer_id ?? null,
      affectedAssignmentIdsJson: [],
      affectedCount: 0,
      status: input.action === "REJECT_CANDIDATE" ? "REJECTED" : "APPLIED",
      reason: input.reason,
      actorId: auth.user.id,
    },
  });

  await recordAuditLog({
    actorId: auth.user.id,
    action: `IDENTITY_RECONCILIATION_${input.action}`,
    entityType: "IdentityReconciliationAction",
    entityId: act.id,
    scope: "ALL",
    redactedAfter: { action: act.action, normalizedName: normName, targetLecturerId: act.targetLecturerId },
    requestId,
  });

  return { status: 201 as const, record: act };
}
