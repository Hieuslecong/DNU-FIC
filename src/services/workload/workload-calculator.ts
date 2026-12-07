import crypto from "crypto";
import {
  addDec,
  DEC_ZERO,
  decToNumber,
  DecimalValue,
  maxDec,
  mulDec,
  roundDec,
  subDec,
  toDec,
} from "@/services/workload/decimal-math";
import {
  normalizeEmploymentCategory,
  WorkloadPolicyConfig,
  workloadPolicyConfigSchema,
} from "@/services/workload/policy-schema";
import {
  AssignmentScheduleInput,
  ScheduledSession,
  toDateOnly,
} from "@/services/schedule/schedule-engine";

export function buildScheduleEventKey(
  businessKey: string,
  sessionDate: string,
  isMakeup: boolean
): string {
  const raw = `${businessKey}|${sessionDate}|${isMakeup ? "MAKEUP" : "PLANNED"}`;
  if (raw.length <= 500) return raw;
  return `HASH:${crypto.createHash("sha256").update(raw).digest("hex")}`;
}

export interface PolicyRecordInput {
  id: string;
  name: string;
  policyType: string;
  scopeType: string; // SEMESTER | ACADEMIC_YEAR
  academicYearId: string | null;
  semesterId: string | null;
  employmentCategory: string;
  versionNo: number;
  status: string; // DRAFT | APPROVED | SUPERSEDED | ARCHIVED
  configJson: unknown;
  sourceDocument: string | null;
  effectiveFrom: Date | string | null;
  effectiveTo: Date | string | null;
  isSynthetic: boolean;
}

export interface ConfirmationRecordInput {
  id: string;
  eventKey: string;
  assignmentId: string | null;
  sessionDate: Date | string;
  sessionOfDay: string;
  lecturerId: string | null;
  plannedPeriods: number;
  actualPeriods: number;
  status: string; // PLANNED | PENDING_CONFIRMATION | CONFIRMED | CANCELLED | RESCHEDULED | DISPUTED
  linkedOriginalEventKey: string | null;
}

export interface LecturerWorkloadInput {
  id: string;
  employeeCode: string | null;
  fullName: string;
  departmentId: string | null;
  departmentName: string | null;
  m1Status: string;
  verificationStatus: string;
  roleCodes: string[];
  isSynthetic?: boolean;
}

export type WorkloadComplianceStatus =
  | "ON_TARGET"
  | "UNDER_TARGET"
  | "OVER_TARGET"
  | "OVER_MAX_LIMIT"
  | "POLICY_NOT_CONFIGURED"
  | "INCOMPLETE_DATA";

export interface LecturerWorkloadResult {
  lecturer_id: string;
  employee_code: string | null;
  full_name: string;
  department_id: string | null;
  department_name: string | null;
  m1_status: string;
  verification_status: string;
  // 10 required metrics
  assigned_periods: number;
  scheduled_periods: number;
  confirmed_periods: number;
  planned_equivalent_hours: number | null;
  confirmed_equivalent_hours: number | null;
  adjusted_target: number | null;
  max_permitted_hours: number | null;
  remaining_workload: number | null;
  projected_surplus: number | null;
  confirmed_surplus: number | null;
  // Context & traceability
  base_target_hours: number | null;
  reduction_hours: number | null;
  workload_status: WorkloadComplianceStatus;
  reason_codes: string[];
  policy_version_id: string | null;
  policy_name: string | null;
  policy_version_no: number | null;
  confirmed_sessions_count: number;
  total_sessions_count: number;
  disputed_sessions_count: number;
  source_assignment_ids: string[];
}

