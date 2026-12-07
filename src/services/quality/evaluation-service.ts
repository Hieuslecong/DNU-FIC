import { z } from "zod";
import { AuthContext, RoleCode } from "@/lib/auth";
import { sanitizePlainText } from "@/services/quality/security-sanitizer";

export const CYCLE_STATUSES = ["DRAFT", "OPEN", "UNDER_REVIEW", "FINALIZED", "ARCHIVED"] as const;
export const ASSESSMENT_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "REVISION_REQUESTED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "FINALIZED",
] as const;

export const evaluationCriteriaConfigSchema = z.object({
  criteria: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(48),
        label: z.string().trim().min(1).max(200),
        weight_percent: z.number().min(0).max(100),
        max_score: z.number().min(1).max(100).default(100),
      })
    )
    .min(1)
    .max(30),
  rating_tiers: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(120),
        min_score: z.number().min(0).max(100),
      })
    )
    .max(10)
    .default([]),
});

export const createCriteriaSchema = z.object({
  name: z.string().trim().min(2).max(200),
  source_document: z.string().trim().min(2).max(255),
  is_official: z.boolean().default(false),
  is_synthetic: z.boolean().default(false),
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effective_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  config: evaluationCriteriaConfigSchema,
});

export const createCycleSchema = z.object({
  semester_id: z.string().uuid(),
  department_id: z.string().uuid().nullable().optional(),
  unit_id: z.string().uuid().nullable().optional(),
  criteria_version_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(200),
  target_category: z.string().trim().min(2).max(48).default("ALL"),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reviewer_roles: z.array(z.string().trim().min(2).max(48)).min(1).max(10).default(["DEPT_HEAD", "FACULTY_LEAD"]),
  approver_roles: z.array(z.string().trim().min(2).max(48)).min(1).max(10).default(["FACULTY_LEAD"]),
  retention_days: z.number().int().min(30).max(36500).default(1825),
  is_synthetic: z.boolean().default(false),
});

export const updateSelfAssessmentSchema = z.object({
  expected_version: z.number().int().min(1),
  teaching_summary: z.string().max(4000).optional(),
  research_activities: z.string().max(4000).optional(),
  student_supervision: z.string().max(4000).optional(),
  curriculum_development: z.string().max(4000).optional(),
  assigned_tasks: z.string().max(4000).optional(),
  achievements: z.string().max(4000).optional(),
  limitations: z.string().max(4000).optional(),
  improvement_proposals: z.string().max(4000).optional(),
  improvement_plan: z
    .object({
      target_semester_id: z.string().uuid().nullable().optional(),
      goals: z.string().trim().min(2).max(2000),
      actions: z.string().trim().min(2).max(4000),
      support_needed: z.string().max(2000).nullable().optional(),
    })
    .optional(),
});

export type EvaluationAction =
  | "SUBMIT"
  | "REQUEST_REVISION"
  | "APPROVE"
  | "REJECT"
  | "FINALIZE"
  | "REOPEN";

export interface TransitionDecision {
  allowed: boolean;
  statusCode?: number;
  errorCode?: string;
  message?: string;
  nextStatus?: string;
  actorRole?: string;
}

/**
 * Validates Evaluation state-machine transition, RBAC role authorization,
 * self-approval prohibition, finalized immutability, and mandatory reason checks.
 */
