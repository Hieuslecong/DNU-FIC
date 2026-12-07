"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  RefreshCw,
  Users,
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
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, PolicyPendingNotice, StatusChip } from "@/components/StateViews";

interface DashboardSummaryPayload {
  semester: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
  } | null;
  weeks: Array<{ week_no: number; start_date: string; end_date: string }>;
  selected_week: { week_no: number; start_date: string; end_date: string } | null;
  today_date_ict: string;
  kpis: {
    total_directory_lecturers: number;
    assigned_lecturers_count: number;
    verified_m1_count: number;
    week_planned_periods: number;
    week_planned_sessions: number;
    conflicts_count: number;
    unresolved_assignments_count: number;
  };
  workload_kpis?: {
    total_assigned_periods: number;
    total_scheduled_periods: number;
    total_confirmed_periods: number;
    total_planned_equivalent_hours: number | null;
    total_confirmed_equivalent_hours: number | null;
    under_target_count: number;
    over_target_count: number;
    over_max_limit_count: number;
    policy_not_configured_count: number;
    unverified_m1_count: number;
  };
  daily_distribution: Array<{
    date: string;
    day_label: string;
    planned_periods: number;
    sessions: number;
  }>;
  conflicts: Array<{
    id: string;
    type: string;
    certainty: string;
    severity: string;
    reason: string;
  }>;
  pending_tasks: Array<{
    id: string;
    title: string;
    count: number;
    severity: string;
    route: string;
  }>;
  as_of: string;
}

