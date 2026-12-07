"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  RotateCcw,
  ShieldAlert,
  UserPlus,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, StatusChip } from "@/components/StateViews";
import { Button } from "@/components/ui/button";

interface UnresolvedCandidate {
  lecturer_id: string;
  employee_code: string | null;
  full_name: string;
  department_name: string | null;
  verified_status: string;
  match_reason: string;
}

interface UnresolvedGroup {
  group_key: string;
  raw_lecturer_code: string | null;
  raw_lecturer_name: string | null;
  normalized_name: string;
  assignment_count: number;
  planned_periods_sum: number;
  course_codes: string[];
  department_codes_raw: string[];
  assignment_ids: string[];
  candidates: UnresolvedCandidate[];
  reconciliation_status: string;
  latest_action: {
    id: string;
    action: string;
    status: string;
    created_at: string;
  } | null;
}

interface RecentReconcileAction {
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
}

interface DataQualitySummaryPayload {
  semester: { id: string; code: string; name: string } | null;
  status_dimensions: {
    import_reconciliation_status: string;
    identity_verification_status: string;
    faculty_record_status: string;
    reporting_eligibility: string;
  };
  row_metrics: {
    source_rows_total: number;
    unique_assignment_keys: number;
    exact_duplicates_collapsed: number;
    resolved_assignment_rows: number;
    unresolved_identity_rows: number;
    conflict_rows: number;
  };
  entity_metrics: {
    verified_lecturer_entities: number;
    provisional_lecturer_entities: number;
    unresolved_lecturer_entities: number;
    note: string;
  };
  unresolved_groups: UnresolvedGroup[];
  recent_actions: RecentReconcileAction[];
  as_of: string;
}

