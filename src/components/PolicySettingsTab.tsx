"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, CheckCircle2, Eye, Plus, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PolicyPendingNotice,
  StatusChip,
} from "@/components/StateViews";

interface PolicyItem {
  id: string;
  name: string;
  policy_type: string;
  scope_type: "SEMESTER" | "ACADEMIC_YEAR";
  academic_year_id: string | null;
  academic_year_code: string | null;
  semester_id: string | null;
  semester_code: string | null;
  employment_category: string;
  version_no: number;
  status: string;
  config: {
    base_target_hours?: number | null;
    year_target_hours?: number | null;
    semester_share_ratio?: number | null;
    max_permitted_hours?: number | null;
    theory_factor?: number;
    practice_factor?: number;
    class_size_tiers?: Array<{ min_students: number; max_students?: number | null; factor: number }>;
    reduction_rules?: Array<{ code: string; label: string; role_code?: string | null; reduction_hours?: number | null; reduction_percent?: number | null }>;
  };
  source_document: string | null;
  effective_from: string | null;
  effective_to: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  is_synthetic: boolean;
}

interface PreviewResponse {
  preview_policy_id: string;
  preview_policy_name: string;
  affected_lecturers: number;
  kpis: {
    total_planned_equivalent_hours: number | null;
    under_target_count: number;
    over_target_count: number;
    over_max_limit_count: number;
  };
  sample_items: Array<{
    lecturer_id: string;
    full_name: string;
    m1_status: string;
    scheduled_periods: number;
    planned_equivalent_hours: number | null;
    adjusted_target: number | null;
    workload_status: string;
  }>;
}