export function evaluateAssessmentTransition(params: {
  action: EvaluationAction;
  currentStatus: string;
  cycleStatus: string;
  auth: AuthContext;
  assessmentLecturerId: string;
  reviewerRoles: string[];
  approverRoles: string[];
  reason?: string | null;
}): TransitionDecision {
  const { action, currentStatus, cycleStatus, auth, assessmentLecturerId, reviewerRoles, approverRoles } = params;
  const cleanReason = sanitizePlainText(params.reason ?? "", 1000);

  if (cycleStatus === "ARCHIVED" || (cycleStatus === "FINALIZED" && action !== "REOPEN")) {
    return {
      allowed: false,
      statusCode: 409,
      errorCode: "CYCLE_LOCKED",
      message: "Đợt đánh giá đã chốt hoặc lưu trữ, không thể thay đổi trạng thái.",
    };
  }

  const isOwner = Boolean(auth.user.lecturerId && auth.user.lecturerId === assessmentLecturerId);
  const hasLead = auth.roles.has(RoleCode.FACULTY_LEAD);
  const hasReviewer = auth.hasAnyRole([...reviewerRoles, RoleCode.DEPT_HEAD, RoleCode.FACULTY_LEAD]);
  const hasApprover = auth.hasAnyRole([...approverRoles, RoleCode.FACULTY_LEAD]);

  if (action === "SUBMIT") {
    if (currentStatus !== "DRAFT" && currentStatus !== "REVISION_REQUESTED") {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: `Chỉ được nộp hồ sơ khi đang ở DRAFT hoặc REVISION_REQUESTED (hiện tại: ${currentStatus}).`,
      };
    }
    if (!isOwner && !auth.hasAnyRole([RoleCode.FACULTY_LEAD, RoleCode.ACADEMIC_STAFF])) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Chỉ giảng viên sở hữu hồ sơ hoặc cán bộ được phân quyền mới có thể nộp tự đánh giá.",
      };
    }
    return {
      allowed: true,
      nextStatus: "SUBMITTED",
      actorRole: isOwner ? RoleCode.LECTURER : Array.from(auth.roles)[0] ?? RoleCode.ACADEMIC_STAFF,
    };
  }

  // All leadership/review transitions strictly prohibit self-approval / self-finalization
  if (isOwner && !auth.roles.has(RoleCode.TECH_ADMIN)) {
    return {
      allowed: false,
      statusCode: 403,
      errorCode: "SELF_APPROVAL_FORBIDDEN",
      message: "Giảng viên không được phép tự nhận xét, phê duyệt, từ chối hoặc mở lại hồ sơ của chính mình.",
    };
  }
  if (auth.user.lecturerId === assessmentLecturerId) {
    return {
      allowed: false,
      statusCode: 403,
      errorCode: "SELF_APPROVAL_FORBIDDEN",
      message: "Không được phép tự phê duyệt hoặc thay đổi trạng thái phê duyệt hồ sơ của chính mình.",
    };
  }

  if (action === "REQUEST_REVISION") {
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(currentStatus)) {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: `Không thể yêu cầu bổ sung từ trạng thái ${currentStatus}.`,
      };
    }
    if (!hasReviewer) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Bạn không có vai trò nhận xét để yêu cầu bổ sung.",
      };
    }
    if (cleanReason.length < 5) {
      return {
        allowed: false,
        statusCode: 422,
        errorCode: "REASON_REQUIRED",
        message: "Yêu cầu bổ sung phải ghi rõ lý do (tối thiểu 5 ký tự).",
      };
    }
    return {
      allowed: true,
      nextStatus: "REVISION_REQUESTED",
      actorRole: hasLead ? RoleCode.FACULTY_LEAD : RoleCode.DEPT_HEAD,
    };
  }

  if (action === "APPROVE") {
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(currentStatus)) {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: `Chỉ phê duyệt được từ SUBMITTED hoặc UNDER_REVIEW (hiện tại: ${currentStatus}).`,
      };
    }
    if (!hasApprover) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Chỉ Ban lãnh đạo khoa / người phê duyệt được cấu hình mới có quyền APPROVE.",
      };
    }
    return {
      allowed: true,
      nextStatus: "APPROVED",
      actorRole: hasLead ? RoleCode.FACULTY_LEAD : Array.from(auth.roles)[0] ?? RoleCode.FACULTY_LEAD,
    };
  }

  if (action === "REJECT") {
    if (!["SUBMITTED", "UNDER_REVIEW"].includes(currentStatus)) {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: `Chỉ từ chối được từ SUBMITTED hoặc UNDER_REVIEW (hiện tại: ${currentStatus}).`,
      };
    }
    if (!hasApprover) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Chỉ người có thẩm quyền phê duyệt mới được REJECT.",
      };
    }
    if (cleanReason.length < 5) {
      return {
        allowed: false,
        statusCode: 422,
        errorCode: "REASON_REQUIRED",
        message: "Từ chối hồ sơ phải có lý do rõ ràng (tối thiểu 5 ký tự).",
      };
    }
    return {
      allowed: true,
      nextStatus: "REJECTED",
      actorRole: hasLead ? RoleCode.FACULTY_LEAD : Array.from(auth.roles)[0] ?? RoleCode.FACULTY_LEAD,
    };
  }

  if (action === "FINALIZE") {
    if (!["APPROVED", "REJECTED"].includes(currentStatus)) {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: `Chỉ được chốt FINALIZED sau khi đã APPROVED hoặc REJECTED (hiện tại: ${currentStatus}).`,
      };
    }
    if (!hasApprover) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Bạn không có quyền FINALIZE kết quả đánh giá.",
      };
    }
    return {
      allowed: true,
      nextStatus: "FINALIZED",
      actorRole: hasLead ? RoleCode.FACULTY_LEAD : Array.from(auth.roles)[0] ?? RoleCode.FACULTY_LEAD,
    };
  }

  if (action === "REOPEN") {
    if (currentStatus !== "FINALIZED") {
      return {
        allowed: false,
        statusCode: 409,
        errorCode: "INVALID_STATE_TRANSITION",
        message: "Chỉ mở lại (REOPEN) được hồ sơ đang ở trạng thái FINALIZED.",
      };
    }
    if (!hasLead) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: "FORBIDDEN",
        message: "Chỉ Lãnh đạo khoa (FACULTY_LEAD) mới có quyền mở lại hồ sơ đã FINALIZED.",
      };
    }
    if (cleanReason.length < 10) {
      return {
        allowed: false,
        statusCode: 422,
        errorCode: "REASON_REQUIRED",
        message: "Mở lại hồ sơ FINALIZED bắt buộc phải ghi rõ lý do (tối thiểu 10 ký tự).",
      };
    }
    return {
      allowed: true,
      nextStatus: "UNDER_REVIEW",
      actorRole: RoleCode.FACULTY_LEAD,
    };
  }

  return {
    allowed: false,
    statusCode: 400,
    errorCode: "UNKNOWN_ACTION",
    message: "Hành động chuyển trạng thái không hợp lệ.",
  };
}

