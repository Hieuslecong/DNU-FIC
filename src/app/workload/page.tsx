"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  Clock,
  FileWarning,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PolicyPendingNotice,
  StatusChip,
} from "@/components/StateViews";

interface WorkloadLecturerItem {
  lecturer_id: string;
  employee_code: string | null;
  full_name: string;
  department_id: string | null;
  department_name: string | null;
  m1_status: string;
  verification_status: string;
  assigned_periods: number;
  scheduled_periods: number;
  confirmed_periods: number;
  planned_equivalent_hours: number | null;
  confirmed_equivalent_hours: number | null;
  adjusted_target: number | null;
  max_permitted_hours: number | null;
  remaining_workload: number | null;
  projected_surplus: number | null;
  confirmed_surplus: number | null;
  base_target_hours: number | null;
  reduction_hours: number | null;
  workload_status: string;
  reason_codes: string[];
  policy_version_id: string | null;
  policy_name: string | null;
  policy_version_no: number | null;
  confirmed_sessions_count: number;
  total_sessions_count: number;
  disputed_sessions_count: number;
}

interface WorkloadSummaryPayload {
  semester: {
    id: string;
    code: string;
    name: string;
    academicYearCode: string;
    startDate: string;
    endDate: string;
    status: string;
    isActive: boolean;
  } | null;
  academic_year_id: string | null;
  weeks: Array<{ week_no: number; start_date: string; end_date: string; label: string | null }>;
  selected_week: { week_no: number; start_date: string; end_date: string; label: string | null } | null;
  kpis: {
    total_assigned_periods: number;
    total_scheduled_periods: number;
    total_confirmed_periods: number;
    total_planned_equivalent_hours: number | null;
    total_confirmed_equivalent_hours: number | null;
    under_target_count: number;
    over_target_count: number;
    over_max_limit_count: number;
    incomplete_data_count: number;
    policy_not_configured_count: number;
    unverified_m1_count: number;
  };
  items: WorkloadLecturerItem[];
  charts: {
    stacked_by_category: Array<{
      category: string;
      planned_periods: number;
      confirmed_periods: number;
      planned_hours: number;
      confirmed_hours: number;
    }>;
    weekly_trend: Array<{
      week_no: number;
      planned_periods: number;
      confirmed_periods: number;
      cumulative_planned: number;
      cumulative_confirmed: number;
    }>;
    planned_vs_confirmed: Array<{
      lecturer: string;
      planned_periods: number;
      confirmed_periods: number;
    }>;
  };
  as_of: string;
}

function fmtNum(value: number | null | undefined, suffix = ""): string {
  if (value === null || value === undefined) return "—";
  return `${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}${suffix}`;
}