export function PolicySettingsTab() {
  const { user, semesters, academicYears, selectedSemesterId } = useAuth();
  const qc = useQueryClient();

  const canCreate = user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF"].includes(r)) ?? false;
  const canApprove = user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD"].includes(r)) ?? false;

  const [name, setName] = useState("");
  const [scopeType, setScopeType] = useState<"SEMESTER" | "ACADEMIC_YEAR">("SEMESTER");
  const [employmentCategory, setEmploymentCategory] = useState("VERIFIED_M1");
  const [sourceDocument, setSourceDocument] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("2026-09-01");
  const [effectiveTo, setEffectiveTo] = useState("2027-06-30");
  const [baseTargetHours, setBaseTargetHours] = useState("150");
  const [yearTargetHours, setYearTargetHours] = useState("270");
  const [semesterShareRatio, setSemesterShareRatio] = useState("0.55");
  const [maxPermittedHours, setMaxPermittedHours] = useState("260");
  const [theoryFactor, setTheoryFactor] = useState("1.0");
  const [practiceFactor, setPracticeFactor] = useState("0.7");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);

  const policiesQuery = useQuery({
    queryKey: ["workload-policies"],
    queryFn: () => apiFetch<PolicyItem[]>("/policies"),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const config =
        scopeType === "SEMESTER"
          ? {
              base_target_hours: Number(baseTargetHours),
              max_permitted_hours: maxPermittedHours ? Number(maxPermittedHours) : null,
              theory_factor: Number(theoryFactor),
              practice_factor: Number(practiceFactor),
              class_size_tiers: [],
              reduction_rules: [],
              rounding_scale: 2,
            }
          : {
              year_target_hours: Number(yearTargetHours),
              semester_share_ratio: Number(semesterShareRatio),
              max_permitted_hours: maxPermittedHours ? Number(maxPermittedHours) : null,
              theory_factor: Number(theoryFactor),
              practice_factor: Number(practiceFactor),
              class_size_tiers: [],
              reduction_rules: [],
              rounding_scale: 2,
            };

      const targetYearId =
        semesters.find((s) => s.id === selectedSemesterId)?.academic_year_id ?? academicYears[0]?.id ?? null;

      return apiFetch<{ id: string; name: string }>("/policies", {
        method: "POST",
        body: JSON.stringify({
          name,
          scope_type: scopeType,
          semester_id: scopeType === "SEMESTER" ? selectedSemesterId : null,
          academic_year_id: scopeType === "ACADEMIC_YEAR" ? targetYearId : null,
          employment_category: employmentCategory,
          source_document: sourceDocument,
          effective_from: effectiveFrom,
          effective_to: effectiveTo || null,
          is_synthetic: false,
          config,
        }),
      });
    },
    onSuccess: (res) => {
      setFeedback(`Đã tạo bản nháp chính sách "${res.name}" (DRAFT). Hãy chạy Preview Impact trước khi phê duyệt.`);
      setName("");
      setSourceDocument("");
      void qc.invalidateQueries({ queryKey: ["workload-policies"] });
    },
    onError: (err: Error) => {
      setFeedback(`Lỗi tạo chính sách: ${err.message}`);
    },
  });

  const previewMutation = useMutation({
    mutationFn: (policyId: string) =>
      apiFetch<PreviewResponse>(`/policies/${policyId}/preview`, {
        method: "POST",
        body: JSON.stringify({ semester_id: selectedSemesterId || undefined }),
      }),
    onSuccess: (res) => {
      setPreviewData(res);
    },
    onError: (err: Error) => {
      setFeedback(`Lỗi chạy thử Preview: ${err.message}`);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (policyId: string) =>
      apiFetch<{ id: string; status: string }>(`/policies/${policyId}/approve`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      setFeedback("Đã phê duyệt chính sách thành APPROVED và tự động chuyển phiên bản trùng phạm vi cũ sang SUPERSEDED.");
      void qc.invalidateQueries({ queryKey: ["workload-policies"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setFeedback(`Lỗi phê duyệt: ${err.message}`);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (policyId: string) =>
      apiFetch<{ id: string; status: string }>(`/policies/${policyId}/archive`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      setFeedback("Đã lưu trữ chính sách (ARCHIVED).");
      void qc.invalidateQueries({ queryKey: ["workload-policies"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setFeedback(`Lỗi lưu trữ: ${err.message}`);
    },
  });

  const approvedPolicies = (policiesQuery.data ?? []).filter((p) => p.status === "APPROVED");

  return (
    <div className="space-y-6">
      {approvedPolicies.length > 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#15243A]">Đang áp dụng quy định giờ giảng D05</h3>
                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                  Đã phê duyệt D05
                </span>
              </div>
              <p className="mt-1 text-sm text-[#59697D]">
                Đang áp dụng {approvedPolicies.length} phiên bản quy định được phê duyệt:{" "}
                <span className="font-medium text-[#15243A]">
                  {approvedPolicies.map((p) => p.name).join("; ")}
                </span>
                .
              </p>
            </div>
          </div>
        </div>
      ) : (
        <PolicyPendingNotice
          decisionIds={["D05"]}
          title="Quy định giờ giảng theo văn bản chính thức (D05)"
          description="Mọi quy định giờ giảng đều phải qua chu trình DRAFT → Preview Impact → APPROVED. Không dùng một định mức chung cho mọi nhóm giảng viên và không tự động chia đôi định mức năm học."
        />
      )}

      {feedback ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-[#12365A]">
          {feedback}
        </div>
      ) : null}

      {/* Create Draft Form */}
      {canCreate ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5"
        >
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#12365A]" />
            <h2 className="text-base font-semibold text-[#15243A]">Tạo bản nháp quy định giờ giảng (DRAFT)</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Tên quy định</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Quy định định mức M1 HK2 2026-2027"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Phạm vi áp dụng</label>
              <select
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as "SEMESTER" | "ACADEMIC_YEAR")}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              >
                <option value="SEMESTER">Theo Học kỳ (SEMESTER)</option>
                <option value="ACADEMIC_YEAR">Theo Năm học (ACADEMIC_YEAR)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Nhóm giảng viên (D04)</label>
              <select
                value={employmentCategory}
                onChange={(e) => setEmploymentCategory(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              >
                <option value="VERIFIED_M1">VERIFIED_M1 (M1 đã xác minh)</option>
                <option value="OTHER_CORE">OTHER_CORE (Cơ hữu khác)</option>
                <option value="VISITING">VISITING (Thỉnh giảng)</option>
                <option value="UNKNOWN">UNKNOWN (Chưa xác minh)</option>
                <option value="ALL">ALL (Tất cả nhóm)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Số hiệu / Nguồn văn bản ban hành</label>
              <input
                type="text"
                required
                value={sourceDocument}
                onChange={(e) => setSourceDocument(e.target.value)}
                placeholder="VD: QĐ 123/QĐ-ĐHĐN ngày 15/08/2026"
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Hiệu lực từ ngày</label>
              <input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Hết hiệu lực (tuỳ chọn)</label>
              <input
                type="date"
                value={effectiveTo}
                onChange={(e) => setEffectiveTo(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            {scopeType === "SEMESTER" ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#59697D]">Định mức học kỳ (giờ chuẩn)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  required
                  value={baseTargetHours}
                  onChange={(e) => setBaseTargetHours(e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59697D]">Định mức cả năm (giờ chuẩn)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={yearTargetHours}
                    onChange={(e) => setYearTargetHours(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59697D]">Tỷ lệ phân bổ HK (khai báo tường minh)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="1"
                    required
                    value={semesterShareRatio}
                    onChange={(e) => setSemesterShareRatio(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Trần giờ tối đa (tuỳ chọn)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={maxPermittedHours}
                onChange={(e) => setMaxPermittedHours(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Hệ số Lý thuyết (LT)</label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                required
                value={theoryFactor}
                onChange={(e) => setTheoryFactor(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59697D]">Hệ số Thực hành (TH)</label>
              <input
                type="number"
                step="0.05"
                min="0.05"
                required
                value={practiceFactor}
                onChange={(e) => setPracticeFactor(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-sm text-[#15243A]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-[#12365A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0D2742] disabled:opacity-60"
            >
              {createMutation.isPending ? "Đang lưu..." : "Lưu bản nháp (DRAFT)"}
            </button>
          </div>
        </form>
      ) : null}

      {/* Preview Impact Panel */}
      {previewData ? (
        <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#15243A]">
                Kết quả chạy thử (Dry-run Preview): {previewData.preview_policy_name}
              </h3>
              <p className="text-xs text-[#59697D]">
                Chưa làm thay đổi dữ liệu chính thức. Phạm vi ảnh hưởng: {previewData.affected_lecturers} giảng viên.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewData(null)}
              className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#59697D]"
            >
              Đóng Preview
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <div className="text-[11px] text-[#59697D]">Tổng giờ chuẩn DK</div>
              <div className="text-lg font-bold text-[#15243A]">
                {previewData.kpis.total_planned_equivalent_hours ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <div className="text-[11px] text-[#59697D]">Chưa đủ định mức</div>
              <div className="text-lg font-bold text-amber-700">{previewData.kpis.under_target_count}</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <div className="text-[11px] text-[#59697D]">Vượt định mức</div>
              <div className="text-lg font-bold text-blue-700">{previewData.kpis.over_target_count}</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
              <div className="text-[11px] text-[#59697D]">Vượt trần tối đa</div>
              <div className="text-lg font-bold text-red-700">{previewData.kpis.over_max_limit_count}</div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Policy Version History Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#12365A]" />
            <h2 className="text-sm font-semibold text-[#15243A]">Lịch sử phiên bản quy định giờ giảng</h2>
          </div>
        </div>

        {policiesQuery.isLoading ? (
          <div className="p-4">
            <LoadingSkeleton rows={4} />
          </div>
        ) : policiesQuery.isError ? (
          <div className="p-4">
            <ErrorState message={(policiesQuery.error as Error).message} onRetry={() => policiesQuery.refetch()} />
          </div>
        ) : !policiesQuery.data || policiesQuery.data.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="Chưa có phiên bản chính sách nào được lưu"
              description="Tạo bản nháp quy định (DRAFT) ở biểu mẫu phía trên khi Khoa ban hành định mức chính thức D05."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                <tr>
                  <th className="px-4 py-3">Quy định</th>
                  <th className="px-4 py-3">Phạm vi / Nhóm</th>
                  <th className="px-4 py-3">Hệ số &amp; Định mức</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Văn bản / Hiệu lực</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {policiesQuery.data.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#15243A]">
                        {p.name} <span className="font-mono text-[#59697D]">v{p.version_no}</span>
                      </div>
                      {p.is_synthetic ? (
                        <span className="mt-1 inline-block rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                          SYNTHETIC TEST POLICY
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div>
                        {p.scope_type} ({p.semester_code ?? p.academic_year_code ?? "—"})
                      </div>
                      <div className="mt-1">
                        <StatusChip status={p.employment_category} />
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div>
                        ĐM: {p.config.base_target_hours ?? `${p.config.year_target_hours ?? "—"}×${p.config.semester_share_ratio ?? "—"}`} g
                        {p.config.max_permitted_hours ? ` · Trần ${p.config.max_permitted_hours} g` : ""}
                      </div>
                      <div className="text-[#59697D]">
                        LT {p.config.theory_factor ?? "—"} · TH {p.config.practice_factor ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusChip status={p.status} />
                      {p.approved_by ? (
                        <div className="mt-1 text-[11px] text-[#59697D]">Duyệt: {p.approved_by}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[#59697D]">
                      <div>{p.source_document ?? "—"}</div>
                      <div>
                        {p.effective_from ?? "?"} → {p.effective_to ?? "∞"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => previewMutation.mutate(p.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#15243A] hover:bg-[#F8FAFC]"
                        >
                          <Eye className="h-3 w-3" />
                          Chạy thử
                        </button>
                        {p.status === "DRAFT" && canApprove ? (
                          <button
                            type="button"
                            onClick={() => approveMutation.mutate(p.id)}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Phê duyệt
                          </button>
                        ) : null}
                        {(p.status === "DRAFT" || p.status === "APPROVED") && canApprove ? (
                          <button
                            type="button"
                            onClick={() => archiveMutation.mutate(p.id)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#59697D] hover:bg-slate-100"
                          >
                            <Archive className="h-3 w-3" />
                            Lưu trữ
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
