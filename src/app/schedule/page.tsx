"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { CoordinationPanel, CoordinationAssignmentOption } from "@/components/CoordinationPanel";
import { EmptyState, ErrorState, LoadingSkeleton, StatusChip } from "@/components/StateViews";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

interface WeeklySession {
  sessionId: string;
  assignmentId: string;
  date: string;
  dayOfWeek: number;
  weekNo: number | null;
  sessionOfDay: string;
  periodCount: number;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  classCode: string | null;
  lecturerNameRaw: string | null;
  lecturerCodeRaw: string | null;
  roomCode: string | null;
  buildingRaw: string | null;
  phaseType: string;
  sourceSheet: string;
  sourceRow: number;
  status: string;
  exceptionReason: string | null;
  confirmation_status?: string;
  actual_periods?: number | null;
  confirmation_notes?: string | null;
  conflicts: Array<{ id: string; type: string; certainty: string; reason: string }>;
}

interface WeeklyResource {
  resource_id: string;
  resource_type: "lecturer" | "room" | "class";
  label: string;
  sublabel: string | null;
  m1_status: string;
  department_name: string | null;
  total_week_periods: number;
  total_week_sessions: number;
  conflict_count: number;
  sessions: WeeklySession[];
}

interface WeeklySchedulePayload {
  semester: {
    id: string;
    code: string;
    name: string;
  } | null;
  weeks: Array<{ week_no: number; start_date: string; end_date: string; label: string | null }>;
  selected_week: { week_no: number; start_date: string; end_date: string; label: string | null } | null;
  days: Array<{ date: string; dnu_day: number; label: string }>;
  today_date_ict: string;
  group_by: "lecturer" | "room" | "class";
  resources: WeeklyResource[];
  conflicts_in_week: Array<{
    id: string;
    type: string;
    certainty: string;
    date: string | null;
    sessionOfDay: string | null;
    reason: string;
  }>;
  as_of: string;
}

const SESSION_BUCKETS = ["Sáng", "Chiều", "Tối"] as const;