export function resolvePolicyForLecturer(params: {
  policies: PolicyRecordInput[];
  semesterId: string;
  academicYearId: string;
  employmentCategory: string;
  referenceDate: string;
  includeDraftPreviewPolicy?: PolicyRecordInput | null;
  allowSyntheticPolicies?: boolean;
}): { policy: PolicyRecordInput; parsedConfig: WorkloadPolicyConfig } | null {
  const normCat = normalizeEmploymentCategory(params.employmentCategory);

  const candidates = [
    ...(params.includeDraftPreviewPolicy ? [params.includeDraftPreviewPolicy] : []),
    ...params.policies.filter((p) => p.status === "APPROVED"),
  ].filter((p) => {
    if (!params.allowSyntheticPolicies && p.isSynthetic && !params.includeDraftPreviewPolicy) {
      return false;
    }
    if (p.scopeType === "SEMESTER" && p.semesterId !== params.semesterId) return false;
    if (p.scopeType === "ACADEMIC_YEAR" && p.academicYearId !== params.academicYearId) return false;

    const pCat = normalizeEmploymentCategory(p.employmentCategory);
    if (pCat !== "ALL" && pCat !== normCat) return false;

    const effFrom = toDateOnly(p.effectiveFrom);
    const effTo = toDateOnly(p.effectiveTo);
    if (effFrom && params.referenceDate < effFrom) return false;
    if (effTo && params.referenceDate > effTo) return false;

    return true;
  });

  if (candidates.length === 0) return null;

  // Prefer preview policy first, then SEMESTER over ACADEMIC_YEAR, then exact category over ALL, then highest versionNo
  candidates.sort((a, b) => {
    if (params.includeDraftPreviewPolicy) {
      if (a.id === params.includeDraftPreviewPolicy.id) return -1;
      if (b.id === params.includeDraftPreviewPolicy.id) return 1;
    }
    const aSem = a.scopeType === "SEMESTER" ? 1 : 0;
    const bSem = b.scopeType === "SEMESTER" ? 1 : 0;
    if (aSem !== bSem) return bSem - aSem;
    const aExact = normalizeEmploymentCategory(a.employmentCategory) === normCat ? 1 : 0;
    const bExact = normalizeEmploymentCategory(b.employmentCategory) === normCat ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return b.versionNo - a.versionNo;
  });

  for (const pol of candidates) {
    const parsed = workloadPolicyConfigSchema.safeParse(pol.configJson);
    if (parsed.success) {
      return { policy: pol, parsedConfig: parsed.data };
    }
  }
  return null;
}

function getClassSizeFactor(studentCount: number | null, config: WorkloadPolicyConfig): DecimalValue {
  if (studentCount === null || config.class_size_tiers.length === 0) return toDec(1);
  for (const tier of config.class_size_tiers) {
    const upperOk =
      tier.max_students === null ||
      tier.max_students === undefined ||
      studentCount <= tier.max_students;
    if (studentCount >= tier.min_students && upperOk) {
      return toDec(tier.factor);
    }
  }
  return toDec(1);
}

function getBaseTargetDecimal(config: WorkloadPolicyConfig): DecimalValue | null {
  if (config.base_target_hours !== null && config.base_target_hours !== undefined) {
    return toDec(config.base_target_hours);
  }
  if (
    config.year_target_hours !== null &&
    config.year_target_hours !== undefined &&
    config.semester_share_ratio !== null &&
    config.semester_share_ratio !== undefined
  ) {
    return mulDec(toDec(config.year_target_hours), toDec(config.semester_share_ratio));
  }
  return null;
}

/**
 * Computes exact Decimal workload metrics for a list of lecturers against
 * semester assignments, expanded sessions, confirmations, and approved policies.
 */
