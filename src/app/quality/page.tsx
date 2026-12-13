"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileEdit,
  FileUp,
  Plus,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingSkeleton,
  StatusChip,
} from "@/components/StateViews";
import { QualityEvaluationDetail } from "@/components/QualityEvaluationDetail";
import { QualitySurveysTab } from "@/components/QualitySurveysTab";

interface QualitySummaryPayload {
  semester: { id: string; code: string; name: string } | null;
  kpis: {
    total_assessments: number;
    finalized_count: number;
    pending_review_count: number;
    pending_approval_count: number;
    not_submitted_count: number;
    revision_requested_count: number;
    open_surveys_count: number;
    small_sample_surveys_count: number;
    published_surveys_count: number;
  };
  pending_tasks: Array<{
    id: string;
    title: string;
    count: number;
    target_tab: string;
    status_filter?: string;
  }>;
  status_breakdown: Array<{ status: string; count: number }>;
  as_of: string;
}

interface EvaluationCycleRow {
  id: string;
  name: string;
  semester_id: string;
  semester_code: string;
  department_name: string;
  status: string;
  start_date: string;
  end_date: string;
  assessments_count: number;
  is_synthetic: boolean;
  version: number;
}

interface AssessmentListRow {
  id: string;
  cycle_id: string;
  cycle_name: string;
  semester_code: string;
  lecturer_id: string;
  employee_code: string | null;
  lecturer_name: string;
  department_name: string | null;
  status: string;
  rating_status: string;
  reviews_count: number;
  evidences_count: number;
  updated_at: string;
  version: number;
}