export default function DashboardPage() {
  const { selectedSemesterId, selectedWeekNo, setSelectedWeekNo } = useAuth();

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary", selectedSemesterId, selectedWeekNo],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) sp.set("week_no", String(selectedWeekNo));
      const qs = sp.toString();
      return apiFetch<DashboardSummaryPayload>(`/dashboard/summary${qs ? `?${qs}` : ""}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const data = summaryQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#15243A]">Tổng quan điều hành khoa</h1>
          <p className="text-sm text-[#59697D]">
            {data?.semester
              ? `${data.semester.name} (${data.semester.startDate} → ${data.semester.endDate})`
              : "Đang tải học kỳ..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.weeks && data.weeks.length > 0 ? (
            <select
              aria-label="Tuần dashboard"
              value={data.selected_week?.week_no ?? selectedWeekNo ?? ""}
              onChange={(e) => setSelectedWeekNo(e.target.value ? Number(e.target.value) : null)}
              className="h-9 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#15243A]"
            >
              {data.weeks.map((w) => (
                <option key={w.week_no} value={w.week_no}>
                  Tuần {w.week_no} ({w.start_date} → {w.end_date})
                </option>
              ))}
            </select>
          ) : null}

          <button
            type="button"
            onClick={() => summaryQuery.refetch()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#15243A] hover:bg-[#F6F8FB]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? "animate-spin text-[#FF6900]" : ""}`} />
            <span>
              {data?.as_of ? `Cập nhật: ${new Date(data.as_of).toLocaleTimeString("vi-VN")}` : "Làm mới"}
            </span>
          </button>

          <Link
            href="/schedule"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#12365A] px-4 text-xs font-medium text-white hover:bg-[#0e2a47]"
          >
            <span>Lịch tuần</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {summaryQuery.isError && data ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          Không thể đồng bộ dữ liệu mới nhất (hiển thị dữ liệu cũ hơn — stale): {(summaryQuery.error as Error).message}
        </div>
      ) : null}

      {summaryQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : summaryQuery.isError && !data ? (
        <ErrorState message={(summaryQuery.error as Error).message} onRetry={() => summaryQuery.refetch()} />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link
              href="/faculty"
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
                <span>Giảng viên có phân công</span>
                <Users className="h-4 w-4 text-[#12365A]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#15243A]">
                {data.kpis.assigned_lecturers_count}
              </div>
              <div className="mt-1 text-xs text-[#59697D]">
                Trong danh mục: {data.kpis.total_directory_lecturers} giảng viên
              </div>
            </Link>

            <Link
              href="/faculty?m1_status=VERIFIED_M1"
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
                <span>M1 đã xác minh (D04)</span>
                <CheckCircle2 className="h-4 w-4 text-[#166534]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#15243A]">
                {data.kpis.verified_m1_count} / {data.kpis.total_directory_lecturers}
              </div>
              <div className="mt-1 text-xs text-[#92400E]">Không tự suy diễn Cơ hữu thành M1</div>
            </Link>

            <Link
              href="/schedule"
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#FF6900]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
                <span>Tiết kế hoạch tuần {data.selected_week?.week_no ?? "—"}</span>
                <CalendarClock className="h-4 w-4 text-[#FF6900]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#FF6900]">
                {data.kpis.week_planned_periods}
              </div>
              <div className="mt-1 text-xs text-[#59697D]">
                {data.kpis.week_planned_sessions} buổi kế hoạch (chưa tính giờ chuẩn D05)
              </div>
            </Link>

            <Link
              href="/schedule"
              className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
                <span>Xung đột cần xác minh</span>
                <AlertTriangle className="h-4 w-4 text-[#C2410C]" />
              </div>
              <div className="mt-2 text-3xl font-bold text-[#15243A]">
                {data.kpis.conflicts_count}
              </div>
              <div className="mt-1 text-xs text-[#59697D]">
                {data.kpis.unresolved_assignments_count} phân công chưa rõ mã GV
              </div>
            </Link>
          </div>

          {data.workload_kpis ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Link
                href="/workload"
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#12365A]"
              >
                <div className="text-xs font-medium text-[#59697D]">Tiến độ xác nhận thực dạy (D06)</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#15243A]">
                  {data.workload_kpis.total_confirmed_periods.toLocaleString("vi-VN")} /{" "}
                  {data.workload_kpis.total_scheduled_periods.toLocaleString("vi-VN")} tiết
                </div>
                <div className="mt-0.5 text-[11px] text-[#59697D]">
                  Không tự suy diễn buổi kế hoạch thành thực dạy
                </div>
              </Link>

              <Link
                href="/workload"
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#12365A]"
              >
                <div className="text-xs font-medium text-[#59697D]">Giờ chuẩn quy đổi (DK / XN)</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#12365A]">
                  {data.workload_kpis.total_planned_equivalent_hours !== null
                    ? `${data.workload_kpis.total_planned_equivalent_hours.toLocaleString("vi-VN")} g`
                    : "Chưa cấu hình D05"}
                </div>
                <div className="mt-0.5 text-[11px] text-[#59697D]">
                  Đã xác nhận:{" "}
                  {data.workload_kpis.total_confirmed_equivalent_hours !== null
                    ? `${data.workload_kpis.total_confirmed_equivalent_hours.toLocaleString("vi-VN")} g`
                    : "—"}
                </div>
              </Link>

              <Link
                href="/workload"
                className="rounded-xl border border-[#E2E8F0] bg-white p-4 transition hover:border-[#12365A]"
              >
                <div className="text-xs font-medium text-[#59697D]">Cảnh báo định mức &amp; Chính sách</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#15243A]">
                  {data.workload_kpis.under_target_count} thiếu / {data.workload_kpis.over_target_count} vượt
                </div>
                <div className="mt-0.5 text-[11px] text-[#59697D]">
                  Vượt trần: {data.workload_kpis.over_max_limit_count} · Thiếu QĐ:{" "}
                  {data.workload_kpis.policy_not_configured_count}
                </div>
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#15243A]">
                    Phân bố Tiết Kế Hoạch theo Ngày (Tuần {data.selected_week?.week_no ?? "—"})
                  </h2>
                  <p className="text-xs text-[#59697D]">
                    Tổng hợp từ Schedule Engine (chỉ tiết kế hoạch, không quy đổi thực dạy).
                  </p>
                </div>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.daily_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day_label" tick={{ fontSize: 12, fill: "#59697D" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#59697D" }} />
                    <Tooltip />
                    <Bar dataKey="planned_periods" name="Tiết kế hoạch" fill="#12365A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                <h2 className="text-base font-semibold text-[#15243A]">Công việc cần xử lý</h2>
                {data.pending_tasks.length === 0 ? (
                  <p className="mt-2 text-xs text-[#59697D]">Không có việc tồn đọng trong phạm vi hiện tại.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.pending_tasks.map((t) => (
                      <li key={t.id}>
                        <Link
                          href={t.route}
                          className="flex items-center justify-between rounded-lg border border-[#E2E8F0] p-3 text-xs hover:bg-[#F6F8FB]"
                        >
                          <span className="font-medium text-[#15243A]">{t.title}</span>
                          <StatusChip label={String(t.count)} tone={t.severity === "HIGH" ? "danger" : "warning"} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                <h2 className="text-base font-semibold text-[#15243A]">Xung đột cần xác minh</h2>
                {data.conflicts.length === 0 ? (
                  <EmptyState
                    title="Chưa phát hiện xung đột lịch"
                    description="Toàn bộ phân công đang xem không có cảnh báo trùng lịch."
                  />
                ) : (
                  <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
                    {data.conflicts.slice(0, 8).map((c) => (
                      <li key={c.id} className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-2.5">
                        <div className="font-semibold text-[#12365A]">
                          [{c.certainty}] {c.type}
                        </div>
                        <div className="mt-0.5 text-[#59697D]">{c.reason}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <PolicyPendingNotice
            decisionIds={["D02", "D04", "D05", "D06"]}
            title="Biên chính sách Stage 3 (V1.1 Lean)"
            description="Dashboard hiển thị dữ liệu thật từ PostgreSQL với cập nhật tự động 30 giây. Quy đổi giờ chuẩn (D05) và xác nhận hoàn thành thực tế (D06) sẽ triển khai ở Stage 4."
          />
        </>
      ) : null}
    </div>
  );
}
