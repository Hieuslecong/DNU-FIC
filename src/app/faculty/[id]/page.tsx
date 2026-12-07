"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, AlertTriangle, ShieldCheck } from "lucide-react";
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
  PolicyPendingNotice,
  StatusChip,
} from "@/components/StateViews";

interface Faculty360Payload {
  id: string;
  employee_code: string | null;
  full_name: string;
  degree: string | null;
  specialization: string | null;
  department_code: string | null;
  department_name: string | null;
  unit_name: string | null;
  course_departments: string[];
  verified_status: string;
  m1_status: string;
  verification_status?: string;
  classification_history?: Array<{
    id: string;
    version: number;
    m1_status: string;
    verification_status: string;
    effective_from: string;
    effective_to: string | null;
    evidence_ref: string | null;
    notes: string | null;
    approved_at: string | null;
  }>;
  source_employment_raw: string | null;
  fte: string | null;
  semester_id: string | null;
  semester_code: string | null;
  selected_week_no: number | null;
  weeks: Array<{ week_no: number; start_date: string; end_date: string; label: string | null }>;
  today_date_ict: string;
  course_count: number;
  section_count: number;
  assigned_periods: number;
  scheduled_periods?: number;
  week_planned_periods: number;
  week_sessions_count: number;
  total_sessions_count: number;
  confirmed_periods: number | null;
  planned_equivalent_hours?: number | null;
  confirmed_equivalent_hours?: number | null;
  adjusted_target?: number | null;
  max_permitted_hours?: number | null;
  remaining_workload?: number | null;
  projected_surplus?: number | null;
  confirmed_surplus?: number | null;
  policy_name?: string | null;
  policy_version_no?: number | null;
  standard_hours_actual: number | string | null;
  standard_hours_forecast: number | string | null;
  target_hours: number | string | null;
  delta_hours: number | string | null;
  workload_status: string;
  reason_codes: string[];
  today_schedule_state: string;
  today_sessions: Array<{
    sessionId: string;
    date: string;
    sessionOfDay: string;
    periodCount: number;
    courseCode: string;
    courseName: string;
    sectionCode: string;
    roomCode: string | null;
    status: string;
  }>;
  all_sessions: Array<{
    sessionId: string;
    date: string;
    dayOfWeek: number;
    weekNo: number | null;
    sessionOfDay: string;
    periodCount: number;
    courseCode: string;
    courseName: string;
    sectionCode: string;
    roomCode: string | null;
    phaseType: string;
    status: string;
    exceptionReason: string | null;
    sourceSheet: string;
    sourceRow: number;
  }>;
  assignments: Array<{
    id: string;
    course_code: string;
    course_name: string;
    section_code: string;
    class_code: string | null;
    room_code: string | null;
    day_of_week: number | null;
    session_of_day: string | null;
    period_count: number | null;
    planned_periods: number | null;
    phase_type: string;
    start_date: string | null;
    end_date: string | null;
    source_sheet: string;
    source_row: number;
  }>;
  weekly_breakdown: Array<{
    week_no: number;
    label: string | null;
    sessions: number;
    planned_periods: number;
  }>;
  conflicts: Array<{
    id: string;
    type: string;
    certainty: string;
    date: string | null;
    reason: string;
  }>;
  survey_state: string;
  evaluation_state: string;
  is_synthetic: boolean;
  as_of: string;
}

const VALID_TABS = new Set(["overview", "schedule", "workload", "survey", "evaluation"]);

export default function Faculty360Page() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <Faculty360Content />
    </Suspense>
  );
}

