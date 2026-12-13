"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  RefreshCw,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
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
  personnel_breakdown?: Array<{
    key: string;
    label: string;
    count: number;
    color: string;
  }>;
  workload_status_breakdown?: Array<{
    key: string;
    label: string;
    count: number;
    color: string;
  }>;
  survey_summary?: {
    total_campaigns: number;
    published_count: number;
    average_score: number | null;
    completion_rate: number | null;
    completed_responses: number | null;
    pending_responses: number | null;
    rating_breakdown: Array<{ label: string; count: number; color: string }>;
  } | null;
  top_lecturers_workload?: Array<{
    lecturer_id: string;
    employee_code: string | null;
    full_name: string;
    m1_status: string;
    scheduled_periods: number;
    planned_equivalent_hours: number | null;
    adjusted_target: number | null;
    workload_status: string;
    completion_pct: number | null;
    survey_average: number | null;
    survey_rating: string | null;
  }>;
  weekly_trend?: Array<{
    week_no: number;
    label: string;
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
  const { departments, selectedSemesterId, selectedWeekNo, setSelectedWeekNo } = useAuth();
  const [departmentFilter, setDepartmentFilter] = React.useState("");
  const [scheduleChartMode, setScheduleChartMode] = React.useState<"daily" | "weekly">("daily");

  const summaryQuery = useQuery({
    queryKey: ["dashboard-summary", selectedSemesterId, selectedWeekNo, departmentFilter],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) sp.set("week_no", String(selectedWeekNo));
      if (departmentFilter) sp.set("department_id", departmentFilter);
      const qs = sp.toString();
      return apiFetch<DashboardSummaryPayload>(`/dashboard/summary${qs ? `?${qs}` : ""}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const data = summaryQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">Tổng quan điều hành khoa</h1>
          <p className="mt-0.5 text-xs text-[#475569]">
            {data?.semester
              ? `${data.semester.name} (${data.semester.startDate} → ${data.semester.endDate})`
              : "Đang tải học kỳ..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {departments.length > 0 ? (
            <select
              aria-label="Lọc khoa trên dashboard"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="h-9 max-w-[220px] truncate rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] shadow-2xs"
            >
              <option value="">Tất cả đơn vị ({departments.length})</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : null}

          {data?.weeks && data.weeks.length > 0 ? (
            <select
              aria-label="Tuần dashboard"
              value={data.selected_week?.week_no ?? selectedWeekNo ?? ""}
              onChange={(e) => setSelectedWeekNo(e.target.value ? Number(e.target.value) : null)}
              className="h-9 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] shadow-2xs"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] shadow-2xs transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? "animate-spin text-[#EA580C]" : "text-[#475569]"}`} />
            <span>
              {data?.as_of ? `Cập nhật: ${new Date(data.as_of).toLocaleTimeString("vi-VN")}` : "Làm mới"}
            </span>
          </button>

          <Link
            href="/schedule"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0F2D4E] px-4 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#0B223C]"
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Link
              href="/faculty"
              className="group rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs transition hover:border-[#0F2D4E]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Giảng viên có phân công</span>
                <span className="rounded-lg bg-slate-100 p-2 text-[#0F2D4E] transition group-hover:bg-[#0F2D4E] group-hover:text-white">
                  <Users className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-3xl font-bold tabular-nums text-[#0F172A]">
                {data.kpis.assigned_lecturers_count.toLocaleString("vi-VN")}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                Trong danh mục: {data.kpis.total_directory_lecturers.toLocaleString("vi-VN")} giảng viên
              </div>
            </Link>

            <Link
              href="/faculty?m1_status=VERIFIED_M1"
              className="group rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs transition hover:border-emerald-600/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>M1 đã xác minh (D04)</span>
                <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-3xl font-bold tabular-nums text-[#0F172A]">
                {data.kpis.verified_m1_count.toLocaleString("vi-VN")}{" "}
                <span className="text-lg font-medium text-[#64748B]">
                  / {data.kpis.total_directory_lecturers.toLocaleString("vi-VN")}
                </span>
              </div>
              <div className="mt-1 text-xs">
                {data.kpis.verified_m1_count > 0 ? (
                  <span className="font-medium text-emerald-700">
                    Đã xác minh {data.kpis.verified_m1_count.toLocaleString("vi-VN")} giảng viên cơ hữu M1
                  </span>
                ) : (
                  <span className="text-[#92400E]">Chờ đối soát danh sách M1 chính thức</span>
                )}
              </div>
            </Link>

            <Link
              href="/schedule"
              className="group rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs transition hover:border-[#EA580C]/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Tiết kế hoạch tuần {data.selected_week?.week_no ?? "—"}</span>
                <span className="rounded-lg bg-orange-50 p-2 text-[#EA580C] transition group-hover:bg-[#EA580C] group-hover:text-white">
                  <CalendarClock className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-3xl font-bold tabular-nums text-[#EA580C]">
                {data.kpis.week_planned_periods.toLocaleString("vi-VN")}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                {data.kpis.week_planned_sessions.toLocaleString("vi-VN")} buổi kế hoạch trong tuần
              </div>
            </Link>

            <Link
              href="/schedule"
              className="group rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs transition hover:border-amber-600/40 hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#475569]">
                <span>Xung đột cần xác minh</span>
                <span className="rounded-lg bg-amber-50 p-2 text-amber-700 transition group-hover:bg-amber-600 group-hover:text-white">
                  <AlertTriangle className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2.5 text-3xl font-bold tabular-nums text-[#0F172A]">
                {data.kpis.conflicts_count.toLocaleString("vi-VN")}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                {data.kpis.unresolved_assignments_count.toLocaleString("vi-VN")} lớp chưa phân công giảng viên
              </div>
            </Link>
          </div>

          {data.workload_kpis ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Link
                href="/workload"
                className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 transition hover:border-[#12365A]"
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
                className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 transition hover:border-[#12365A]"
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
                className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 transition hover:border-[#12365A]"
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

          {/* Tầng 2: 3 Biểu đồ phân tích cơ cấu chuyên sâu */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Biểu đồ 1: Cơ cấu nhân sự Khoa CNTT */}
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Cơ cấu nhân sự giảng dạy</h2>
                  <p className="text-xs text-[#64748B]">Phân loại M1 &amp; hợp đồng (D04)</p>
                </div>
                <Link href="/faculty" className="text-xs font-medium text-[#12365A] hover:underline">
                  Danh mục →
                </Link>
              </div>
              {data.personnel_breakdown && data.personnel_breakdown.length > 0 ? (
                <div className="mt-2.5 grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
                  <div className="relative h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.personnel_breakdown}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={40}
                          outerRadius={62}
                          paddingAngle={3}
                        >
                          {data.personnel_breakdown.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            borderColor: "#E2E8F0",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-lg font-bold tabular-nums text-[#0F172A]">
                        {data.kpis.total_directory_lecturers}
                      </span>
                      <span className="text-[10px] text-[#64748B]">Giảng viên</span>
                    </div>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {data.personnel_breakdown.map((item) => {
                      const pct =
                        data.kpis.total_directory_lecturers > 0
                          ? Math.round((item.count / data.kpis.total_directory_lecturers) * 100)
                          : 0;
                      return (
                        <li key={item.key} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-[#334155]">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="font-semibold tabular-nums text-[#0F172A]">
                            {item.count} <span className="font-normal text-[#64748B]">({pct}%)</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[#64748B]">Chưa có dữ liệu nhân sự</div>
              )}
            </div>

            {/* Biểu đồ 2: Tình hình hoàn thành định mức 80h/kỳ */}
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Tình hình định mức (80h/kỳ)</h2>
                  <p className="text-xs text-[#64748B]">Phân bổ theo quy định D05 (240h/năm)</p>
                </div>
                <Link href="/workload" className="text-xs font-medium text-[#12365A] hover:underline">
                  Chi tiết →
                </Link>
              </div>
              {data.workload_status_breakdown && data.workload_status_breakdown.length > 0 ? (
                <div className="mt-2.5 grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
                  <div className="relative h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={data.workload_status_breakdown}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={40}
                          outerRadius={62}
                          paddingAngle={3}
                        >
                          {data.workload_status_breakdown.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            borderColor: "#E2E8F0",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-lg font-bold tabular-nums text-[#0F172A]">
                        {data.workload_status_breakdown.reduce((s, x) => s + x.count, 0)}
                      </span>
                      <span className="text-[10px] text-[#64748B]">Hồ sơ</span>
                    </div>
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {data.workload_status_breakdown.map((item) => (
                      <li key={item.key} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[#334155]">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-semibold tabular-nums text-[#0F172A]">{item.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[#64748B]">Chưa có dữ liệu định mức</div>
              )}
            </div>

            {/* Biểu đồ 3: Chất lượng khảo sát sinh viên */}
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Chất lượng khảo sát sinh viên</h2>
                  <p className="text-xs text-[#64748B]">Tổng hợp báo cáo khảo sát Khoa CNTT</p>
                </div>
                <Link href="/quality" className="text-xs font-medium text-[#12365A] hover:underline">
                  Khảo sát →
                </Link>
              </div>
              {data.survey_summary ? (
                <div className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#59697D]">
                        <Award className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Điểm TB toàn khoa</span>
                      </div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-[#0F2D4E]">
                        {data.survey_summary.average_score !== null
                          ? `${data.survey_summary.average_score.toFixed(2)} / 5.0`
                          : "—"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#59697D]">
                        <GraduationCap className="h-3.5 w-3.5 text-[#EA580C]" />
                        <span>Tỷ lệ phản hồi</span>
                      </div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-[#0F172A]">
                        {data.survey_summary.completion_rate !== null
                          ? `${data.survey_summary.completion_rate}%`
                          : `${data.survey_summary.published_count} GV`}
                      </div>
                    </div>
                  </div>
                  <div className="h-28 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.survey_summary.rating_breakdown}
                        layout="vertical"
                        margin={{ top: 2, right: 20, left: 6, bottom: 2 }}
                      >
                        <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis type="number" hide />
                        <YAxis
                          type="category"
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          width={68}
                          tick={{ fontSize: 11, fill: "#334155" }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            borderColor: "#E2E8F0",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="count" name="Số giảng viên" radius={[0, 6, 6, 0]} barSize={16}>
                          {data.survey_summary.rating_breakdown.map((entry) => (
                            <Cell key={entry.label} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  Chưa có dữ liệu khảo sát được công bố trong phạm vi quyền.
                </div>
              )}
            </div>
          </div>

          {/* Tầng 3: Biểu đồ lịch tuần / xu hướng học kỳ + Công việc & Xung đột */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">
                    {scheduleChartMode === "daily"
                      ? `Phân bố Tiết & Buổi theo Ngày (Tuần ${data.selected_week?.week_no ?? "—"})`
                      : "Xu hướng Tiết kế hoạch theo Tuần trong Học kỳ"}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {scheduleChartMode === "daily"
                      ? "So sánh số tiết kế hoạch (cột) và số buổi học (đường) trong tuần đang chọn."
                      : "Tổng hợp tiết kế hoạch và số buổi giảng dạy qua các tuần của học kỳ."}
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setScheduleChartMode("daily")}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      scheduleChartMode === "daily"
                        ? "bg-[#12365A] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    Theo ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleChartMode("weekly")}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      scheduleChartMode === "weekly"
                        ? "bg-[#12365A] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    Cả học kỳ
                  </button>
                </div>
              </div>
              <div className="mt-3 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {scheduleChartMode === "daily" ? (
                    <ComposedChart data={data.daily_distribution} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="day_label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#475569" }} />
                      <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#475569" }} />
                      <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#EA580C" }} />
                      <Tooltip
                        cursor={{ fill: "#F1F5F9" }}
                        contentStyle={{
                          borderRadius: "10px",
                          borderColor: "#E2E8F0",
                          fontSize: "12px",
                          boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                        }}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="planned_periods"
                        name="Tiết kế hoạch"
                        fill="#0F2D4E"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={48}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="sessions"
                        name="Số buổi"
                        stroke="#EA580C"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: "#EA580C" }}
                      />
                    </ComposedChart>
                  ) : (
                    <AreaChart data={data.weekly_trend ?? []} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                      <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#475569" }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#475569" }} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "10px",
                          borderColor: "#E2E8F0",
                          fontSize: "12px",
                          boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="planned_periods"
                        name="Tiết kế hoạch"
                        stroke="#12365A"
                        strokeWidth={2}
                        fill="#12365A"
                        fillOpacity={0.14}
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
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

              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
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

          {/* Tầng 4: Biểu đồ & Bảng Top 10 Giảng viên đối chiếu định mức 80h/kỳ */}
          {data.top_lecturers_workload && data.top_lecturers_workload.length > 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="rounded-lg bg-[#12365A]/10 p-2 text-[#12365A]">
                    <BarChart3 className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold text-[#0F172A]">
                      Top 10 giảng viên theo giờ quy đổi &amp; đối chiếu định mức (80g/kỳ)
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Đường cam đứt nét đánh dấu mức chuẩn 80 giờ/kỳ (240 giờ/năm ÷ 3 học kỳ). Nhấn tên giảng viên để mở hồ sơ 360°.
                    </p>
                  </div>
                </div>
                <Link
                  href="/workload"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-medium text-[#12365A] hover:bg-slate-50"
                >
                  <span>Xem toàn bộ bảng giờ giảng</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 space-y-6">
                <div className="min-w-0">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                    Biểu đồ giờ quy đổi dự kiến vs Định mức 80g
                  </h3>
                  <div className="h-[340px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.top_lecturers_workload.map((item) => ({
                          ...item,
                          hours_val: item.planned_equivalent_hours ?? 0,
                        }))}
                        layout="vertical"
                        margin={{ top: 18, right: 32, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis type="number" tick={{ fontSize: 11, fill: "#475569" }} />
                        <YAxis
                          type="category"
                          dataKey="full_name"
                          interval={0}
                          width={170}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: "#0F172A" }}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            borderColor: "#E2E8F0",
                            fontSize: "12px",
                          }}
                        />
                        <ReferenceLine
                          x={80}
                          stroke="#EA580C"
                          strokeWidth={2}
                          strokeDasharray="4 4"
                          label={{ value: "80g", position: "top", fill: "#EA580C", fontSize: 11 }}
                        />
                        <Bar
                          dataKey="hours_val"
                          name="Giờ quy đổi"
                          fill="#12365A"
                          radius={[0, 6, 6, 0]}
                          barSize={20}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="min-w-0">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                    Bảng tổng hợp chi tiết Top 10 giảng viên
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#475569]">
                        <tr>
                          <th className="whitespace-nowrap px-3.5 py-2.5">Mã GV</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5">Giảng viên</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5">Phân loại</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Tiết KH</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Giờ QĐ / ĐM</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5">Tiến độ</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5 text-right">Khảo sát</th>
                          <th className="whitespace-nowrap px-3.5 py-2.5">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] bg-white">
                        {data.top_lecturers_workload.map((row) => {
                          const pct = row.completion_pct;
                          const clamped = pct !== null ? Math.min(100, Math.max(0, pct)) : 0;
                          return (
                            <tr key={row.lecturer_id} className="hover:bg-[#F8FAFC]">
                              <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-[#475569]">
                                {row.employee_code ?? "—"}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5 font-medium text-[#12365A]">
                                <Link href={`/faculty/${row.lecturer_id}`} className="hover:underline">
                                  {row.full_name}
                                </Link>
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5">
                                <StatusChip status={row.m1_status} />
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-[#0F172A]">
                                {row.scheduled_periods.toLocaleString("vi-VN")}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums font-semibold text-[#0F172A]">
                                {row.planned_equivalent_hours !== null
                                  ? `${row.planned_equivalent_hours}g / ${row.adjusted_target ?? "—"}g`
                                  : "—"}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5">
                                {pct !== null ? (
                                  <div className="flex items-center gap-2">
                                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                                      <div
                                        className={`h-full rounded-full ${
                                          pct >= 100 ? "bg-[#12365A]" : "bg-[#EA580C]"
                                        }`}
                                        style={{ width: `${clamped}%` }}
                                      />
                                    </div>
                                    <span className="tabular-nums text-[11px] font-medium text-[#334155]">
                                      {pct}%
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[#64748B]">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                                {row.survey_average !== null ? (
                                  <span className="font-semibold text-emerald-700">
                                    {row.survey_average.toFixed(2)}
                                  </span>
                                ) : (
                                  <span className="text-[#64748B]">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3.5 py-2.5">
                                <StatusChip status={row.workload_status} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <PolicyPendingNotice
            decisionIds={["D02", "D04", "D05", "D09", "D10"]}
            title="Trạng thái cấu hình chính sách & đồng bộ dữ liệu"
            description="Số liệu phân công, lịch tuần, định mức giảng dạy (240h/năm — 80h/kỳ) và khảo sát Khoa CNTT được đồng bộ trực tiếp từ dữ liệu thực tế."
          />
        </>
      ) : null}
    </div>
  );
}