export function DataQualityTab() {
  const { user, selectedSemesterId, departments } = useAuth();
  const queryClient = useQueryClient();

  const [searchText, setSearchText] = useState("");
  const [activeGroup, setActiveGroup] = useState<UnresolvedGroup | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>("");
  const [provisionalName, setProvisionalName] = useState<string>("");
  const [provisionalCode, setProvisionalCode] = useState<string>("");
  const [provisionalDeptId, setProvisionalDeptId] = useState<string>("");
  const [actionReason, setActionReason] = useState<string>("");
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const canMutate =
    user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF"].includes(r)) ?? false;

  const dqQuery = useQuery({
    queryKey: ["data-quality-summary", selectedSemesterId],
    enabled: Boolean(selectedSemesterId),
    queryFn: () =>
      apiFetch<DataQualitySummaryPayload>(
        `/data-quality/summary${selectedSemesterId ? `?semester_id=${selectedSemesterId}` : ""}`
      ),
  });

  const filteredGroups = useMemo(() => {
    const list = dqQuery.data?.unresolved_groups ?? [];
    const q = searchText.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (g) =>
        (g.raw_lecturer_name ?? "").toLowerCase().includes(q) ||
        (g.raw_lecturer_code ?? "").toLowerCase().includes(q) ||
        g.course_codes.some((c) => c.toLowerCase().includes(q))
    );
  }, [dqQuery.data?.unresolved_groups, searchText]);

  const reconcileMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch("/data-quality/reconcile", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setFeedback({ kind: "ok", text: "Đã lưu thao tác đối soát danh tính và ghi Audit Log." });
      setActiveGroup(null);
      setActionReason("");
      queryClient.invalidateQueries({ queryKey: ["data-quality-summary"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
    },
    onError: (err: Error) => {
      setFeedback({ kind: "err", text: err.message });
    },
  });

  if (!selectedSemesterId) {
    return (
      <EmptyState
        title="Chưa chọn học kỳ"
        description="Vui lòng chọn học kỳ ở thanh trên cùng để xem chất lượng dữ liệu."
      />
    );
  }

  if (dqQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (dqQuery.isError) {
    return (
      <ErrorState
        message={(dqQuery.error as Error).message}
        onRetry={() => dqQuery.refetch()}
      />
    );
  }

  const data = dqQuery.data;
  if (!data) return null;

  const openGroupPanel = (g: UnresolvedGroup) => {
    setActiveGroup(g);
    setSelectedCandidateId(g.candidates[0]?.lecturer_id ?? "");
    setProvisionalName(g.raw_lecturer_name ?? "");
    setProvisionalCode(g.raw_lecturer_code ?? "");
    setProvisionalDeptId("");
    setActionReason("");
    setFeedback(null);
  };

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* 4 Separated Status Dimensions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#59697D]">
            1. Import Reconciliation
          </div>
          <div className="mt-1.5">
            <StatusChip tone="info" label="Đối soát Import" />
          </div>
          <div className="mt-1.5 break-all font-mono text-[10px] text-[#59697D]">
            {data.status_dimensions.import_reconciliation_status}
          </div>
          <p className="mt-1.5 text-xs text-[#59697D]">
            Khóa duy nhất: {data.row_metrics.unique_assignment_keys} • Gộp trùng: {data.row_metrics.exact_duplicates_collapsed}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#59697D]">
            2. Identity Verification
          </div>
          <div className="mt-1.5">
            <StatusChip
              tone={data.row_metrics.unresolved_identity_rows > 0 ? "warning" : "success"}
              label={
                data.row_metrics.unresolved_identity_rows > 0
                  ? "Cần đối soát danh tính"
                  : "Đã định danh toàn bộ"
              }
            />
          </div>
          <div className="mt-1.5 break-all font-mono text-[10px] text-[#59697D]">
            {data.status_dimensions.identity_verification_status}
          </div>
          <p className="mt-1.5 text-xs text-[#59697D]">
            Dòng đã gắn GV: {data.row_metrics.resolved_assignment_rows} • Chưa rõ danh tính: {data.row_metrics.unresolved_identity_rows}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#59697D]">
            3. Faculty Record (Entity)
          </div>
          <div className="mt-1.5">
            <StatusChip tone="neutral" label={data.status_dimensions.faculty_record_status} />
          </div>
          <p className="mt-2 text-xs text-[#59697D]">
            Nhóm tên GV chưa đối soát: {data.entity_metrics.unresolved_lecturer_entities} thực thể
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#59697D]">
            4. Reporting Eligibility
          </div>
          <div className="mt-1.5">
            <StatusChip
              tone={data.row_metrics.unresolved_identity_rows > 0 ? "warning" : "success"}
              label={
                data.row_metrics.unresolved_identity_rows > 0
                  ? "Tách dòng chưa định danh"
                  : "Đủ điều kiện báo cáo"
              }
            />
          </div>
          <div className="mt-1.5 break-all font-mono text-[10px] text-[#59697D]">
            {data.status_dimensions.reporting_eligibility}
          </div>
          <p className="mt-1.5 text-xs text-[#59697D]">
            Xung đột lịch cần kiểm tra: {data.row_metrics.conflict_rows} phân công
          </p>
        </div>
      </div>

      {/* Anti-misinterpretation callout */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <strong>Nguyên tắc tách biệt chỉ số:</strong> {data.entity_metrics.note} Hệ thống{" "}
          <strong>không tự động gộp danh tính</strong> khi chỉ trùng họ tên tương đối; mỗi liên kết phải được cán bộ xác nhận thủ công và có thể hoàn tác (Undo Link) kèm Audit Log.
        </div>
      </div>

      {/* Unresolved Groups Table + Detail Drawer/Card */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] p-4">
            <div>
              <h3 className="text-sm font-bold text-[#12365A]">
                Danh sách nhóm giảng viên UNRESOLVED_IDENTITY ({filteredGroups.length})
              </h3>
              <p className="text-xs text-[#59697D]">
                Gom theo mã GV thô & họ tên chuẩn hóa trong học kỳ {data.semester?.code}.
              </p>
            </div>
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tên GV, mã GV hoặc mã học phần..."
              className="w-full rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs sm:w-64"
            />
          </div>

          {filteredGroups.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Không còn nhóm UNRESOLVED_IDENTITY phù hợp"
                description="Mọi phân công đã được gắn thực thể giảng viên hoặc không khớp từ khóa tìm kiếm."
              />
            </div>
          ) : (
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                  <tr>
                    <th className="px-3 py-2.5">Mã / Tên gốc TKB</th>
                    <th className="px-3 py-2.5 text-right">Phân công</th>
                    <th className="px-3 py-2.5 text-right">Tổng tiết</th>
                    <th className="px-3 py-2.5">Gợi ý ứng viên</th>
                    <th className="px-3 py-2.5">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredGroups.map((g) => (
                    <tr
                      key={g.group_key}
                      className={`hover:bg-slate-50 ${
                        activeGroup?.group_key === g.group_key ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#12365A]">
                          {g.raw_lecturer_name || "(Không có tên GV)"}
                        </div>
                        <div className="text-[11px] text-[#59697D]">
                          Mã TKB: {g.raw_lecturer_code || "Trống"} • Khoa TKB:{" "}
                          {g.department_codes_raw.join(", ") || "Không rõ"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{g.assignment_count}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{g.planned_periods_sum}</td>
                      <td className="px-3 py-2.5">
                        {g.candidates.length > 0 ? (
                          <StatusChip status="INFO" label={`${g.candidates.length} ứng viên`} />
                        ) : (
                          <StatusChip status="NEUTRAL" label="Chưa có gợi ý" />
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openGroupPanel(g)}
                          className="h-7 px-2.5 text-xs"
                        >
                          Đối soát
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Reconciliation Action Panel */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <h3 className="text-sm font-bold text-[#12365A]">Bảng xử lý đối soát thủ công</h3>
            {!activeGroup ? (
              <p className="mt-2 text-xs text-[#59697D]">
                Chọn một nhóm ở bảng bên trái để xem ứng viên, liên kết vào hồ sơ giảng viên hoặc tạo hồ sơ PROVISIONAL.
              </p>
            ) : (
              <div className="mt-3 space-y-3 text-xs">
                <div className="rounded-lg bg-[#F6F8FB] p-3">
                  <div className="font-semibold text-[#12365A]">
                    {activeGroup.raw_lecturer_name || "(Trống tên)"} ({activeGroup.raw_lecturer_code || "No code"})
                  </div>
                  <div className="mt-1 text-[#59697D]">
                    {activeGroup.assignment_count} phân công ({activeGroup.planned_periods_sum} tiết) • Mã HP:{" "}
                    {activeGroup.course_codes.slice(0, 6).join(", ")}
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-[#12365A]">
                    Lý do / Ghi chú đối soát (bắt buộc)
                  </label>
                  <input
                    type="text"
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder="Ví dụ: Xác nhận mã GV CNTT012 đúng là giảng viên trong bộ môn..."
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs"
                  />
                </div>

                {/* Candidate Suggestions (never auto-merged) */}
                <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                  <div className="font-semibold text-[#12365A]">
                    Phương án 1: Liên kết với giảng viên hiện có (LINK_EXISTING)
                  </div>
                  {activeGroup.candidates.length === 0 ? (
                    <div className="text-[#59697D]">Không tìm thấy ứng viên trùng mã hoặc gần tên.</div>
                  ) : (
                    <select
                      value={selectedCandidateId}
                      onChange={(e) => setSelectedCandidateId(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] px-2.5 py-2 text-xs"
                    >
                      {activeGroup.candidates.map((c) => (
                        <option key={c.lecturer_id} value={c.lecturer_id}>
                          {c.employee_code ?? "N/A"} — {c.full_name} ({c.department_name ?? "Chưa rõ khoa"} •{" "}
                          {c.match_reason})
                        </option>
                      ))}
                    </select>
                  )}

                  {canMutate ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={
                          !selectedCandidateId ||
                          actionReason.trim().length < 3 ||
                          reconcileMutation.isPending
                        }
                        onClick={() =>
                          reconcileMutation.mutate({
                            semester_id: selectedSemesterId,
                            action: "LINK_EXISTING",
                            raw_lecturer_code: activeGroup.raw_lecturer_code,
                            raw_lecturer_name: activeGroup.raw_lecturer_name,
                            target_lecturer_id: selectedCandidateId,
                            assignment_ids: activeGroup.assignment_ids,
                            reason: actionReason.trim(),
                          })
                        }
                        className="bg-[#12365A] text-white"
                      >
                        <Link2 className="mr-1 h-3.5 w-3.5" />
                        Link Existing
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          !selectedCandidateId ||
                          actionReason.trim().length < 3 ||
                          reconcileMutation.isPending
                        }
                        onClick={() =>
                          reconcileMutation.mutate({
                            semester_id: selectedSemesterId,
                            action: "REJECT_CANDIDATE",
                            raw_lecturer_code: activeGroup.raw_lecturer_code,
                            raw_lecturer_name: activeGroup.raw_lecturer_name,
                            target_lecturer_id: selectedCandidateId,
                            reason: actionReason.trim(),
                          })
                        }
                      >
                        <XCircle className="mr-1 h-3.5 w-3.5" />
                        Từ chối ứng viên
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={actionReason.trim().length < 3 || reconcileMutation.isPending}
                        onClick={() =>
                          reconcileMutation.mutate({
                            semester_id: selectedSemesterId,
                            action: "MARK_UNRESOLVED",
                            raw_lecturer_code: activeGroup.raw_lecturer_code,
                            raw_lecturer_name: activeGroup.raw_lecturer_name,
                            reason: actionReason.trim(),
                          })
                        }
                      >
                        <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                        Đánh dấu Unresolved
                      </Button>
                    </div>
                  ) : null}
                </div>

                {/* Create Provisional */}
                {canMutate ? (
                  <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
                    <div className="font-semibold text-[#12365A]">
                      Phương án 2: Tạo hồ sơ tạm thời (PROVISIONAL)
                    </div>
                    <p className="text-[11px] text-[#59697D]">
                      Khoa quản lý để trống nếu chưa xác minh nhân sự — tuyệt đối không tự suy diễn từ khoa dạy học phần.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={provisionalName}
                        onChange={(e) => setProvisionalName(e.target.value)}
                        placeholder="Họ và tên giảng viên"
                        className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={provisionalCode}
                        onChange={(e) => setProvisionalCode(e.target.value)}
                        placeholder="Mã GV (tùy chọn)"
                        className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <select
                      value={provisionalDeptId}
                      onChange={(e) => setProvisionalDeptId(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] px-2.5 py-1.5 text-xs"
                    >
                      <option value="">(Chưa gắn khoa chủ quản — NULL)</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={
                        provisionalName.trim().length < 2 ||
                        actionReason.trim().length < 3 ||
                        reconcileMutation.isPending
                      }
                      onClick={() =>
                        reconcileMutation.mutate({
                          semester_id: selectedSemesterId,
                          action: "CREATE_PROVISIONAL",
                          raw_lecturer_code: activeGroup.raw_lecturer_code,
                          raw_lecturer_name: activeGroup.raw_lecturer_name,
                          provisional_full_name: provisionalName.trim(),
                          provisional_employee_code: provisionalCode.trim() || null,
                          provisional_department_id: provisionalDeptId || null,
                          assignment_ids: activeGroup.assignment_ids,
                          reason: actionReason.trim(),
                        })
                      }
                      className="border-[#FF6900] text-[#FF6900] hover:bg-orange-50"
                    >
                      <UserPlus className="mr-1 h-3.5 w-3.5" />
                      Create Provisional & Link
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Reconciliation History + Undo Link */}
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <h3 className="text-sm font-bold text-[#12365A]">
              Lịch sử đối soát gần đây ({data.recent_actions.length})
            </h3>
            {data.recent_actions.length === 0 ? (
              <p className="mt-2 text-xs text-[#59697D]">Chưa có thao tác đối soát danh tính nào trong học kỳ này.</p>
            ) : (
              <div className="mt-3 max-h-[260px] space-y-2 overflow-auto text-xs">
                {data.recent_actions.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#E2E8F0] p-2.5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusChip
                          status={act.status === "UNDONE" ? "NEUTRAL" : "OK"}
                          label={`${act.action} (${act.status})`}
                        />
                        <span className="font-semibold text-[#12365A]">
                          {act.raw_lecturer_name || act.target_lecturer_name || "N/A"}
                        </span>
                      </div>
                      <div className="mt-1 text-[#59697D]">
                        Ảnh hưởng: {act.affected_count} dòng • Đích: {act.target_lecturer_name ?? "—"} • {act.reason}
                      </div>
                    </div>
                    {canMutate && act.can_undo ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reconcileMutation.isPending}
                        onClick={() =>
                          reconcileMutation.mutate({
                            semester_id: selectedSemesterId,
                            action: "UNDO_LINK",
                            action_id_to_undo: act.id,
                            reason: `Hoàn tác thao tác ${act.action} từ UI đối soát`,
                          })
                        }
                        className="h-7 shrink-0 px-2 text-[11px]"
                      >
                        <RotateCcw className="mr-1 h-3 w-3" />
                        Undo
                      </Button>
                    ) : act.status === "APPLIED" && act.action === "CREATE_PROVISIONAL" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
