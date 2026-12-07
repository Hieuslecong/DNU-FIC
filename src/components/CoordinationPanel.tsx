"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeftRight, CalendarClock, CheckCircle2, Info } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { StatusChip } from "@/components/StateViews";
import { Button } from "@/components/ui/button";

export interface CoordinationAssignmentOption {
  id: string;
  course_code: string;
  course_name: string;
  section_code: string;
  room_code: string | null;
  day_of_week: number | null;
  session_of_day: string | null;
  lecturer_name?: string | null;
  version?: number;
}

interface CoordinationHistoryItem {
  id: string;
  action_type: string;
  status: string;
  sync_status: string;
  sync_label: string;
  course_code: string | null;
  section_code: string | null;
  lecturer_name: string | null;
  reason: string;
  actor_name: string | null;
  created_at: string;
}

interface CoordinationPreviewResult {
  action_type: string;
  sync_status: string;
  baseline_conflict_count: number;
  after_conflict_count: number;
  newly_introduced_conflicts: Array<{ id: string; certainty: string; reason: string }>;
  workload_deltas: Array<{
    lecturer_id: string;
    lecturer_name: string;
    before_planned_periods: number;
    after_planned_periods: number;
    delta_planned_periods: number;
  }>;
  note: string;
}

interface FacultyOption {
  id: string;
  employee_code: string | null;
  full_name: string;
}

const ACTION_OPTIONS = [
  { value: "CHANGE_ROOM", label: "Đổi phòng học (CHANGE_ROOM)" },
  { value: "CHANGE_LECTURER", label: "Đổi giảng viên (CHANGE_LECTURER)" },
  { value: "RESCHEDULE", label: "Dời buổi giảng (RESCHEDULE)" },
  { value: "CANCEL_SESSION", label: "Hủy 1 buổi giảng (CANCEL_SESSION)" },
  { value: "MAKEUP_SESSION", label: "Bố trí buổi dạy bù (MAKEUP_SESSION)" },
  { value: "ADD_ASSIGNMENT", label: "Thêm phân công nội bộ (ADD_ASSIGNMENT)" },
] as const;