export default function SchedulePage() {
  const { user, departments, selectedSemesterId, selectedWeekNo, setSelectedWeekNo } = useAuth();
  const [groupBy, setGroupBy] = useState<"lecturer" | "room" | "class">("lecturer");
  const [scopeMode, setScopeMode] = useState<"department" | "self">("department");
  const [departmentFilter, setDepartmentFilter] = useState<string>("");
  const [m1Filter, setM1Filter] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [activeSession, setActiveSession] = useState<WeeklySession | null>(null);
  const [confirmPeriods, setConfirmPeriods] = useState<string>("");
  const [confirmNotes, setConfirmNotes] = useState<string>("");
  const [confirmFeedback, setConfirmFeedback] = useState<string | null>(null);
  const [showCoordination, setShowCoordination] = useState<boolean>(false);
  const [coordInitAssignmentId, setCoordInitAssignmentId] = useState<string>("");
  const [coordInitDate, setCoordInitDate] = useState<string>("");
  const qc = useQueryClient();

  const canManageConfirm =
    user?.roles.some((r) =>
      ["TECH_ADMIN", "FACULTY_LEAD", "DEPT_HEAD", "ACADEMIC_STAFF"].includes(r)
    ) ?? false;

  const query = useQuery({
    queryKey: [
      "weekly-schedule",
      selectedSemesterId,
      selectedWeekNo,
      groupBy,
      scopeMode,
      departmentFilter,
      m1Filter,
      searchInput,
    ],
    queryFn: () => {
      const sp = new URLSearchParams({ group_by: groupBy, scope: scopeMode });
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) sp.set("week_no", String(selectedWeekNo));
      if (departmentFilter) sp.set("department_id", departmentFilter);
      if (m1Filter) sp.set("m1_status", m1Filter);
      if (searchInput.trim()) sp.set("q", searchInput.trim());
      return apiFetch<WeeklySchedulePayload>(`/schedule/weekly?${sp.toString()}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const weeks = useMemo(() => query.data?.weeks ?? [], [query.data?.weeks]);
  const assignmentOptions = useMemo<CoordinationAssignmentOption[]>(() => {
    const map = new Map<string, CoordinationAssignmentOption>();
    for (const r of query.data?.resources ?? []) {
      for (const s of r.sessions) {
        if (!map.has(s.assignmentId)) {
          map.set(s.assignmentId, {
            id: s.assignmentId,
            course_code: s.courseCode,
            course_name: s.courseName,
            section_code: s.sectionCode,
            room_code: s.roomCode,
            day_of_week: s.dayOfWeek,
            session_of_day: s.sessionOfDay,
            lecturer_name: s.lecturerNameRaw,
          });
        }
      }
    }
    return Array.from(map.values());
  }, [query.data?.resources]);
  const activeWeekNo = query.data?.selected_week?.week_no ?? selectedWeekNo;
  const activeWeekIndex = weeks.findIndex((w) => w.week_no === activeWeekNo);

  function goPrevWeek() {
    if (activeWeekIndex > 0) {
      setSelectedWeekNo(weeks[activeWeekIndex - 1].week_no);
    }
  }

  function goNextWeek() {
    if (activeWeekIndex >= 0 && activeWeekIndex < weeks.length - 1) {
      setSelectedWeekNo(weeks[activeWeekIndex + 1].week_no);
    }
  }

  function goCurrentWeek() {
    setSelectedWeekNo(null);
  }

  const confirmMutation = useMutation({
    mutationFn: (status: "CONFIRMED" | "DISPUTED" | "CANCELLED") => {
      if (!activeSession || !query.data?.semester) {
        throw new Error("Thiếu thông tin buổi giảng.");
      }
      const periods =
        status === "CANCELLED"
          ? 0
          : confirmPeriods.trim() !== ""
            ? Number(confirmPeriods)
            : activeSession.periodCount;
      return apiFetch<{ status: string; actual_periods: number }>("/confirmations", {
        method: "POST",
        body: JSON.stringify({
          semester_id: query.data.semester.id,
          assignment_id: activeSession.assignmentId,
          session_date: activeSession.date,
          session_of_day: activeSession.sessionOfDay,
          is_makeup: activeSession.status === "MAKEUP",
          planned_periods: activeSession.periodCount,
          actual_periods: periods,
          status,
          notes: confirmNotes.trim() || null,
        }),
      });
    },
    onSuccess: (res) => {
      setConfirmFeedback(`Đã cập nhật trạng thái xác nhận buổi dạy: ${res.status} (${res.actual_periods} tiết).`);
      void qc.invalidateQueries({ queryKey: ["weekly-schedule"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err: Error) => {
      setConfirmFeedback(`Lỗi xác nhận buổi dạy: ${err.message}`);
    },
  });

  const bulkConfirmMutation = useMutation({
    mutationFn: () => {
      if (!query.data?.semester || !activeWeekNo) {
        throw new Error("Vui lòng chọn tuần đào tạo cụ thể.");
      }
      return apiFetch<{ confirmed_count: number }>("/confirmations/bulk", {
        method: "POST",
        body: JSON.stringify({
          semester_id: query.data.semester.id,
          week_no: activeWeekNo,
        }),
      });
    },
    onSuccess: (res) => {
      setConfirmFeedback(`Đã xác nhận hàng loạt ${res.confirmed_count} buổi trong tuần ${activeWeekNo}.`);
      void qc.invalidateQueries({ queryKey: ["weekly-schedule"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err: Error) => {
      setConfirmFeedback(`Lỗi xác nhận hàng loạt: ${err.message}`);
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Lịch &amp; Điều phối Tuần</h1>
            {query.data ? (
              <span className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0F2D4E]">
                {query.data.resources.length.toLocaleString("vi-VN")} đối tượng có lịch
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-[#475569]">
            Múi giờ Việt Nam (ICT) • Ô trống thể hiện &ldquo;Chưa ghi nhận lịch&rdquo; •{" "}
            {query.data?.as_of ? `Cập nhật: ${new Date(query.data.as_of).toLocaleTimeString("vi-VN")}` : ""}
          </p>
        </div>

        {/* Mode Switcher & Internal Coordination */}
        <div className="flex flex-wrap items-center gap-2">
          {canManageConfirm && query.data?.semester ? (
            <Button
              type="button"
              variant={showCoordination ? "default" : "outline"}
              size="sm"
              onClick={() => setShowCoordination((prev) => !prev)}
              className={
                showCoordination
                  ? "bg-[#FF6900] text-white hover:bg-[#e55e00]"
                  : "border-[#12365A] text-[#12365A]"
              }
            >
              <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
              Điều phối nội bộ
            </Button>
          ) : null}
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
            {[
              { id: "lecturer" as const, label: "Giảng viên" },
              { id: "room" as const, label: "Phòng học" },
              { id: "class" as const, label: "Lớp" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setGroupBy(m.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  groupBy === m.id ? "bg-[#12365A] text-white" : "text-[#59697D] hover:text-[#15243A]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Controls Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={activeWeekIndex <= 0}
            onClick={goPrevWeek}
            aria-label="Tuần trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <select
            aria-label="Chọn tuần đào tạo"
            value={activeWeekNo ?? ""}
            onChange={(e) => setSelectedWeekNo(e.target.value ? Number(e.target.value) : null)}
            className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#15243A]"
          >
            {weeks.length === 0 ? (
              <option value="">Chưa cấu hình tuần</option>
            ) : (
              weeks.map((w) => (
                <option key={w.week_no} value={w.week_no}>
                  Tuần {w.week_no} ({w.start_date} → {w.end_date})
                </option>
              ))
            )}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={activeWeekIndex < 0 || activeWeekIndex >= weeks.length - 1}
            onClick={goNextWeek}
            aria-label="Tuần sau"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={goCurrentWeek}>
            <CalendarDays className="mr-1.5 h-3.5 w-3.5 text-[#FF6900]" />
            Tuần hiện tại
          </Button>
          {canManageConfirm && activeWeekNo ? (
            <Button
              type="button"
              size="sm"
              disabled={bulkConfirmMutation.isPending}
              onClick={() => bulkConfirmMutation.mutate()}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
              {bulkConfirmMutation.isPending ? "Đang xác nhận..." : `Xác nhận tuần ${activeWeekNo}`}
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.lecturer_id ? (
            <select
              aria-label="Phạm vi xem lịch"
              value={scopeMode}
              onChange={(e) => setScopeMode(e.target.value as "department" | "self")}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#15243A]"
            >
              <option value="department">Toàn phạm vi khoa</option>
              <option value="self">Lịch cá nhân của tôi</option>
            </select>
          ) : null}

          {departments.length > 0 ? (
            <select
              aria-label="Lọc khoa"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="h-9 max-w-[220px] truncate rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A]"
            >
              <option value="">Tất cả khoa / viện ({departments.length})</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : null}

          {groupBy === "lecturer" ? (
            <select
              aria-label="Lọc M1"
              value={m1Filter}
              onChange={(e) => setM1Filter(e.target.value)}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#15243A]"
            >
              <option value="">M1: Tất cả</option>
              <option value="VERIFIED_M1">VERIFIED_M1</option>
              <option value="UNKNOWN">UNKNOWN</option>
            </select>
          ) : null}

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#59697D]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm GV, môn học, phòng..."
              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#12365A]"
            />
          </div>
        </div>
      </div>

      {/* Conflicts Banner if present in selected week */}
      {query.data && query.data.conflicts_in_week.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4 text-[#FF6900]" />
            Phát hiện {query.data.conflicts_in_week.length} xung đột / nghi ngờ trùng lịch trong tuần này (không tự xóa lịch nguồn):
          </div>
          <ul className="mt-1 list-disc pl-5 space-y-0.5">
            {query.data.conflicts_in_week.slice(0, 4).map((c) => (
              <li key={c.id}>
                [{c.certainty}] {c.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Internal Coordination Drawer Section */}
      {showCoordination && query.data?.semester ? (
        <CoordinationPanel
          key={`${coordInitAssignmentId}-${coordInitDate}`}
          semesterId={query.data.semester.id}
          assignments={assignmentOptions}
          initialAssignmentId={coordInitAssignmentId}
          initialOriginalDate={coordInitDate}
        />
      ) : null}

      {/* Grid Resource Planner (CSS sticky semantic table) */}
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data || query.data.resources.length === 0 ? (
        <EmptyState
          title="Chưa ghi nhận lịch giảng dạy trong tuần này"
          description="Kiểm tra tuần đào tạo khác hoặc thực hiện Import TKB Excel tại Cài đặt & Nguồn dữ liệu."
        />
      ) : (
        <div className="relative max-h-[70vh] overflow-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
          <table className="w-full min-w-[1080px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#0F2D4E] text-white">
              <tr>
                <th className="sticky left-0 z-30 w-56 border-b border-r border-[#1e4a76] bg-[#0F2D4E] px-3 py-3 font-semibold">
                  {groupBy === "lecturer" ? "Giảng viên" : groupBy === "room" ? "Phòng học" : "Lớp học"}
                </th>
                {query.data.days.map((d) => {
                  const isToday = d.date === query.data?.today_date_ict;
                  return (
                    <th
                      key={d.date}
                      className={`min-w-[130px] border-b border-r border-[#1e4a76] px-2.5 py-2.5 font-semibold ${
                        isToday ? "bg-[#FF6900] text-white" : ""
                      }`}
                    >
                      <div>{d.label}</div>
                      <div className="font-mono text-[11px] opacity-90">{d.date}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {query.data.resources.map((res) => (
                <tr key={res.resource_id} className="align-top hover:bg-[#F6F8FB]/60">
                  <td className="sticky left-0 z-10 border-r border-[#E2E8F0] bg-white px-3 py-3">
                    <div className="font-semibold text-[#15243A]">{res.label}</div>
                    {res.sublabel ? (
                      <div className="text-[11px] text-[#59697D]">{res.sublabel}</div>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-[#F6F8FB] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#12365A]">
                        {res.total_week_periods} tiết / {res.total_week_sessions} buổi
                      </span>
                      {res.conflict_count > 0 ? (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                          {res.conflict_count} cảnh báo
                        </span>
                      ) : null}
                    </div>
                  </td>

                  {query.data.days.map((d) => {
                    const daySessions = res.sessions.filter((s) => s.date === d.date);
                    return (
                      <td
                        key={`${res.resource_id}-${d.date}`}
                        className="border-r border-[#E2E8F0] p-2 align-top"
                      >
                        {daySessions.length === 0 ? (
                          <div className="py-3 text-center text-[11px] text-slate-400">
                            Chưa ghi nhận lịch
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {SESSION_BUCKETS.map((bucket) => {
                              const bucketItems = daySessions.filter((s) =>
                                s.sessionOfDay.toLowerCase().includes(bucket.toLowerCase())
                              );
                              const otherItems =
                                bucket === "Tối"
                                  ? daySessions.filter(
                                      (s) =>
                                        !SESSION_BUCKETS.some((b) =>
                                          s.sessionOfDay.toLowerCase().includes(b.toLowerCase())
                                        )
                                    )
                                  : [];
                              const items = [...bucketItems, ...otherItems];
                              if (items.length === 0) return null;
                              return (
                                <div key={bucket} className="space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#59697D]">
                                    {bucket}
                                  </div>
                                  {items.map((sess) => {
                                    const hasConflict = sess.conflicts.length > 0;
                                    const isCancelled = sess.status === "CANCELLED" || sess.status === "RESCHEDULED";
                                    return (
                                      <button
                                        key={sess.sessionId}
                                        type="button"
                                        onClick={() => {
                                          setActiveSession(sess);
                                          setConfirmPeriods(
                                            String(sess.actual_periods ?? sess.periodCount)
                                          );
                                          setConfirmNotes(sess.confirmation_notes ?? "");
                                          setConfirmFeedback(null);
                                        }}
                                        className={`block w-full rounded-lg border p-2 text-left transition hover:shadow-sm ${
                                          isCancelled || sess.confirmation_status === "CANCELLED"
                                            ? "border-slate-300 bg-slate-100 opacity-75 line-through"
                                            : sess.confirmation_status === "CONFIRMED"
                                              ? "border-emerald-300 bg-emerald-50/50"
                                              : hasConflict
                                                ? "border-[#FF6900] bg-orange-50/70"
                                                : "border-[#E2E8F0] bg-[#F6F8FB] hover:border-[#12365A]"
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-bold text-[#12365A]">{sess.courseCode}</span>
                                          <span className="font-mono text-[10px] font-semibold text-[#FF6900]">
                                            {sess.periodCount}t
                                          </span>
                                        </div>
                                        <div className="truncate text-[11px] font-medium text-[#15243A]">
                                          {sess.classCode ?? sess.sectionCode}
                                        </div>
                                        <div className="truncate text-[10px] text-[#59697D]">
                                          {sess.roomCode ?? "Chưa rõ phòng"}
                                          {groupBy !== "lecturer" && sess.lecturerNameRaw
                                            ? ` • ${sess.lecturerNameRaw}`
                                            : ""}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Session Detail Drawer */}
      <Sheet open={Boolean(activeSession)} onOpenChange={(open) => !open && setActiveSession(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-white sm:max-w-md">
          {activeSession ? (
            <>
              <SheetHeader>
                <SheetTitle className="text-[#15243A]">
                  {activeSession.courseCode} — {activeSession.courseName}
                </SheetTitle>
                <SheetDescription>
                  {activeSession.date} ({activeSession.sessionOfDay}) • {activeSession.periodCount} tiết kế hoạch
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 space-y-3 text-xs">
                <div className="flex flex-wrap gap-2">
                  <StatusChip label={activeSession.status} tone={activeSession.status === "CANCELLED" ? "danger" : "info"} />
                  <StatusChip label={activeSession.phaseType} tone="neutral" />
                  <StatusChip status={activeSession.confirmation_status ?? "PENDING_CONFIRMATION"} />
                </div>

                {confirmFeedback ? (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-xs text-[#12365A]">
                    {confirmFeedback}
                  </div>
                ) : null}

                {/* Teaching Confirmation Panel (D06) */}
                <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#15243A]">Xác nhận thực dạy buổi học (D06)</span>
                    <span className="text-[11px] text-[#59697D]">
                      {activeSession.actual_periods !== null && activeSession.actual_periods !== undefined
                        ? `Thực tế: ${activeSession.actual_periods} tiết`
                        : "Chưa xác nhận"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#59697D]">Số tiết thực dạy</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={0.5}
                        value={confirmPeriods}
                        onChange={(e) => setConfirmPeriods(e.target.value)}
                        className="h-8 w-full rounded border border-[#CBD5E1] bg-white px-2 text-xs text-[#15243A]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#59697D]">
                        Ghi chú (bắt buộc &ge;5 ký tự nếu vượt KH)
                      </label>
                      <input
                        type="text"
                        value={confirmNotes}
                        onChange={(e) => setConfirmNotes(e.target.value)}
                        placeholder="Lý do điều chỉnh..."
                        className="h-8 w-full rounded border border-[#CBD5E1] bg-white px-2 text-xs text-[#15243A]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={confirmMutation.isPending}
                      onClick={() => confirmMutation.mutate("CONFIRMED")}
                      className="bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                      Xác nhận dạy
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={confirmMutation.isPending}
                      onClick={() => confirmMutation.mutate("DISPUTED")}
                      className="text-xs text-red-700 border-red-200 hover:bg-red-50"
                    >
                      Tranh chấp
                    </Button>
                    {canManageConfirm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={confirmMutation.isPending}
                        onClick={() => confirmMutation.mutate("CANCELLED")}
                        className="text-xs text-[#59697D]"
                      >
                        Hủy buổi
                      </Button>
                    ) : null}
                    {canManageConfirm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setCoordInitAssignmentId(activeSession.assignmentId);
                          setCoordInitDate(activeSession.date);
                          setShowCoordination(true);
                          setActiveSession(null);
                        }}
                        className="border-[#12365A] text-xs text-[#12365A]"
                      >
                        <ArrowLeftRight className="mr-1 h-3.5 w-3.5" />
                        Điều phối lịch
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-lg border border-[#E2E8F0] p-3 space-y-1.5">
                  <div>
                    <span className="text-[#59697D]">Lớp học phần:</span>{" "}
                    <span className="font-semibold text-[#15243A]">{activeSession.sectionCode}</span>
                  </div>
                  <div>
                    <span className="text-[#59697D]">Giảng viên:</span>{" "}
                    <span className="font-semibold text-[#15243A]">
                      {activeSession.lecturerNameRaw ?? "Chưa rõ"} ({activeSession.lecturerCodeRaw ?? "Trống mã"})
                    </span>
                  </div>
                  <div>
                    <span className="text-[#59697D]">Phòng học:</span>{" "}
                    <span className="font-semibold text-[#15243A]">{activeSession.roomCode ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-[#59697D]">Nguồn bản ghi:</span>{" "}
                    <span className="font-mono text-[#12365A]">
                      {activeSession.sourceSheet}#{activeSession.sourceRow}
                    </span>
                  </div>
                  {activeSession.exceptionReason ? (
                    <div className="text-amber-800">Ngoại lệ lịch: {activeSession.exceptionReason}</div>
                  ) : null}
                </div>

                {activeSession.conflicts.length > 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 space-y-1">
                    <div className="font-semibold">Cảnh báo xung đột:</div>
                    {activeSession.conflicts.map((c) => (
                      <div key={c.id}>
                        [{c.certainty}] {c.reason}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