export function calculateLecturerWorkloads(params: {
  lecturers: LecturerWorkloadInput[];
  assignments: Array<AssignmentScheduleInput & { studentCount?: number | null }>;
  sessions: ScheduledSession[];
  confirmations: ConfirmationRecordInput[];
  policies: PolicyRecordInput[];
  semesterId: string;
  academicYearId: string;
  referenceDate: string;
  weekNoFilter?: number | null;
  includeDraftPreviewPolicy?: PolicyRecordInput | null;
  allowSyntheticPolicies?: boolean;
}): LecturerWorkloadResult[] {
  const confirmationByEventKey = new Map<string, ConfirmationRecordInput>();
  for (const c of params.confirmations) {
    confirmationByEventKey.set(c.eventKey, c);
  }

  const assignmentMap = new Map(params.assignments.map((a) => [a.id, a]));
  const activeAssignments = params.assignments.filter((a) => a.status === "ACTIVE");

  return params.lecturers.map((lec) => {
    const lecAssignments = activeAssignments.filter((a) => a.lecturerId === lec.id);
    const lecSessions = params.sessions.filter(
      (s) =>
        s.lecturerId === lec.id &&
        (params.weekNoFilter === null || params.weekNoFilter === undefined
          ? true
          : s.weekNo === params.weekNoFilter)
    );

    // Assigned periods come from ACTIVE TKB assignments (if week filter applied, sum matching week sessions or all semester assignments)
    const assignedDec = lecAssignments.reduce(
      (acc, a) => addDec(acc, toDec(a.plannedPeriods ?? 0)),
      DEC_ZERO
    );

    let scheduledDec = DEC_ZERO;
    let confirmedDec = DEC_ZERO;
    let confirmedSessionsCount = 0;
    let disputedSessionsCount = 0;
    let effectiveTotalSessionsCount = 0;

    // Track per-session effective periods & confirmed periods for equivalent-hour computation
    const sessionDetails: Array<{
      assignment: (AssignmentScheduleInput & { studentCount?: number | null }) | undefined;
      phaseType: string;
      scheduledPeriods: DecimalValue;
      confirmedPeriods: DecimalValue;
    }> = [];

    for (const sess of lecSessions) {
      const isMakeup = sess.status === "MAKEUP";
      const eventKey = buildScheduleEventKey(
        assignmentMap.get(sess.assignmentId)?.businessKey ?? sess.assignmentId,
        sess.date,
        isMakeup
      );
      const conf = confirmationByEventKey.get(eventKey);

      const effectiveStatus = conf?.status ?? sess.status;
      if (effectiveStatus === "CANCELLED" || effectiveStatus === "RESCHEDULED") {
        // Cancelled / rescheduled original slots yield 0 periods (makeup slot carries periods once)
        continue;
      }

      effectiveTotalSessionsCount += 1;
      const sessPlannedDec = toDec(sess.periodCount || 0);
      scheduledDec = addDec(scheduledDec, sessPlannedDec);

      let sessConfDec = DEC_ZERO;
      if (conf?.status === "CONFIRMED") {
        sessConfDec = toDec(conf.actualPeriods);
        confirmedDec = addDec(confirmedDec, sessConfDec);
        confirmedSessionsCount += 1;
      } else if (conf?.status === "DISPUTED") {
        disputedSessionsCount += 1;
      }

      sessionDetails.push({
        assignment: assignmentMap.get(sess.assignmentId),
        phaseType: sess.phaseType,
        scheduledPeriods: sessPlannedDec,
        confirmedPeriods: sessConfDec,
      });
    }

    const assignedPeriods = decToNumber(assignedDec, 2);
    const scheduledPeriods = decToNumber(scheduledDec, 2);
    const confirmedPeriods = decToNumber(confirmedDec, 2);

    const normCat = normalizeEmploymentCategory(lec.m1Status);
    const reasonCodes: string[] = [];

    if (normCat === "UNKNOWN") {
      reasonCodes.push("M1_UNVERIFIED_D04");
    }

    const matched =
      normCat === "UNKNOWN"
        ? null
        : resolvePolicyForLecturer({
            policies: params.policies,
            semesterId: params.semesterId,
            academicYearId: params.academicYearId,
            employmentCategory: normCat,
            referenceDate: params.referenceDate,
            includeDraftPreviewPolicy: params.includeDraftPreviewPolicy,
            allowSyntheticPolicies:
              (params.allowSyntheticPolicies ?? true) && Boolean(lec.isSynthetic),
          });

    if (!matched) {
      if (normCat !== "UNKNOWN") reasonCodes.push("POLICY_NOT_CONFIGURED_D05");
      return {
        lecturer_id: lec.id,
        employee_code: lec.employeeCode,
        full_name: lec.fullName,
        department_id: lec.departmentId,
        department_name: lec.departmentName,
        m1_status: lec.m1Status,
        verification_status: lec.verificationStatus,
        assigned_periods: assignedPeriods,
        scheduled_periods: scheduledPeriods,
        confirmed_periods: confirmedPeriods,
        planned_equivalent_hours: null,
        confirmed_equivalent_hours: null,
        adjusted_target: null,
        max_permitted_hours: null,
        remaining_workload: null,
        projected_surplus: null,
        confirmed_surplus: null,
        base_target_hours: null,
        reduction_hours: null,
        workload_status: normCat === "UNKNOWN" ? "INCOMPLETE_DATA" : "POLICY_NOT_CONFIGURED",
        reason_codes: reasonCodes,
        policy_version_id: null,
        policy_name: null,
        policy_version_no: null,
        confirmed_sessions_count: confirmedSessionsCount,
        total_sessions_count: effectiveTotalSessionsCount,
        disputed_sessions_count: disputedSessionsCount,
        source_assignment_ids: lecAssignments.map((a) => a.id),
      };
    }

    const { policy, parsedConfig } = matched;
    const scale = parsedConfig.rounding_scale ?? 2;
    const baseTargetDec = getBaseTargetDecimal(parsedConfig);
    if (baseTargetDec === null) {
      reasonCodes.push("POLICY_MISSING_TARGET");
      return {
        lecturer_id: lec.id,
        employee_code: lec.employeeCode,
        full_name: lec.fullName,
        department_id: lec.departmentId,
        department_name: lec.departmentName,
        m1_status: lec.m1Status,
        verification_status: lec.verificationStatus,
        assigned_periods: assignedPeriods,
        scheduled_periods: scheduledPeriods,
        confirmed_periods: confirmedPeriods,
        planned_equivalent_hours: null,
        confirmed_equivalent_hours: null,
        adjusted_target: null,
        max_permitted_hours: null,
        remaining_workload: null,
        projected_surplus: null,
        confirmed_surplus: null,
        base_target_hours: null,
        reduction_hours: null,
        workload_status: "POLICY_NOT_CONFIGURED",
        reason_codes: reasonCodes,
        policy_version_id: policy.id,
        policy_name: policy.name,
        policy_version_no: policy.versionNo,
        confirmed_sessions_count: confirmedSessionsCount,
        total_sessions_count: effectiveTotalSessionsCount,
        disputed_sessions_count: disputedSessionsCount,
        source_assignment_ids: lecAssignments.map((a) => a.id),
      };
    }

    // Reductions for dual-role / leadership positions
    let reductionDec = DEC_ZERO;
    for (const rule of parsedConfig.reduction_rules) {
      if (rule.role_code && !lec.roleCodes.includes(rule.role_code)) continue;
      if (rule.reduction_hours !== null && rule.reduction_hours !== undefined) {
        reductionDec = addDec(reductionDec, toDec(rule.reduction_hours));
      }
      if (rule.reduction_percent !== null && rule.reduction_percent !== undefined) {
        const pct = toDec(rule.reduction_percent / 100);
        reductionDec = addDec(reductionDec, mulDec(baseTargetDec, pct));
      }
    }
    const adjustedTargetDec = roundDec(maxDec(DEC_ZERO, subDec(baseTargetDec, reductionDec)), scale);

    // Equivalent hours computed per scheduled session (or fallback to active assignments if unexpanded)
    let plannedEquivDec = DEC_ZERO;
    let confirmedEquivDec = DEC_ZERO;
    const theoryFactor = toDec(parsedConfig.theory_factor);
    const practiceFactor = toDec(parsedConfig.practice_factor);

    if (sessionDetails.length > 0) {
      for (const sd of sessionDetails) {
        const phaseFactor = sd.phaseType === "PRACTICE" ? practiceFactor : theoryFactor;
        const sizeFactor = getClassSizeFactor(sd.assignment?.studentCount ?? null, parsedConfig);
        const combinedFactor = mulDec(phaseFactor, sizeFactor);

        plannedEquivDec = addDec(plannedEquivDec, mulDec(sd.scheduledPeriods, combinedFactor));
        confirmedEquivDec = addDec(confirmedEquivDec, mulDec(sd.confirmedPeriods, combinedFactor));
      }
    } else if (!params.weekNoFilter && lecAssignments.length > 0) {
      for (const a of lecAssignments) {
        const phaseFactor = a.phaseType === "PRACTICE" ? practiceFactor : theoryFactor;
        const sizeFactor = getClassSizeFactor(a.studentCount ?? null, parsedConfig);
        const combinedFactor = mulDec(phaseFactor, sizeFactor);
        plannedEquivDec = addDec(plannedEquivDec, mulDec(toDec(a.plannedPeriods ?? 0), combinedFactor));
      }
    }

    plannedEquivDec = roundDec(plannedEquivDec, scale);
    confirmedEquivDec = roundDec(confirmedEquivDec, scale);

    const remainingDec = roundDec(maxDec(DEC_ZERO, subDec(adjustedTargetDec, plannedEquivDec)), scale);
    const projectedSurplusDec = roundDec(subDec(plannedEquivDec, adjustedTargetDec), scale);
    const confirmedSurplusDec = roundDec(subDec(confirmedEquivDec, adjustedTargetDec), scale);

    const maxPermittedDec =
      parsedConfig.max_permitted_hours !== null && parsedConfig.max_permitted_hours !== undefined
        ? roundDec(toDec(parsedConfig.max_permitted_hours), scale)
        : null;

    let complianceStatus: WorkloadComplianceStatus = "ON_TARGET";
    if (maxPermittedDec !== null && plannedEquivDec > maxPermittedDec) {
      complianceStatus = "OVER_MAX_LIMIT";
    } else if (projectedSurplusDec > DEC_ZERO) {
      complianceStatus = "OVER_TARGET";
    } else if (plannedEquivDec < adjustedTargetDec) {
      complianceStatus = "UNDER_TARGET";
    }

    if (confirmedSessionsCount === 0 && effectiveTotalSessionsCount > 0) {
      reasonCodes.push("NO_TEACHING_CONFIRMATIONS");
    }

    return {
      lecturer_id: lec.id,
      employee_code: lec.employeeCode,
      full_name: lec.fullName,
      department_id: lec.departmentId,
      department_name: lec.departmentName,
      m1_status: lec.m1Status,
      verification_status: lec.verificationStatus,
      assigned_periods: assignedPeriods,
      scheduled_periods: scheduledPeriods,
      confirmed_periods: confirmedPeriods,
      planned_equivalent_hours: decToNumber(plannedEquivDec, scale),
      confirmed_equivalent_hours: decToNumber(confirmedEquivDec, scale),
      adjusted_target: decToNumber(adjustedTargetDec, scale),
      max_permitted_hours: maxPermittedDec !== null ? decToNumber(maxPermittedDec, scale) : null,
      remaining_workload: decToNumber(remainingDec, scale),
      projected_surplus: decToNumber(projectedSurplusDec, scale),
      confirmed_surplus: decToNumber(confirmedSurplusDec, scale),
      base_target_hours: decToNumber(roundDec(baseTargetDec, scale), scale),
      reduction_hours: decToNumber(roundDec(reductionDec, scale), scale),
      workload_status: complianceStatus,
      reason_codes: reasonCodes,
      policy_version_id: policy.id,
      policy_name: policy.name,
      policy_version_no: policy.versionNo,
      confirmed_sessions_count: confirmedSessionsCount,
      total_sessions_count: effectiveTotalSessionsCount,
      disputed_sessions_count: disputedSessionsCount,
      source_assignment_ids: lecAssignments.map((a) => a.id),
    };
  });
}
