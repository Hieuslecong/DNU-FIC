"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileText,
  History,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Send,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  ErrorState,
  LoadingSkeleton,
  StatusChip,
} from "@/components/StateViews";

interface EvaluationDetailPayload {
  id: string;
  status: string;
  version: number;
  rating_status: string;
  computed_rating_label: string | null;
  submitted_at: string | null;
  finalized_at: string | null;
  cycle: {
    id: string;
    name: string;
    status: string;
    start_date: string;
    end_date: string;
  };
  semester: {
    id: string;
    code: string;
    name: string;
    academic_year_code: string;
  };
  lecturer: {
    id: string;
    employee_code: string | null;
    full_name: string;
    degree: string | null;
    specialization: string | null;
    department_name: string | null;
    unit_name: string | null;
    m1_status: string;
  };
  confirmed_teaching: {
    assigned_periods: number;
    scheduled_periods: number;
    confirmed_periods: number;
    confirmed_equivalent_hours: number | null;
    adjusted_target: number | null;
    workload_status: string;
  };
  self_assessment: {
    teaching_summary: string;
    research_activities: string;
    student_supervision: string;
    curriculum_development: string;
    assigned_tasks: string;
    achievements: string;
    limitations: string;
    improvement_proposals: string;
  };
  survey_results: Array<{
    campaign_id: string;
    campaign_name: string;
    course_code: string;
    section_code: string;
    valid_response_count: number;
    eligible_count: number;
    publish_state: string;
  }>;
  reviews: Array<{
    id: string;
    reviewer_name: string;
    reviewer_role: string;
    content: string;
    recommendation: string;
    status: string;
    evidence_ref: string | null;
    version: number;
    created_at: string;
  }>;
  evidences: Array<{
    id: string;
    title: string;
    category: string;
    reference_url: string | null;
    file_name: string | null;
    notes: string | null;
    uploaded_by: string;
    created_at: string;
  }>;
  improvement_plan: {
    id: string;
    goals: string;
    actions: string;
    support_needed: string | null;
  } | null;
  approval_history: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    from_status: string;
    to_status: string;
    reason: string | null;
    created_at: string;
  }>;
}