export default function WorkloadPage() {
  const {
    semesters,
    academicYears,
    departments,
    selectedSemesterId,
    setSelectedSemesterId,
    selectedWeekNo,
    setSelectedWeekNo,
  } = useAuth();

  const [academicYearId, setAcademicYearId] = useState<string>("");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [m1Filter, setM1Filter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "scheduled_periods", desc: true }]);

  const workloadQuery = useQuery({
    queryKey: [
      "workload-summary",
      selectedSemesterId,
      academicYearId,
      selectedWeekNo,
      departmentId,
      m1Filter,
      statusFilter,
    ],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (selectedSemesterId) sp.set("semester_id", selectedSemesterId);
      if (!selectedSemesterId && academicYearId) sp.set("academic_year_id", academicYearId);
      if (selectedWeekNo !== null) sp.set("week_no", String(selectedWeekNo));
      if (departmentId) sp.set("department_id", departmentId);
      if (m1Filter !== "ALL") sp.set("m1_status", m1Filter);
      if (statusFilter !== "ALL") sp.set("status_filter", statusFilter);
      return apiFetch<WorkloadSummaryPayload>(`/workload/summary?${sp.toString()}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const data = workloadQuery.data;

  const filteredItems = useMemo(() => {
    const rows = data?.items ?? [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (item) =>
        item.full_name.toLowerCase().includes(q) ||
        (item.employee_code ?? "").toLowerCase().includes(q) ||
        (item.department_name ?? "").toLowerCase().includes(q)
    );
  }, [data?.items, searchTerm]);

  const columns = useMemo<ColumnDef<WorkloadLecturerItem>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "Giảng viên",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-[170px]">
              <Link
                href={`/faculty/${item.lecturer_id}`}
                className="font-semibold text-[#12365A] hover:underline"
              >
                {item.full_name}
              </Link>
              <div className="font-mono text-[11px] text-[#59697D]">
                {item.employee_code ?? "Chưa có mã NV"}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "department_name",
        header: "Bộ môn / Khoa",
        cell: ({ row }) => (
          <span className="text-xs text-[#334155]">{row.original.department_name ?? "Chưa phân đơn vị"}</span>
        ),
      },
      {
        accessorKey: "m1_status",
        header: "Phân loại M1",
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <StatusChip status={row.original.m1_status} />
            <span className="text-[11px] text-[#59697D]">{row.original.verification_status}</span>
          </div>
        ),
      },
      {
        accessorKey: "scheduled_periods",
        header: ({ column }) => (
          <button
            type="button"
            onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
            className="inline-flex items-center gap-1 font-semibold hover:text-[#12365A]"
          >
            Tiết PC / Lịch
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
        ),
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <span className="font-semibold text-[#15243A]">{row.original.scheduled_periods}</span>
            <span className="text-[#59697D]"> / {row.original.assigned_periods} PC</span>
          </div>
        ),
      },
      {
        accessorKey: "confirmed_periods",
        header: "Tiết xác nhận",
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <span className="font-semibold text-[#15243A]">{row.original.confirmed_periods}</span>
            <div className="text-[11px] text-[#59697D]">
              {row.original.confirmed_sessions_count}/{row.original.total_sessions_count} buổi
            </div>
          </div>
        ),
      },
      {
        accessorKey: "planned_equivalent_hours",
        header: "Giờ chuẩn (DK / XN)",
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <div className="font-semibold text-[#15243A]">
              {fmtNum(row.original.planned_equivalent_hours, " g")}
            </div>
            <div className="text-[11px] text-[#59697D]">
              XN: {fmtNum(row.original.confirmed_equivalent_hours, " g")}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "adjusted_target",
        header: "Định mức / Trần",
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <div className="font-medium text-[#15243A]">{fmtNum(row.original.adjusted_target, " g")}</div>
            <div className="text-[11px] text-[#59697D]">
              Trần: {fmtNum(row.original.max_permitted_hours, " g")}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "projected_surplus",
        header: "Còn lại / Vượt giờ",
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <div>Còn: {fmtNum(row.original.remaining_workload, " g")}</div>
            <div className="text-[11px] text-[#59697D]">
              Vượt DK: {fmtNum(row.original.projected_surplus, " g")}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "workload_status",
        header: "Trạng thái & Chính sách",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1">
              <StatusChip status={item.workload_status} />
              <div className="text-[11px] text-[#59697D]">
                {item.policy_name
                  ? `${item.policy_name} (v${item.policy_version_no})`
                  : item.reason_codes.join(", ")}
              </div>
            </div>
          );
        },
      },
    ],
    []
  );

  const table = useReactTable({
    data: filteredItems,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const handleToggleStatusKpi = (target: string) => {
    setStatusFilter((prev) => (prev === target ? "ALL" : target));
  };

  const handleAcademicYearChange = (nextYearId: string) => {
    setAcademicYearId(nextYearId);
    if (!nextYearId) return;
    const semInYear = semesters.find((s) => s.academic_year_id === nextYearId);
    if (semInYear) {
      setSelectedSemesterId(semInYear.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Giờ giảng &amp; Định mức điều hành</h1>
          <p className="mt-0.5 text-sm text-[#475569]">
            {data?.semester
              ? `${data.semester.name} (${data.semester.academicYearCode}) · Tự động đồng bộ 30 giây`
              : "Theo dõi khối lượng giờ giảng, giờ quy đổi chuẩn, định mức và vượt giờ."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings"
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#15243A] hover:bg-[#F8FAFC]"
          >
            Cấu hình quy định giờ giảng
          </Link>
          <Link
            href="/schedule"
            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#15243A] hover:bg-[#F8FAFC]"
          >
            Xác nhận buổi giảng
          </Link>
          <button
            type="button"
            onClick={() => workloadQuery.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#12365A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D2742]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${workloadQuery.isFetching ? "animate-spin" : ""}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Năm học</label>
          <select
            aria-label="Lọc năm học"
            value={academicYearId}
            onChange={(e) => handleAcademicYearChange(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#15243A]"
          >
            <option value="">Theo học kỳ đang chọn</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.code}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Học kỳ</label>
          <select
            aria-label="Lọc học kỳ"
            value={selectedSemesterId}
            onChange={(e) => setSelectedSemesterId(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#15243A]"
          >
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} ({s.academic_year_code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Tuần học</label>
          <select
            aria-label="Lọc tuần"
            value={selectedWeekNo ?? ""}
            onChange={(e) => setSelectedWeekNo(e.target.value ? Number(e.target.value) : null)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#15243A]"
          >
            <option value="">Toàn học kỳ</option>
            {(data?.weeks ?? []).map((w) => (
              <option key={w.week_no} value={w.week_no}>
                Tuần {w.week_no} ({w.start_date})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Đơn vị / Bộ môn</label>
          <select
            aria-label="Lọc đơn vị"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#15243A]"
          >
            <option value="">Tất cả đơn vị ({departments.length})</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Phân loại M1</label>
          <select
            aria-label="Lọc phân loại M1"
            value={m1Filter}
            onChange={(e) => setM1Filter(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#15243A]"
          >
            <option value="ALL">Tất cả phân loại</option>
            <option value="VERIFIED_M1">VERIFIED_M1 (Đã xác minh M1)</option>
            <option value="OTHER_CORE">OTHER_CORE (Cơ hữu khác)</option>
            <option value="VISITING">VISITING (Thỉnh giảng)</option>
            <option value="UNKNOWN">UNKNOWN (Chưa xác minh)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[#59697D]">Tìm kiếm giảng viên</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tên hoặc mã NV..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#15243A]"
            />
          </div>
        </div>
      </div>

      {workloadQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : workloadQuery.isError ? (
        <ErrorState
          message={(workloadQuery.error as Error).message}
          onRetry={() => workloadQuery.refetch()}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="Không có giảng viên khớp bộ lọc hiện tại"
          description="Thử xóa bộ lọc trạng thái/M1 hoặc chọn học kỳ khác có phân công TKB."
        />
      ) : (
        <>
          {/* Policy & confirmation transparency notices */}
          {data.kpis.policy_not_configured_count > 0 ? (
            <PolicyPendingNotice
              decisionIds={["D04", "D05"]}
              title={`${data.kpis.policy_not_configured_count} giảng viên chưa có quy định giờ giảng được phê duyệt`}
              description="Hệ thống giữ nguyên giờ quy đổi chuẩn ở trạng thái POLICY_NOT_CONFIGURED (—), tuyệt đối không tự suy diễn hệ số hay lấy năm học chia 2."
            />
          ) : null}

          {/* Clickable KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <button
              type="button"
              onClick={() => setStatusFilter("ALL")}
              className={`rounded-xl border p-4 text-left transition ${
                statusFilter === "ALL"
                  ? "border-[#12365A] bg-[#F8FAFC]"
                  : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Tiết lịch / Phân công</span>
                <Clock className="h-4 w-4 text-[#12365A]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {data.kpis.total_scheduled_periods.toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-[#59697D]">
                PC TKB: {data.kpis.total_assigned_periods.toLocaleString("vi-VN")} tiết
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("ALL")}
              className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-[#94A3B8]"
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Tiết đã xác nhận</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {data.kpis.total_confirmed_periods.toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-[#59697D]">
                Giờ chuẩn XN: {fmtNum(data.kpis.total_confirmed_equivalent_hours, " g")}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("ALL")}
              className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-left hover:border-[#94A3B8]"
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Giờ chuẩn dự kiến</span>
                <BarChart3 className="h-4 w-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {fmtNum(data.kpis.total_planned_equivalent_hours, " g")}
              </div>
              <div className="text-[11px] text-[#59697D]">Theo quy định đang hiệu lực</div>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatusKpi("UNDER_TARGET")}
              className={`rounded-xl border p-4 text-left transition ${
                statusFilter === "UNDER_TARGET"
                  ? "border-amber-600 bg-amber-50/60"
                  : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Chưa đủ định mức</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {data.kpis.under_target_count}
              </div>
              <div className="text-[11px] text-[#59697D]">Bấm để lọc UNDER_TARGET</div>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatusKpi("OVER_MAX_LIMIT")}
              className={`rounded-xl border p-4 text-left transition ${
                statusFilter === "OVER_MAX_LIMIT"
                  ? "border-red-600 bg-red-50/60"
                  : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Vượt trần / Vượt ĐM</span>
                <ShieldAlert className="h-4 w-4 text-red-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {data.kpis.over_max_limit_count} / {data.kpis.over_target_count}
              </div>
              <div className="text-[11px] text-[#59697D]">Vượt trần / Vượt định mức</div>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatusKpi("POLICY_NOT_CONFIGURED")}
              className={`rounded-xl border p-4 text-left transition ${
                statusFilter === "POLICY_NOT_CONFIGURED"
                  ? "border-[#12365A] bg-slate-50"
                  : "border-[#E2E8F0] bg-white hover:border-[#94A3B8]"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Chưa cấu hình / Chưa XM</span>
                <FileWarning className="h-4 w-4 text-[#59697D]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#15243A]">
                {data.kpis.policy_not_configured_count} / {data.kpis.unverified_m1_count}
              </div>
              <div className="text-[11px] text-[#59697D]">Thiếu QĐ / Chưa xác minh M1</div>
            </button>
          </div>

          {/* 4 Analytics Charts */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Chart 1: Stacked by Category */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <h2 className="text-sm font-semibold text-[#15243A]">Phân bổ tiết giảng theo nhóm giảng viên</h2>
              <p className="mb-3 text-xs text-[#59697D]">So sánh tiết theo lịch dự kiến và tiết đã xác nhận thực dạy</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.stacked_by_category} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#59697D" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="planned_periods" name="Tiết lịch" fill="#12365A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="confirmed_periods" name="Tiết xác nhận" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Weekly Teaching Load Trend */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <h2 className="text-sm font-semibold text-[#15243A]">Xu hướng khối lượng tiết theo tuần</h2>
              <p className="mb-3 text-xs text-[#59697D]">Phát hiện tuần cao điểm và độ trễ xác nhận buổi giảng</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.charts.weekly_trend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="week_no"
                      tickFormatter={(v) => `T${v}`}
                      tick={{ fontSize: 11, fill: "#59697D" }}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                    <Tooltip labelFormatter={(v) => `Tuần ${v}`} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Line
                      type="monotone"
                      dataKey="planned_periods"
                      name="Tiết kế hoạch"
                      stroke="#12365A"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="confirmed_periods"
                      name="Tiết xác nhận"
                      stroke="#10B981"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 3: Cumulative Workload Progress */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <h2 className="text-sm font-semibold text-[#15243A]">Lũy kế tiết giảng toàn học kỳ</h2>
              <p className="mb-3 text-xs text-[#59697D]">Tổng lũy kế kế hoạch so với thực hiện qua các tuần</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.charts.weekly_trend} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="week_no"
                      tickFormatter={(v) => `T${v}`}
                      tick={{ fontSize: 11, fill: "#59697D" }}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                    <Tooltip labelFormatter={(v) => `Tuần ${v}`} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Area
                      type="monotone"
                      dataKey="cumulative_planned"
                      name="Lũy kế kế hoạch"
                      stroke="#2563EB"
                      fill="#DBEAFE"
                    />
                    <Area
                      type="monotone"
                      dataKey="cumulative_confirmed"
                      name="Lũy kế xác nhận"
                      stroke="#059669"
                      fill="#D1FAE5"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Planned vs Confirmed Top Lecturers */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <h2 className="text-sm font-semibold text-[#15243A]">Top giảng viên: Kế hoạch vs Đã xác nhận</h2>
              <p className="mb-3 text-xs text-[#59697D]">Hiển thị tối đa 10 giảng viên có số tiết lịch cao nhất trong bộ lọc</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.charts.planned_vs_confirmed.slice(0, 10)}
                    margin={{ top: 4, right: 16, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="lecturer"
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                      height={56}
                      tickFormatter={(v) => {
                        const s = String(v);
                        return s.length > 16 ? `${s.slice(0, 15)}…` : s;
                      }}
                      tick={{ fontSize: 10, fill: "#59697D" }}
                    />
                    <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                    <Tooltip />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="planned_periods" name="Tiết kế hoạch" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="confirmed_periods" name="Tiết xác nhận" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 9-Column TanStack Table */}
          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <div className="text-sm font-semibold text-[#0F172A]">
                Bảng chi tiết khối lượng giảng viên ({filteredItems.length.toLocaleString("vi-VN")} hồ sơ)
              </div>
              {statusFilter !== "ALL" ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F2D4E]"
                >
                  Đang lọc: {statusFilter} ×
                </button>
              ) : null}
            </div>

            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#475569] shadow-[inset_0_-1px_0_#E2E8F0]">
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((header) => (
                        <th key={header.id} className="whitespace-nowrap px-4 py-3">
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F8FAFC]">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-4 py-3 align-top">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