function Faculty360Content() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") ?? "overview";
  const [activeTab, setActiveTab] = useState(VALID_TABS.has(initialTab) ? initialTab : "overview");
  const [scheduleWeekFilter, setScheduleWeekFilter] = useState<string>("ALL");
  const { user, selectedSemesterId, selectedWeekNo } = useAuth();
  const qc = useQueryClient();

  const canClassify =
    user?.roles.some((r) =>
      ["TECH_ADMIN", "FACULTY_LEAD", "DEPT_HEAD", "ACADEMIC_STAFF"].includes(r)
    ) ?? false;

  const [editM1Status, setEditM1Status] = useState("VERIFIED_M1");
  const [editEvidence, setEditEvidence] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [classifyFeedback, setClassifyFeedback] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["faculty-detail", params.id, selectedSemesterId, selectedWeekNo],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) sp.set("week_no", String(selectedWeekNo));
      const qs = sp.toString();
      return apiFetch<Faculty360Payload>(`/faculty/${params.id}${qs ? `?${qs}` : ""}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const classifyMutation = useMutation({
    mutationFn: () => {
      const targetSemesterId = query.data?.semester_id ?? selectedSemesterId;
      return apiFetch<{ updated_count: number }>("/faculty/classifications", {
        method: "POST",
        body: JSON.stringify({
          semester_id: targetSemesterId,
          items: [
            {
              lecturer_id: params.id,
              m1_status: editM1Status,
              verification_status: "VERIFIED",
              evidence_ref: editEvidence.trim() || null,
              notes: editNotes.trim() || null,
            },
          ],
        }),
      });
    },
    onSuccess: () => {
      setClassifyFeedback("Đã lưu phiên bản phân loại M1 mới theo học kỳ.");
      setEditEvidence("");
      setEditNotes("");
      void qc.invalidateQueries({ queryKey: ["faculty-detail", params.id] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setClassifyFeedback(`Lỗi cập nhật phân loại: ${err.message}`);
    },
  });

  if (query.isLoading) return <LoadingSkeleton rows={6} />;
  if (query.isError) {
    const err = query.error;
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      return <ForbiddenState message={err.message} />;
    }
    return <ErrorState message={(err as Error).message} onRetry={() => query.refetch()} />;
  }

  const data = query.data!;

  const tabs = [
    { key: "overview", label: "1. Tổng quan" },
    { key: "schedule", label: "2. Lịch & Công tác" },
    { key: "workload", label: "3. Giờ giảng" },
    { key: "survey", label: "4. Khảo sát" },
    { key: "evaluation", label: "5. Đánh giá & Nhận xét" },
  ];

  const filteredSessions =
    scheduleWeekFilter === "ALL"
      ? data.all_sessions
      : data.all_sessions.filter((s) => String(s.weekNo ?? "") === scheduleWeekFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/faculty"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#12365A] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại Danh mục Giảng viên</span>
        </Link>
        <div className="text-xs text-[#59697D]">
          Học kỳ: <span className="font-semibold text-[#15243A]">{data.semester_code ?? "—"}</span> • Cập nhật:{" "}
          {new Date(data.as_of).toLocaleTimeString("vi-VN")}
        </div>
      </div>

      {/* Header Card */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#15243A]">{data.full_name}</h1>
            <p className="mt-1 text-sm text-[#59697D]">
              Mã nhân sự: <span className="font-mono font-medium text-[#15243A]">{data.employee_code ?? "Chưa có mã"}</span> •{" "}
              {data.degree ?? "Chưa rõ học vị"} • {data.specialization ?? "Chưa rõ chuyên môn"}
            </p>
            <p className="mt-1 text-xs text-[#59697D]">
              Khoa chủ quản (home_department):{" "}
              <span className="font-medium text-[#15243A]">{data.department_name ?? "Chưa gán khoa"}</span>
              {data.unit_name ? ` — ${data.unit_name}` : ""}
              {data.course_departments.length > 0
                ? ` • Khoa quản lý môn phân công: ${data.course_departments.join(", ")}`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusChip
              label={`M1: ${data.m1_status}`}
              tone={data.m1_status === "VERIFIED_M1" ? "success" : "warning"}
            />
            <StatusChip label={data.verified_status} tone="info" />
            {data.conflicts.length > 0 ? (
              <StatusChip label={`${data.conflicts.length} xung đột`} tone="danger" />
            ) : null}
          </div>
        </div>
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] bg-white px-4 pt-2 rounded-t-xl">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`border-b-2 px-3 py-3 text-sm font-medium transition ${
              activeTab === t.key
                ? "border-[#12365A] text-[#12365A]"
                : "border-transparent text-[#59697D] hover:text-[#15243A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Tổng quan */}
      {activeTab === "overview" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#59697D]">Tổng tiết kế hoạch kỳ</div>
              <div className="mt-1 text-2xl font-bold text-[#12365A]">{data.assigned_periods}</div>
              <div className="text-xs text-[#59697D]">
                {data.course_count} học phần • {data.section_count} lớp học phần
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#59697D]">Tuần {data.selected_week_no ?? "chọn"}</div>
              <div className="mt-1 text-2xl font-bold text-[#FF6900]">{data.week_planned_periods} tiết</div>
              <div className="text-xs text-[#59697D]">{data.week_sessions_count} buổi theo kế hoạch</div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#59697D]">Giờ chuẩn &amp; Định mức (D05)</div>
              <div className="mt-1 text-xl font-bold text-[#12365A]">
                {data.planned_equivalent_hours !== null && data.planned_equivalent_hours !== undefined
                  ? `${data.planned_equivalent_hours} g DK`
                  : "Chưa cấu hình"}
              </div>
              <div className="text-xs text-[#59697D]">
                {data.adjusted_target !== null && data.adjusted_target !== undefined
                  ? `Định mức: ${data.adjusted_target} g · XN: ${data.confirmed_equivalent_hours ?? 0} g`
                  : "Không tự suy diễn khi thiếu D05"}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#59697D]">Lịch hôm nay ({data.today_date_ict})</div>
              <div className="mt-1 text-lg font-bold text-[#15243A]">
                {data.today_sessions.length > 0
                  ? `${data.today_sessions.length} buổi kế hoạch`
                  : "Chưa ghi nhận"}
              </div>
              <div className="text-xs text-[#59697D]">Múi giờ Asia/Ho_Chi_Minh</div>
            </div>
          </div>

          {data.conflicts.length > 0 ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Xung đột / Cảnh báo lịch cần xác minh ({data.conflicts.length})
              </div>
              <ul className="mt-2 list-disc pl-5 text-xs space-y-1">
                {data.conflicts.map((c) => (
                  <li key={c.id}>
                    [{c.certainty}] {c.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {canClassify ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#12365A]" />
                  <h2 className="text-base font-semibold text-[#15243A]">
                    Xác minh phân loại M1 theo học kỳ (D04)
                  </h2>
                </div>
                <StatusChip status={data.m1_status} />
              </div>

              {classifyFeedback ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-[#12365A]">
                  {classifyFeedback}
                </div>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  classifyMutation.mutate();
                }}
                className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59697D]">Nhóm M1 mới</label>
                  <select
                    value={editM1Status}
                    onChange={(e) => setEditM1Status(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs text-[#15243A]"
                  >
                    <option value="VERIFIED_M1">VERIFIED_M1 (M1 đã xác minh)</option>
                    <option value="OTHER_CORE">OTHER_CORE (Cơ hữu khác)</option>
                    <option value="VISITING">VISITING (Thỉnh giảng)</option>
                    <option value="UNKNOWN">UNKNOWN (Chưa xác minh)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59697D]">Minh chứng / QĐ</label>
                  <input
                    type="text"
                    value={editEvidence}
                    onChange={(e) => setEditEvidence(e.target.value)}
                    placeholder="VD: QĐ-M1-2026..."
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs text-[#15243A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#59697D]">Ghi chú</label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Ghi chú xác minh..."
                    className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs text-[#15243A]"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    disabled={classifyMutation.isPending}
                    className="h-9 w-full rounded-lg bg-[#12365A] px-4 text-xs font-semibold text-white hover:bg-[#0D2742] disabled:opacity-60"
                  >
                    {classifyMutation.isPending ? "Đang lưu..." : "Lưu phân loại mới"}
                  </button>
                </div>
              </form>

              {data.classification_history && data.classification_history.length > 0 ? (
                <div className="overflow-x-auto border-t border-[#E2E8F0] pt-3">
                  <div className="mb-2 text-xs font-semibold text-[#59697D]">Lịch sử thay đổi phân loại</div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F8FB] text-[#59697D]">
                      <tr>
                        <th className="px-3 py-1.5">Ver</th>
                        <th className="px-3 py-1.5">Nhóm M1</th>
                        <th className="px-3 py-1.5">Trạng thái XM</th>
                        <th className="px-3 py-1.5">Hiệu lực</th>
                        <th className="px-3 py-1.5">Minh chứng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.classification_history.map((h) => (
                        <tr key={h.id}>
                          <td className="px-3 py-1.5 font-mono">v{h.version}</td>
                          <td className="px-3 py-1.5">
                            <StatusChip status={h.m1_status} />
                          </td>
                          <td className="px-3 py-1.5">{h.verification_status}</td>
                          <td className="px-3 py-1.5">
                            {h.effective_from} → {h.effective_to ?? "∞"}
                          </td>
                          <td className="px-3 py-1.5 text-[#59697D]">{h.evidence_ref ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-base font-semibold text-[#15243A]">
              Phân công giảng dạy trong học kỳ ({data.assignments.length} dòng)
            </h2>
            {data.assignments.length === 0 ? (
              <p className="mt-2 text-xs text-[#59697D]">
                Chưa có bản ghi TeachingAssignment khớp mã giảng viên này trong học kỳ đang chọn.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] text-[#59697D]">
                    <tr>
                      <th className="px-3 py-2">Môn học</th>
                      <th className="px-3 py-2">Lớp HP</th>
                      <th className="px-3 py-2">Phòng</th>
                      <th className="px-3 py-2">Lịch &amp; Khoảng ngày</th>
                      <th className="px-3 py-2">Tiết kế hoạch</th>
                      <th className="px-3 py-2">Nguồn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {data.assignments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-medium text-[#15243A]">
                          {a.course_code} — {a.course_name}
                        </td>
                        <td className="px-3 py-2 text-[#59697D]">{a.section_code}</td>
                        <td className="px-3 py-2">{a.room_code ?? "—"}</td>
                        <td className="px-3 py-2 text-[#59697D]">
                          Thứ {a.day_of_week === 8 ? "CN" : a.day_of_week ?? "?"} • {a.session_of_day ?? "?"} (
                          {a.start_date ?? "?"} → {a.end_date ?? "?"})
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-[#12365A]">
                          {a.planned_periods ?? 0}
                        </td>
                        <td className="px-3 py-2 font-mono text-[#59697D]">
                          {a.source_sheet}#{a.source_row}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Tab 2: Lịch & Công tác */}
      {activeTab === "schedule" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-sm font-medium text-[#15243A]">
              Tổng {data.total_sessions_count} buổi khai triển (kế hoạch, không tự đánh dấu đã dạy — D06)
            </div>
            <select
              aria-label="Lọc theo tuần đào tạo"
              value={scheduleWeekFilter}
              onChange={(e) => setScheduleWeekFilter(e.target.value)}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs text-[#15243A]"
            >
              <option value="ALL">Tất cả các tuần ({data.all_sessions.length} buổi)</option>
              {data.weeks.map((w) => (
                <option key={w.week_no} value={String(w.week_no)}>
                  Tuần {w.week_no} ({w.start_date} → {w.end_date})
                </option>
              ))}
            </select>
          </div>

          {filteredSessions.length === 0 ? (
            <EmptyState
              title="Chưa ghi nhận buổi học trong phạm vi lọc"
              description="Chưa có lịch khai triển cho tuần này (không tự gán trạng thái rảnh)."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] text-[#59697D]">
                  <tr>
                    <th className="px-3 py-2.5">Ngày</th>
                    <th className="px-3 py-2.5">Tuần</th>
                    <th className="px-3 py-2.5">Buổi</th>
                    <th className="px-3 py-2.5">Học phần &amp; Lớp</th>
                    <th className="px-3 py-2.5">Phòng</th>
                    <th className="px-3 py-2.5">Tiết</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredSessions.map((s) => (
                    <tr key={s.sessionId} className="hover:bg-[#F6F8FB]">
                      <td className="px-3 py-2 font-mono">
                        Thứ {s.dayOfWeek === 8 ? "CN" : s.dayOfWeek} ({s.date})
                      </td>
                      <td className="px-3 py-2">{s.weekNo ? `Tuần ${s.weekNo}` : "—"}</td>
                      <td className="px-3 py-2 font-medium">{s.sessionOfDay}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-[#15243A]">
                          {s.courseCode} — {s.courseName}
                        </div>
                        <div className="text-[#59697D]">
                          {s.sectionCode} ({s.sourceSheet}#{s.sourceRow})
                        </div>
                      </td>
                      <td className="px-3 py-2">{s.roomCode ?? "—"}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#12365A]">{s.periodCount}</td>
                      <td className="px-3 py-2">
                        <StatusChip
                          label={s.status}
                          tone={
                            s.status === "CANCELLED"
                              ? "danger"
                              : s.status === "MAKEUP"
                                ? "warning"
                                : s.status === "RESCHEDULED"
                                  ? "neutral"
                                  : "info"
                          }
                        />
                        {s.exceptionReason ? (
                          <div className="mt-0.5 text-[11px] text-[#59697D]">{s.exceptionReason}</div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 3: Giờ giảng */}
      {activeTab === "workload" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] text-[#59697D]">Tiết PC / Lịch</div>
              <div className="mt-1 text-lg font-bold text-[#15243A]">
                {data.scheduled_periods ?? data.assigned_periods} / {data.assigned_periods}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] text-[#59697D]">Tiết đã xác nhận (D06)</div>
              <div className="mt-1 text-lg font-bold text-emerald-700">{data.confirmed_periods ?? 0}</div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] text-[#59697D]">Giờ chuẩn (DK / XN)</div>
              <div className="mt-1 text-lg font-bold text-[#12365A]">
                {data.planned_equivalent_hours ?? "—"} / {data.confirmed_equivalent_hours ?? "—"}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] text-[#59697D]">Định mức DC / Trần</div>
              <div className="mt-1 text-lg font-bold text-[#15243A]">
                {data.adjusted_target ?? "—"} / {data.max_permitted_hours ?? "—"}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
              <div className="text-[11px] text-[#59697D]">Còn lại / Vượt DK</div>
              <div className="mt-1 text-lg font-bold text-[#15243A]">
                {data.remaining_workload ?? "—"} / {data.projected_surplus ?? "—"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#15243A]">
                Phân bố Tiết Kế Hoạch theo Tuần
              </h2>
              <div className="flex items-center gap-2">
                <StatusChip status={data.workload_status} />
                {data.policy_name ? (
                  <span className="text-xs text-[#59697D]">
                    {data.policy_name} (v{data.policy_version_no})
                  </span>
                ) : null}
              </div>
            </div>
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weekly_breakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="week_no"
                    tickFormatter={(v) => `T${v}`}
                    tick={{ fontSize: 11, fill: "#59697D" }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                  <Tooltip />
                  <Bar dataKey="planned_periods" name="Tiết kế hoạch" fill="#12365A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {data.workload_status === "POLICY_NOT_CONFIGURED" ? (
            <PolicyPendingNotice
              decisionIds={["D05", "D06"]}
              title="Chưa cấu hình quy định giờ giảng D05 cho nhóm phân loại hiện tại"
              description="Thiết lập bản nháp và phê duyệt quy định tại Cài đặt → Quy định giờ giảng để tính giờ quy đổi chuẩn, giảm trừ và chênh lệch định mức."
            />
          ) : null}
        </div>
      ) : null}

      {/* Tab 4: Khảo sát */}
      {activeTab === "survey" ? (
        <PolicyPendingNotice
          decisionIds={["D09"]}
          title="Khảo sát người học (Stage 5)"
          description="Tạm khóa công bố chính thức vì bộ mẫu, tỷ trọng và ngưỡng ẩn danh theo cỡ lớp (D09) chưa được phê duyệt. Không hiển thị điểm số giả lập."
        />
      ) : null}

      {/* Tab 5: Đánh giá & Nhận xét */}
      {activeTab === "evaluation" ? (
        <PolicyPendingNotice
          decisionIds={["D10"]}
          title="Đánh giá & Nhận xét Ban lãnh đạo khoa (Stage 5)"
          description="Sẽ mở biểu mẫu draft, lưu lịch sử phiên bản và khóa đánh giá sau khi phê duyệt rubric chính thức (D10)."
        />
      ) : null}
    </div>
  );
}