export function CoordinationPanel({
  semesterId,
  lecturerId,
  assignments = [],
  initialAssignmentId = "",
  initialOriginalDate = "",
}: {
  semesterId: string;
  lecturerId?: string | null;
  assignments?: CoordinationAssignmentOption[];
  initialAssignmentId?: string;
  initialOriginalDate?: string;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const canCoordinate =
    user?.roles.some((r) =>
      ["TECH_ADMIN", "FACULTY_LEAD", "DEPT_HEAD", "ACADEMIC_STAFF"].includes(r)
    ) ?? false;

  const [actionType, setActionType] = useState<string>("CHANGE_ROOM");
  const [assignmentId, setAssignmentId] = useState<string>(
    initialAssignmentId || assignments[0]?.id || ""
  );
  const [newLecturerId, setNewLecturerId] = useState<string>(lecturerId ?? "");
  const [newRoomCode, setNewRoomCode] = useState<string>("");
  const [originalDate, setOriginalDate] = useState<string>(initialOriginalDate);
  const [newDate, setNewDate] = useState<string>("");
  const [newSession, setNewSession] = useState<"Sáng" | "Chiều" | "Tối">("Sáng");
  const [courseCode, setCourseCode] = useState<string>("");
  const [courseName, setCourseName] = useState<string>("");
  const [sectionCode, setSectionCode] = useState<string>("");
  const [plannedPeriods, setPlannedPeriods] = useState<string>("45");
  const [reason, setReason] = useState<string>("");
  const [preview, setPreview] = useState<CoordinationPreviewResult | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const facultyQuery = useQuery({
    queryKey: ["coordination-faculty-options", semesterId],
    enabled: Boolean(semesterId && canCoordinate),
    queryFn: () =>
      apiFetch<{ items: FacultyOption[] }>(
        `/faculty?semester_id=${semesterId}&page=1&page_size=100`
      ),
  });

  const historyQuery = useQuery({
    queryKey: ["coordination-history", semesterId, lecturerId ?? "ALL"],
    enabled: Boolean(semesterId),
    queryFn: () => {
      const sp = new URLSearchParams({ semester_id: semesterId, limit: "20" });
      if (lecturerId) sp.set("lecturer_id", lecturerId);
      return apiFetch<{ items: CoordinationHistoryItem[]; sync_notice: string }>(
        `/schedule/coordination?${sp.toString()}`
      );
    },
  });

  const effectiveAssignmentId = useMemo(() => {
    if (actionType === "ADD_ASSIGNMENT") return "";
    if (assignmentId && assignments.some((a) => a.id === assignmentId)) return assignmentId;
    return assignments[0]?.id ?? "";
  }, [actionType, assignmentId, assignments]);

  const buildPayload = () => {
    const selectedObj = assignments.find((a) => a.id === effectiveAssignmentId);
    return {
      semester_id: semesterId,
      action_type: actionType,
      assignment_id: actionType === "ADD_ASSIGNMENT" ? null : effectiveAssignmentId || null,
      expected_version:
        actionType !== "ADD_ASSIGNMENT" && selectedObj?.version ? selectedObj.version : undefined,
      new_lecturer_id:
        actionType === "CHANGE_LECTURER" || actionType === "ADD_ASSIGNMENT"
          ? newLecturerId || null
          : null,
      new_room_code:
        actionType === "CHANGE_ROOM" ||
        actionType === "RESCHEDULE" ||
        actionType === "MAKEUP_SESSION" ||
        actionType === "ADD_ASSIGNMENT"
          ? newRoomCode.trim() || null
          : null,
      original_date:
        actionType === "RESCHEDULE" || actionType === "CANCEL_SESSION"
          ? originalDate || null
          : null,
      new_date:
        actionType === "RESCHEDULE" || actionType === "MAKEUP_SESSION" ? newDate || null : null,
      new_session_of_day:
        actionType === "RESCHEDULE" || actionType === "MAKEUP_SESSION" ? newSession : null,
      course_code: actionType === "ADD_ASSIGNMENT" ? courseCode.trim() || "COORD01" : undefined,
      course_name:
        actionType === "ADD_ASSIGNMENT"
          ? courseName.trim() || "Học phần điều phối bổ sung"
          : undefined,
      section_code:
        actionType === "ADD_ASSIGNMENT" ? sectionCode.trim() || "COORD-01" : undefined,
      planned_periods:
        actionType === "ADD_ASSIGNMENT" ? Number(plannedPeriods) || 45 : undefined,
      reason: reason.trim(),
    };
  };

  const previewMutation = useMutation({
    mutationFn: () =>
      apiFetch<CoordinationPreviewResult>("/schedule/coordination/preview", {
        method: "POST",
        body: JSON.stringify(buildPayload()),
      }),
    onSuccess: (res) => {
      setPreview(res);
      setFeedback(null);
    },
    onError: (err: Error) => {
      setFeedback({ kind: "err", text: err.message });
    },
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiFetch("/schedule/coordination", {
        method: "POST",
        body: JSON.stringify(buildPayload()),
      }),
    onSuccess: () => {
      setFeedback({
        kind: "ok",
        text: "Đã lưu điều phối nội bộ (INTERNAL_ONLY_UNSYNCED) và ghi nhận Audit Log.",
      });
      setPreview(null);
      setReason("");
      void qc.invalidateQueries({ queryKey: ["coordination-history"] });
      void qc.invalidateQueries({ queryKey: ["weekly-schedule"] });
      void qc.invalidateQueries({ queryKey: ["faculty-360"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setFeedback({ kind: "err", text: err.message });
    },
  });

  return (
    <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-[#12365A]" />
            <h3 className="text-sm font-bold text-[#12365A]">
              Điều phối nguồn lực nội bộ (Resource Coordination)
            </h3>
            <StatusChip status="WARNING" label="Chưa đồng bộ hệ thống đào tạo" />
          </div>
          <p className="mt-0.5 text-xs text-[#59697D]">
            Kiểm tra trước xung đột và chênh lệch tiết kế hoạch; không tự dời lịch khác và không ghi đè buổi đã xác nhận (CONFIRMED).
          </p>
        </div>
      </div>

      {feedback ? (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {canCoordinate ? (
        <div className="grid gap-3 rounded-lg bg-[#F6F8FB] p-3.5 text-xs md:grid-cols-2">
          <div>
            <label className="font-semibold text-[#12365A]">Loại điều phối</label>
            <select
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setPreview(null);
              }}
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {actionType !== "ADD_ASSIGNMENT" ? (
            <div>
              <label className="font-semibold text-[#12365A]">Phân công áp dụng</label>
              <select
                value={effectiveAssignmentId}
                onChange={(e) => setAssignmentId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
              >
                {assignments.length === 0 ? (
                  <option value="">Không có phân công trong khung hiện tại</option>
                ) : (
                  assignments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.course_code} ({a.section_code}) — {a.lecturer_name ?? "Chưa gắn GV"} •{" "}
                      {a.room_code ?? "No room"}
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-semibold text-[#12365A]">Mã HP</label>
                <input
                  type="text"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="IT101"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-[#12365A]">Mã lớp HP</label>
                <input
                  type="text"
                  value={sectionCode}
                  onChange={(e) => setSectionCode(e.target.value)}
                  placeholder="COORD-01"
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-[#12365A]">Số tiết</label>
                <input
                  type="number"
                  value={plannedPeriods}
                  onChange={(e) => setPlannedPeriods(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          {actionType === "ADD_ASSIGNMENT" ? (
            <div>
              <label className="font-semibold text-[#12365A]">Tên học phần</label>
              <input
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="Tên học phần điều phối"
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
              />
            </div>
          ) : null}

          {actionType === "CHANGE_LECTURER" || actionType === "ADD_ASSIGNMENT" ? (
            <div>
              <label className="font-semibold text-[#12365A]">Giảng viên phụ trách</label>
              <select
                value={newLecturerId}
                onChange={(e) => setNewLecturerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
              >
                <option value="">-- Chọn giảng viên --</option>
                {(facultyQuery.data?.items ?? []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.employee_code ?? "N/A"} — {f.full_name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {actionType === "CHANGE_ROOM" ||
          actionType === "RESCHEDULE" ||
          actionType === "MAKEUP_SESSION" ||
          actionType === "ADD_ASSIGNMENT" ? (
            <div>
              <label className="font-semibold text-[#12365A]">Phòng học mới / áp dụng</label>
              <input
                type="text"
                value={newRoomCode}
                onChange={(e) => setNewRoomCode(e.target.value)}
                placeholder="Ví dụ: GĐ-A301 hoặc ONLINE"
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
              />
            </div>
          ) : null}

          {actionType === "RESCHEDULE" || actionType === "CANCEL_SESSION" ? (
            <div>
              <label className="font-semibold text-[#12365A]">Ngày buổi gốc (YYYY-MM-DD)</label>
              <input
                type="date"
                value={originalDate}
                onChange={(e) => setOriginalDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs"
              />
            </div>
          ) : null}

          {actionType === "RESCHEDULE" || actionType === "MAKEUP_SESSION" ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-[#12365A]">Ngày mới</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-[#12365A]">Buổi mới</label>
                <select
                  value={newSession}
                  onChange={(e) => setNewSession(e.target.value as "Sáng" | "Chiều" | "Tối")}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1.5 text-xs"
                >
                  <option value="Sáng">Sáng</option>
                  <option value="Chiều">Chiều</option>
                  <option value="Tối">Tối</option>
                </select>
              </div>
            </div>
          ) : null}

          <div className="md:col-span-2">
            <label className="font-semibold text-[#12365A]">Lý do điều phối (bắt buộc)</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ghi rõ nguyên nhân điều phối để lưu vết kiểm toán..."
              className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reason.trim().length < 3 || previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
              className="border-[#12365A] text-[#12365A]"
            >
              <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
              {previewMutation.isPending ? "Đang kiểm tra..." : "Kiểm tra tác động & xung đột"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={reason.trim().length < 3 || applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
              className="bg-[#12365A] text-white hover:bg-[#0D2742]"
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {applyMutation.isPending ? "Đang áp dụng..." : "Áp dụng điều phối nội bộ"}
            </Button>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-[#15243A]">
          <div className="flex items-center gap-1.5 font-bold text-[#12365A]">
            <Info className="h-4 w-4 text-[#FF6900]" />
            Kết quả mô phỏng trước khi lưu ({preview.sync_status})
          </div>
          <div>
            Xung đột trước: <strong>{preview.baseline_conflict_count}</strong> → Sau:{" "}
            <strong>{preview.after_conflict_count}</strong> (Phát sinh mới:{" "}
            <strong className={preview.newly_introduced_conflicts.length > 0 ? "text-red-700" : "text-emerald-700"}>
              {preview.newly_introduced_conflicts.length}
            </strong>
            )
          </div>
          {preview.newly_introduced_conflicts.length > 0 ? (
            <div className="rounded border border-red-200 bg-red-50 p-2 text-red-800">
              <div className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Cảnh báo xung đột mới phát sinh:
              </div>
              {preview.newly_introduced_conflicts.slice(0, 3).map((c) => (
                <div key={c.id}>
                  [{c.certainty}] {c.reason}
                </div>
              ))}
            </div>
          ) : null}
          {preview.workload_deltas.length > 0 ? (
            <div className="space-y-0.5">
              <div className="font-semibold">Biến động tiết kế hoạch theo giảng viên:</div>
              {preview.workload_deltas.map((d) => (
                <div key={d.lecturer_id}>
                  {d.lecturer_name}: {d.before_planned_periods} → {d.after_planned_periods} tiết (
                  {d.delta_planned_periods >= 0 ? `+${d.delta_planned_periods}` : d.delta_planned_periods})
                </div>
              ))}
            </div>
          ) : null}
          <div className="text-[11px] text-[#59697D]">{preview.note}</div>
        </div>
      ) : null}

      {/* Coordination History */}
      <div>
        <div className="mb-2 text-xs font-semibold text-[#12365A]">
          Lịch sử điều phối nội bộ gần đây ({historyQuery.data?.items.length ?? 0})
        </div>
        {!historyQuery.data || historyQuery.data.items.length === 0 ? (
          <div className="text-xs text-[#59697D]">Chưa có yêu cầu điều phối nào được ghi nhận.</div>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-auto text-xs">
            {historyQuery.data.items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-[#12365A]">{item.action_type}</span> •{" "}
                  <span>{item.course_code ?? "N/A"}</span> ({item.section_code ?? "—"}) —{" "}
                  <span className="text-[#59697D]">{item.reason}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusChip status="WARNING" label={item.sync_label} />
                  <span className="font-mono text-[11px] text-[#59697D]">
                    {new Date(item.created_at).toLocaleDateString("vi-VN")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