/**
 * Resolves semester rating label strictly from approved official criteria policy.
 * Never hardcodes institutional thresholds or falls back to AI conclusions.
 */
export function resolvePolicyRatingStatus(params: {
  criteriaVersion: {
    id: string;
    status: string;
    isOfficial: boolean;
    isSynthetic: boolean;
    configJson: unknown;
  } | null;
  lecturerIsSynthetic: boolean;
}): { ratingStatus: string; computedRatingLabel: string | null } {
  const { criteriaVersion, lecturerIsSynthetic } = params;
  if (!criteriaVersion || criteriaVersion.status !== "APPROVED") {
    return { ratingStatus: "POLICY_NOT_CONFIGURED", computedRatingLabel: null };
  }
  if (!criteriaVersion.isOfficial && !(lecturerIsSynthetic && criteriaVersion.isSynthetic)) {
    return { ratingStatus: "POLICY_NOT_CONFIGURED", computedRatingLabel: null };
  }
  if (criteriaVersion.isSynthetic && !lecturerIsSynthetic) {
    return { ratingStatus: "POLICY_NOT_CONFIGURED", computedRatingLabel: null };
  }
  return {
    ratingStatus: "CRITERIA_CONFIGURED_PENDING_SCORING",
    computedRatingLabel: null,
  };
}