export function QualityEvaluationDetail({
  assessmentId,
  onClose,
}: {
  assessmentId: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ["quality-evaluation-detail", assessmentId],
    queryFn: () => apiFetch<EvaluationDetailPayload>(`/quality/evaluations/${assessmentId}`),
  });

  const data = detailQuery.data;

  const [teachingSummary, setTeachingSummary] = useState("");
  const [researchActivities, setResearchActivities] = useState("");
  const [studentSupervision, setStudentSupervision] = useState("");
  const [curriculumDevelopment, setCurriculumDevelopment] = useState("");
  const [assignedTasks, setAssignedTasks] = useState("");
  const [achievements, setAchievements] = useState("");
  const [limitations, setLimitations] = useState("");
  const [improvementProposals, setImprovementProposals] = useState("");
  const [planGoals, setPlanGoals] = useState("");
  const [planActions, setPlanActions] = useState("");
  const [isDirty, setIsDirty] = useState(false);

  const [reviewContent, setReviewContent] = useState("");
  const [reviewRec, setReviewRec] = useState<"COMMENT" | "APPROVE" | "REQUEST_REVISION" | "REJECT">("COMMENT");
  const [evTitle, setEvTitle] = useState("");
  const [evUrl, setEvUrl] = useState("");
  const [actionReason, setActionReason] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setTeachingSummary(data.self_assessment.teaching_summary);
    setResearchActivities(data.self_assessment.research_activities);
    setStudentSupervision(data.self_assessment.student_supervision);
    setCurriculumDevelopment(data.self_assessment.curriculum_development);
    setAssignedTasks(data.self_assessment.assigned_tasks);
    setAchievements(data.self_assessment.achievements);
    setLimitations(data.self_assessment.limitations);
    setImprovementProposals(data.self_assessment.improvement_proposals);
    setPlanGoals(data.improvement_plan?.goals ?? "");
    setPlanActions(data.improvement_plan?.actions ?? "");
    setIsDirty(false);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!data) throw new Error("No evaluation loaded");
      return apiFetch<{ version: number }>(`/quality/evaluations/${assessmentId}`, {
        method: "PATCH",
        body: JSON.stringify({
          expected_version: data.version,
          teaching_summary: teachingSummary,
          research_activities: researchActivities,
          student_supervision: studentSupervision,
          curriculum_development: curriculumDevelopment,
          assigned_tasks: assignedTasks,
          achievements,
          limitations,
          improvement_proposals: improvementProposals,
          ...(planGoals.trim().length >= 2 && planActions.trim().length >= 2
            ? { improvement_plan: { goals: planGoals, actions: planActions } }
            : {}),
        }),
      });
    },
    onSuccess: () => {
      setIsDirty(false);
      setFeedbackMsg("Đã lưu bản nháp hồ sơ đánh giá.");
      void qc.invalidateQueries({ queryKey: ["quality-evaluation-detail", assessmentId] });
      void qc.invalidateQueries({ queryKey: ["quality-evaluations"] });
    },
    onError: (err: Error) => {
      setFeedbackMsg(`Lỗi lưu: ${err.message}`);
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (action: "SUBMIT" | "REQUEST_REVISION" | "APPROVE" | "REJECT" | "FINALIZE" | "REOPEN") => {
      if (!data) throw new Error("No evaluation loaded");
      return apiFetch<{ status: string }>(`/quality/evaluations/${assessmentId}/transition`, {
        method: "POST",
        body: JSON.stringify({
          action,
          expected_version: data.version,
          reason: actionReason.trim() || null,
        }),
      });
    },
    onSuccess: (res) => {
      setActionReason("");
      setFeedbackMsg(`Đã chuyển trạng thái hồ sơ sang: ${res.status}`);
      void qc.invalidateQueries({ queryKey: ["quality-evaluation-detail", assessmentId] });
      void qc.invalidateQueries({ queryKey: ["quality-evaluations"] });
      void qc.invalidateQueries({ queryKey: ["quality-summary"] });
    },
    onError: (err: Error) => {
      setFeedbackMsg(`Lỗi thao tác quy trình: ${err.message}`);
    },
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/quality/evaluations/${assessmentId}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          content: reviewContent,
          recommendation: reviewRec,
          status: "SUBMITTED",
        }),
      }),
    onSuccess: () => {
      setReviewContent("");
      setFeedbackMsg("Đã ghi nhận nhận xét của lãnh đạo.");
      void qc.invalidateQueries({ queryKey: ["quality-evaluation-detail", assessmentId] });
      void qc.invalidateQueries({ queryKey: ["quality-evaluations"] });
    },
    onError: (err: Error) => {
      setFeedbackMsg(`Lỗi gửi nhận xét: ${err.message}`);
    },
  });

  const evidenceMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/quality/evaluations/${assessmentId}/evidence`, {
        method: "POST",
        body: JSON.stringify({
          title: evTitle,
          category: "TEACHING",
          reference_url: evUrl.trim() || null,
        }),
      }),
    onSuccess: () => {
      setEvTitle("");
      setEvUrl("");
      setFeedbackMsg("Đã đính kèm minh chứng.");
      void qc.invalidateQueries({ queryKey: ["quality-evaluation-detail", assessmentId] });
    },
    onError: (err: Error) => {
      setFeedbackMsg(`Lỗi minh chứng: ${err.message}`);
    },
  });

  if (detailQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (detailQuery.isError) {
    const err = detailQuery.error as ApiError;
    return <ErrorState message={err.message} onRetry={() => detailQuery.refetch()} />;
  }
  if (!data) return null;

  const isFinalized = data.status === "FINALIZED";
  const isOwner = Boolean(user?.lecturer_id && user.lecturer_id === data.lecturer.id);
  const canLeadApprove = user?.roles.some((r) => r === "FACULTY_LEAD") ?? false;
  const canReview = user?.roles.some((r) => r === "DEPT_HEAD" || r === "FACULTY_LEAD") ?? false;
  const isEditable =
    !isFinalized &&
    ((isOwner && ["DRAFT", "REVISION_REQUESTED"].includes(data.status)) || canLeadApprove);

  const saveIndicatorText = saveMutation.isPending
    ? "Đang xử lý..."
    : isDirty
      ? "Chưa lưu"
      : data.status === "FINALIZED"
        ? "Đã hoàn thành"
        : data.status === "SUBMITTED" || data.status === "UNDER_REVIEW"
          ? "Chờ phê duyệt"
          : data.status === "REVISION_REQUESTED"
            ? "Cần bổ sung"
            : "Đã lưu";

  return (
    <div className="space-y-5 rounded-xl border border-[#CBD5E1] bg-white p-5">
      {/* Header + Save Status */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-[#15243A]">{data.lecturer.full_name}</h3>
            <StatusChip status={data.status} />
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-[#12365A]">
              {saveIndicatorText}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#59697D]">
            {data.cycle.name} • {data.semester.code} ({data.semester.academic_year_code}) •{" "}
            {data.lecturer.department_name ?? "—"} • Phiên bản v{data.version}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-medium text-[#59697D] hover:bg-[#F8FAFC]"
        >
          Đóng hồ sơ
        </button>
      </div>

      {feedbackMsg ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-[#12365A]">
          {feedbackMsg}
        </div>
      ) : null}

      {data.rating_status === "POLICY_NOT_CONFIGURED" ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-[#475569]">
          <div className="flex items-center gap-2 font-semibold text-[#15243A]">
            <CheckCircle2 className="h-4 w-4 text-[#12365A]" />
            <span>Hồ sơ đánh giá đang mở — cho phép nhận xét, minh chứng và phê duyệt</span>
          </div>
          <p className="mt-1">
            Quy chế xếp loại điểm tổng hợp cuối kỳ chưa gán công thức tự động (POLICY_NOT_CONFIGURED); trưởng bộ môn và lãnh đạo khoa vẫn nhận xét, đính kèm minh chứng và phê duyệt bình thường mà không dùng AI tự kết luận nhân sự.
          </p>
        </div>
      ) : null}

      {/* Stage 4 Confirmed Teaching & Survey Context */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="text-[11px] text-[#59697D]">Tiết đã xác nhận (Stage 4)</div>
          <div className="mt-1 text-lg font-bold text-emerald-700">
            {data.confirmed_teaching.confirmed_periods} / {data.confirmed_teaching.scheduled_periods}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="text-[11px] text-[#59697D]">Giờ chuẩn XN / Định mức</div>
          <div className="mt-1 text-lg font-bold text-[#12365A]">
            {data.confirmed_teaching.confirmed_equivalent_hours ?? "—"} /{" "}
            {data.confirmed_teaching.adjusted_target ?? "—"}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="text-[11px] text-[#59697D]">Phân loại M1 (D04)</div>
          <div className="mt-1">
            <StatusChip status={data.lecturer.m1_status} />
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="text-[11px] text-[#59697D]">Khảo sát học kỳ (D09)</div>
          <div className="mt-1 text-xs font-medium text-[#15243A]">
            {data.survey_results.length === 0
              ? "Chưa có đợt khảo sát"
              : `${data.survey_results.filter((s) => s.publish_state === "PUBLISHED").length}/${data.survey_results.length} đủ mẫu công bố`}
          </div>
        </div>
      </div>

      {/* Self-Assessment Form */}
      <div className="space-y-3 rounded-xl border border-[#E2E8F0] p-4">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#15243A]">
            <FileText className="h-4 w-4 text-[#12365A]" />
            Hồ sơ tự đánh giá giảng viên
          </h4>
          {isFinalized ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Lock className="h-3.5 w-3.5" /> Đã chốt FINALIZED (Bất biến)
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Tổng hợp giảng dạy</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={teachingSummary}
              onChange={(e) => {
                setTeachingSummary(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Nghiên cứu khoa học</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={researchActivities}
              onChange={(e) => {
                setResearchActivities(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Hướng dẫn sinh viên</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={studentSupervision}
              onChange={(e) => {
                setStudentSupervision(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Phát triển bài giảng, giáo trình</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={curriculumDevelopment}
              onChange={(e) => {
                setCurriculumDevelopment(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Nhiệm vụ được giao</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={assignedTasks}
              onChange={(e) => {
                setAssignedTasks(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Kết quả đạt được</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={achievements}
              onChange={(e) => {
                setAchievements(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Hạn chế, khó khăn</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={limitations}
              onChange={(e) => {
                setLimitations(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Đề xuất cải thiện</label>
            <textarea
              rows={2}
              disabled={!isEditable}
              value={improvementProposals}
              onChange={(e) => {
                setImprovementProposals(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] p-2 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Mục tiêu cải thiện kỳ tới</label>
            <input
              type="text"
              disabled={!isEditable}
              value={planGoals}
              onChange={(e) => {
                setPlanGoals(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Hành động thực hiện kỳ tới</label>
            <input
              type="text"
              disabled={!isEditable}
              value={planActions}
              onChange={(e) => {
                setPlanActions(e.target.value);
                setIsDirty(true);
              }}
              className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs text-[#15243A] disabled:bg-slate-50"
            />
          </div>
        </div>

        {isEditable ? (
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#12365A] px-3 py-1.5 text-xs font-semibold text-[#12365A] hover:bg-[#F8FAFC]"
            >
              <Save className="h-3.5 w-3.5" />
              Lưu bản nháp
            </button>
            {(data.status === "DRAFT" || data.status === "REVISION_REQUESTED") ? (
              <button
                type="button"
                disabled={transitionMutation.isPending}
                onClick={() => transitionMutation.mutate("SUBMIT")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#12365A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D2742]"
              >
                <Send className="h-3.5 w-3.5" />
                Nộp tự đánh giá
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Evidences */}
      <div className="space-y-3 rounded-xl border border-[#E2E8F0] p-4">
        <h4 className="text-sm font-semibold text-[#15243A]">Tài liệu minh chứng ({data.evidences.length})</h4>
        {data.evidences.length > 0 ? (
          <ul className="space-y-1.5 text-xs">
            {data.evidences.map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-center justify-between rounded bg-[#F8FAFC] px-3 py-2">
                <div>
                  <span className="font-semibold text-[#15243A]">{ev.title}</span>{" "}
                  <span className="text-[#59697D]">({ev.category})</span>
                </div>
                {ev.reference_url ? (
                  <span className="font-mono text-[11px] text-[#12365A]">{ev.reference_url}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {!isFinalized && (isOwner || canReview) ? (
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Tên tài liệu minh chứng..."
              className="h-8 flex-1 rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
            />
            <input
              type="text"
              value={evUrl}
              onChange={(e) => setEvUrl(e.target.value)}
              placeholder="URL (https://... hoặc /docs/...)"
              className="h-8 flex-1 rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
            />
            <button
              type="button"
              disabled={!evTitle.trim() || evidenceMutation.isPending}
              onClick={() => evidenceMutation.mutate()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#CBD5E1] px-3 text-xs font-medium text-[#15243A]"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm
            </button>
          </div>
        ) : null}
      </div>

      {/* Leadership Reviews & Approval Workflow */}
      <div className="space-y-3 rounded-xl border border-[#E2E8F0] p-4">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#15243A]">
          <MessageSquare className="h-4 w-4 text-[#12365A]" />
          Nhận xét Trưởng bộ môn &amp; Lãnh đạo khoa ({data.reviews.length})
        </h4>
        {data.reviews.length === 0 ? (
          <p className="text-xs text-[#59697D]">Chưa có nhận xét từ cấp quản lý.</p>
        ) : (
          <div className="space-y-2">
            {data.reviews.map((rev) => (
              <div key={rev.id} className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#15243A]">
                    {rev.reviewer_name} ({rev.reviewer_role}) • v{rev.version}
                  </span>
                  <span className="font-mono text-[11px] text-[#59697D]">
                    {rev.recommendation} • {rev.created_at.slice(0, 10)}
                  </span>
                </div>
                <p className="mt-1 text-[#334155]">{rev.content}</p>
              </div>
            ))}
          </div>
        )}

        {canReview && !isOwner && !isFinalized ? (
          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <div className="flex flex-wrap gap-2">
              <select
                value={reviewRec}
                onChange={(e) => setReviewRec(e.target.value as typeof reviewRec)}
                className="h-8 rounded-lg border border-[#CBD5E1] px-2 text-xs"
              >
                <option value="COMMENT">Nhận xét (COMMENT)</option>
                <option value="APPROVE">Đề xuất đạt (APPROVE)</option>
                <option value="REQUEST_REVISION">Đề nghị bổ sung</option>
                <option value="REJECT">Không đạt</option>
              </select>
              <input
                type="text"
                value={reviewContent}
                onChange={(e) => setReviewContent(e.target.value)}
                placeholder="Nhập nội dung nhận xét chuyên môn..."
                className="h-8 flex-1 rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
              />
              <button
                type="button"
                disabled={reviewContent.trim().length < 3 || reviewMutation.isPending}
                onClick={() => reviewMutation.mutate()}
                className="h-8 rounded-lg bg-[#12365A] px-3 text-xs font-semibold text-white"
              >
                Gửi nhận xét
              </button>
            </div>
          </div>
        ) : null}

        {canReview && !isOwner ? (
          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Lý do chuyển trạng thái (bắt buộc >=5 ký tự khi Request Revision/Reject; >=10 ký tự khi Reopen)..."
              className="h-8 w-full rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              {["SUBMITTED", "UNDER_REVIEW"].includes(data.status) ? (
                <>
                  <button
                    type="button"
                    onClick={() => transitionMutation.mutate("REQUEST_REVISION")}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                  >
                    Yêu cầu bổ sung
                  </button>
                  {canLeadApprove ? (
                    <>
                      <button
                        type="button"
                        onClick={() => transitionMutation.mutate("APPROVE")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Phê duyệt
                      </button>
                      <button
                        type="button"
                        onClick={() => transitionMutation.mutate("REJECT")}
                        className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700"
                      >
                        Từ chối
                      </button>
                    </>
                  ) : null}
                </>
              ) : null}
              {canLeadApprove && ["APPROVED", "REJECTED"].includes(data.status) ? (
                <button
                  type="button"
                  onClick={() => transitionMutation.mutate("FINALIZE")}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#12365A] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Lock className="h-3.5 w-3.5" /> Chốt kết quả (FINALIZE)
                </button>
              ) : null}
              {canLeadApprove && isFinalized ? (
                <button
                  type="button"
                  onClick={() => transitionMutation.mutate("REOPEN")}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Mở lại (REOPEN)
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Approval History */}
      <div className="space-y-2 rounded-xl border border-[#E2E8F0] p-4">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#15243A]">
          <History className="h-4 w-4 text-[#12365A]" />
          Lịch sử phê duyệt &amp; thay đổi trạng thái ({data.approval_history.length})
        </h4>
        {data.approval_history.length === 0 ? (
          <p className="text-xs text-[#59697D]">Chưa có sự kiện chuyển trạng thái nào.</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {data.approval_history.map((ev) => (
              <li key={ev.id} className="flex flex-wrap justify-between border-b border-[#E2E8F0] py-1.5 last:border-0">
                <span>
                  <span className="font-semibold text-[#15243A]">{ev.actor_name}</span> ({ev.actor_role}):{" "}
                  <span className="font-mono">{ev.action}</span> ({ev.from_status} → {ev.to_status})
                  {ev.reason ? ` — "${ev.reason}"` : ""}
                </span>
                <span className="font-mono text-[11px] text-[#59697D]">{ev.created_at.slice(0, 16).replace("T", " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