export default function QualityPage() {
  const { user, selectedSemesterId } = useAuth();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<"overview" | "surveys" | "evaluations">("overview");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
  const [cycleName, setCycleName] = useState("");
  const [cycleStart, setCycleStart] = useState("2026-12-01");
  const [cycleEnd, setCycleEnd] = useState("2027-02-28");
  const [cycleFeedback, setCycleFeedback] = useState<string | null>(null);

  const canManageCycles =
    user?.roles.some((r) => ["FACULTY_LEAD", "QA_OFFICER", "ACADEMIC_STAFF"].includes(r)) ?? false;

  const summaryQuery = useQuery({
    queryKey: ["quality-summary", selectedSemesterId],
    queryFn: () =>
      apiFetch<QualitySummaryPayload>(
        `/quality/summary${selectedSemesterId ? `?semester_id=${selectedSemesterId}` : ""}`
      ),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const cyclesQuery = useQuery({
    queryKey: ["quality-cycles", selectedSemesterId],
    queryFn: () =>
      apiFetch<EvaluationCycleRow[]>(
        `/quality/cycles${selectedSemesterId ? `?semester_id=${selectedSemesterId}` : ""}`
      ),
    enabled: activeTab === "evaluations",
  });

  const assessmentsQuery = useQuery({
    queryKey: ["quality-evaluations", selectedSemesterId, statusFilter],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (statusFilter !== "ALL") sp.set("status", statusFilter);
      return apiFetch<AssessmentListRow[]>(`/quality/evaluations?${sp.toString()}`);
    },
    enabled: activeTab === "evaluations",
  });

  const createCycleMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; name: string }>("/quality/cycles", {
        method: "POST",
        body: JSON.stringify({
          semester_id: selectedSemesterId,
          name: cycleName,
          start_date: cycleStart,
          end_date: cycleEnd,
        }),
      }),
    onSuccess: (res) => {
      setCycleName("");
      setCycleFeedback(`Đã tạo đợt đánh giá "${res.name}" (DRAFT).`);
      void qc.invalidateQueries({ queryKey: ["quality-cycles"] });
    },
    onError: (err: Error) => {
      setCycleFeedback(`Lỗi tạo đợt: ${err.message}`);
    },
  });

  const cycleStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: string; expected_version: number }) =>
      apiFetch(`/quality/cycles/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status, expected_version: payload.expected_version }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["quality-cycles"] });
      void qc.invalidateQueries({ queryKey: ["quality-summary"] });
    },
  });

  const filteredAssessments = useMemo(() => assessmentsQuery.data ?? [], [assessmentsQuery.data]);

  const jumpToEvaluations = (status: string) => {
    setStatusFilter(status);
    setActiveTab("evaluations");
  };

  if (summaryQuery.isError && summaryQuery.error instanceof ApiError && summaryQuery.error.status === 403) {
    return (
      <ForbiddenState message="Quản trị viên kỹ thuật không có quyền mặc định đọc nhận xét nhân sự hoặc dữ liệu khảo sát chi tiết." />
    );
  }

  const data = summaryQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Khảo sát &amp; Đánh giá Giảng viên</h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            {data?.semester
              ? `${data.semester.name} • Quy trình đánh giá 3 cấp & Bảo mật ẩn danh (D09–D10)`
              : "Quản trị chất lượng giảng dạy, khảo sát người học và đánh giá học kỳ."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings?tab=documents"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F2D4E] px-3 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#12365A]"
          >
            <FileUp className="h-3.5 w-3.5 text-[#F26722]" />
            Cập nhật tài liệu (PDF / Excel)
          </Link>
          <button
            type="button"
            onClick={() => summaryQuery.refetch()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] shadow-2xs transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? "animate-spin text-[#EA580C]" : "text-[#475569]"}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* 3 Required Tabs inside /quality */}
      <div className="flex gap-3 overflow-x-auto whitespace-nowrap rounded-t-xl border-b border-[#E2E8F0] bg-white px-4 shadow-2xs">
        {[
          { id: "overview" as const, label: "1. Tổng quan" },
          { id: "surveys" as const, label: "2. Khảo sát" },
          { id: "evaluations" as const, label: "3. Đánh giá" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`border-b-2 px-3 py-3 text-sm font-medium transition ${
              activeTab === t.id
                ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]"
                : "border-transparent text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: TỔNG QUAN */}
      {activeTab === "overview" ? (
        summaryQuery.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : summaryQuery.isError ? (
          <ErrorState message={(summaryQuery.error as Error).message} onRetry={() => summaryQuery.refetch()} />
        ) : data ? (
          <div className="space-y-6">
            {/* Clickable KPIs */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              <button
                type="button"
                onClick={() => jumpToEvaluations("ALL")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-[#12365A]"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Hồ sơ đánh giá</span>
                  <ClipboardCheck className="h-4 w-4 text-[#12365A]" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                  {data.kpis.total_assessments}
                </div>
                <div className="text-[11px] text-[#59697D]">Bấm xem tất cả</div>
              </button>

              <button
                type="button"
                onClick={() => jumpToEvaluations("FINALIZED")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-emerald-600"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Đã hoàn thành</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                  {data.kpis.finalized_count}
                </div>
                <div className="text-[11px] text-[#59697D]">Trạng thái FINALIZED</div>
              </button>

              <button
                type="button"
                onClick={() => jumpToEvaluations("SUBMITTED")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-blue-600"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Chờ nhận xét</span>
                  <Clock className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-blue-700">
                  {data.kpis.pending_review_count}
                </div>
                <div className="text-[11px] text-[#59697D]">Chờ TBM / Lãnh đạo</div>
              </button>

              <button
                type="button"
                onClick={() => jumpToEvaluations("UNDER_REVIEW")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-indigo-600"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Chờ phê duyệt</span>
                  <FileEdit className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-indigo-700">
                  {data.kpis.pending_approval_count}
                </div>
                <div className="text-[11px] text-[#59697D]">Cần Lãnh đạo duyệt/chốt</div>
              </button>

              <button
                type="button"
                onClick={() => jumpToEvaluations("DRAFT")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-amber-600"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Chưa nộp</span>
                  <FileEdit className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-amber-700">
                  {data.kpis.not_submitted_count}
                </div>
                <div className="text-[11px] text-[#59697D]">Bản nháp DRAFT</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("surveys")}
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-[#12365A]"
              >
                <div className="flex items-center justify-between text-xs text-[#59697D]">
                  <span>Khảo sát mở / Ẩn mẫu</span>
                  <ShieldAlert className="h-4 w-4 text-[#FF6900]" />
                </div>
                <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                  {data.kpis.open_surveys_count} / {data.kpis.small_sample_surveys_count}
                </div>
                <div className="text-[11px] text-[#59697D]">Đang mở / Chưa đủ mẫu</div>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs lg:col-span-7">
                <h2 className="text-sm font-semibold text-[#0F172A]">Phân bố trạng thái hồ sơ đánh giá</h2>
                <p className="mb-3 text-xs text-[#64748B]">Theo dõi tiến độ nộp tự đánh giá, nhận xét và phê duyệt</p>
                {data.status_breakdown.length === 0 ? (
                  <EmptyState
                    title="Chưa phát sinh hồ sơ đánh giá"
                    description="Tạo đợt đánh giá tại tab 3. Đánh giá để bắt đầu quy trình."
                  />
                ) : (
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.status_breakdown}>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="status" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#475569" }} />
                        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#475569" }} />
                        <Tooltip
                          cursor={{ fill: "#F1F5F9" }}
                          contentStyle={{ borderRadius: "10px", borderColor: "#E2E8F0", fontSize: "12px" }}
                        />
                        <Bar dataKey="count" name="Số hồ sơ" fill="#0F2D4E" radius={[6, 6, 0, 0]} maxBarSize={48} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
                <h2 className="text-sm font-semibold text-[#15243A]">Công việc chất lượng cần xử lý</h2>
                {data.pending_tasks.length === 0 ? (
                  <p className="mt-3 text-xs text-[#59697D]">Không có công việc tồn đọng trong học kỳ đang chọn.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.pending_tasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (t.status_filter) setStatusFilter(t.status_filter);
                            setActiveTab(t.target_tab === "surveys" ? "surveys" : "evaluations");
                          }}
                          className="flex w-full items-center justify-between rounded-lg border border-[#E2E8F0] p-3 text-left text-xs hover:bg-[#F8FAFC]"
                        >
                          <span className="font-medium text-[#15243A]">{t.title}</span>
                          <StatusChip label={String(t.count)} tone="warning" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : null
      ) : null}

      {/* TAB 2: KHẢO SÁT */}
      {activeTab === "surveys" ? <QualitySurveysTab /> : null}

      {/* TAB 3: ĐÁNH GIÁ */}
      {activeTab === "evaluations" ? (
        <div className="space-y-5">
          {canManageCycles ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#15243A]">
                <Plus className="h-4 w-4 text-[#12365A]" />
                Quản lý Đợt đánh giá học kỳ
              </div>
              {cycleFeedback ? (
                <div className="rounded bg-blue-50 px-3 py-2 text-xs text-[#12365A]">{cycleFeedback}</div>
              ) : null}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createCycleMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-2"
              >
                <div className="min-w-[220px] flex-1">
                  <label className="mb-1 block text-[11px] font-medium text-[#59697D]">Tên đợt đánh giá</label>
                  <input
                    type="text"
                    required
                    value={cycleName}
                    onChange={(e) => setCycleName(e.target.value)}
                    placeholder="VD: Đánh giá giảng viên HK2 2026-2027"
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#59697D]">Từ ngày</label>
                  <input
                    type="date"
                    value={cycleStart}
                    onChange={(e) => setCycleStart(e.target.value)}
                    className="h-9 rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#59697D]">Đến ngày</label>
                  <input
                    type="date"
                    value={cycleEnd}
                    onChange={(e) => setCycleEnd(e.target.value)}
                    className="h-9 rounded-lg border border-[#CBD5E1] px-2.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={createCycleMutation.isPending || !selectedSemesterId}
                  className="h-9 rounded-lg bg-[#12365A] px-4 text-xs font-semibold text-white"
                >
                  Tạo đợt (DRAFT)
                </button>
              </form>

              {cyclesQuery.data && cyclesQuery.data.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {cyclesQuery.data.map((cy) => (
                    <div
                      key={cy.id}
                      className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs"
                    >
                      <span className="font-medium text-[#15243A]">{cy.name}</span>
                      <StatusChip status={cy.status} />
                      {cy.status === "DRAFT" ? (
                        <button
                          type="button"
                          onClick={() =>
                            cycleStatusMutation.mutate({
                              id: cy.id,
                              status: "OPEN",
                              expected_version: cy.version,
                            })
                          }
                          className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                        >
                          Mở đợt
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { value: "ALL", label: "Tất cả" },
              { value: "DRAFT", label: "Chưa nộp (DRAFT)" },
              { value: "SUBMITTED", label: "Đã nộp" },
              { value: "UNDER_REVIEW", label: "Đang xem xét" },
              { value: "REVISION_REQUESTED", label: "Cần bổ sung" },
              { value: "APPROVED", label: "Đã duyệt" },
              { value: "FINALIZED", label: "Đã hoàn thành" },
            ].map((chip) => (
              <button
                key={chip.value}
                type="button"
                onClick={() => setStatusFilter(chip.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  statusFilter === chip.value
                    ? "bg-[#12365A] text-white"
                    : "border border-[#E2E8F0] bg-white text-[#59697D]"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {assessmentsQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : assessmentsQuery.isError ? (
            <ErrorState
              message={(assessmentsQuery.error as Error).message}
              onRetry={() => assessmentsQuery.refetch()}
            />
          ) : filteredAssessments.length === 0 ? (
            <EmptyState
              title="Chưa có hồ sơ đánh giá nào khớp bộ lọc"
              description="Chọn bộ lọc khác hoặc mở đợt đánh giá mới để giảng viên nộp hồ sơ tự đánh giá."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                  <tr>
                    <th className="px-4 py-3">Giảng viên</th>
                    <th className="px-4 py-3">Đợt &amp; Học kỳ</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Xếp loại quy chế (D10)</th>
                    <th className="px-4 py-3">Nhận xét / Minh chứng</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredAssessments.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#15243A]">{row.lecturer_name}</div>
                        <div className="font-mono text-[11px] text-[#59697D]">{row.employee_code ?? "—"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{row.cycle_name}</div>
                        <div className="text-[#59697D]">{row.semester_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusChip status={row.status} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusChip status={row.rating_status} />
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {row.reviews_count} nhận xét • {row.evidences_count} minh chứng
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedAssessmentId(row.id)}
                          className="rounded-lg bg-[#12365A] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0D2742]"
                        >
                          Mở phiếu đánh giá
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {selectedAssessmentId ? (
            <QualityEvaluationDetail
              assessmentId={selectedAssessmentId}
              onClose={() => setSelectedAssessmentId(null)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
