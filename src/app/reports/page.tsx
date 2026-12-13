"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  Info,
  Printer,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, StatusChip } from "@/components/StateViews";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ReportCatalogItem {
  id: string;
  title: string;
  category: "FACULTY" | "WORKLOAD" | "SCHEDULE" | "QUALITY" | "EXECUTIVE";
  version: string;
  data_classification: string;
  supported_filters: string[];
  export_rules: string[];
}

interface ReportColumnMeta {
  key: string;
  header: string;
  width?: number;
}

interface ReportExecutionPayload {
  report_id: string;
  title: string;
  category: string;
  supported_filters: string[];
  export_rules: string[];
  metadata: {
    report_id: string;
    report_title: string;
    report_version: string;
    data_classification: string;
    generated_at: string;
    generated_by: string;
    semester_code: string;
    scope: string;
    source: string;
    disclaimer: string;
  };
  columns: ReportColumnMeta[];
  rows: Array<Record<string, unknown>>;
  total_rows: number;
}

interface WeekItem {
  week_no: number;
  label: string;
  start_date: string;
  end_date: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  ALL: "Tất cả mẫu báo cáo",
  FACULTY: "Nhân sự & Giảng viên",
  WORKLOAD: "Khối lượng & Định mức",
  SCHEDULE: "Lịch giảng & Xung đột",
  QUALITY: "Chất lượng & Khảo sát",
  EXECUTIVE: "Tổng hợp & Kiểm định",
};

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  return String(value);
}

export default function ReportsPage() {
  const { semesters, departments, academicYears, selectedSemesterId, setSelectedSemesterId } = useAuth();

  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [selectedReportId, setSelectedReportId] = useState<string>("");
  const [academicYearId, setAcademicYearId] = useState<string>("");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [weekNo, setWeekNo] = useState<string>("");
  const [m1Status, setM1Status] = useState<string>("");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ["reports-catalog"],
    queryFn: () => apiFetch<{ reports: ReportCatalogItem[] }>("/reports"),
  });

  const catalog = useMemo(() => catalogQuery.data?.reports ?? [], [catalogQuery.data]);
  const filteredCatalog = useMemo(() => {
    if (categoryFilter === "ALL") return catalog;
    return catalog.filter((r) => r.category === categoryFilter);
  }, [catalog, categoryFilter]);

  const activeReportId = useMemo(() => {
    if (selectedReportId && catalog.some((r) => r.id === selectedReportId)) {
      return selectedReportId;
    }
    return filteredCatalog[0]?.id ?? catalog[0]?.id ?? "";
  }, [selectedReportId, catalog, filteredCatalog]);

  const activeDef = useMemo(
    () => catalog.find((r) => r.id === activeReportId) ?? null,
    [catalog, activeReportId]
  );

  const effectiveSemesterId = selectedSemesterId || semesters[0]?.id || "";

  const weeksQuery = useQuery({
    queryKey: ["report-weeks", effectiveSemesterId],
    enabled: Boolean(effectiveSemesterId),
    queryFn: () => apiFetch<{ weeks: WeekItem[] }>(`/semesters/${effectiveSemesterId}/weeks`),
  });

  const buildQueryParams = () => {
    const sp = new URLSearchParams();
    if (effectiveSemesterId && activeDef?.supported_filters.includes("semester")) {
      sp.set("semester_id", effectiveSemesterId);
    }
    if (academicYearId && activeDef?.supported_filters.includes("academic_year")) {
      sp.set("academic_year_id", academicYearId);
    }
    if (departmentId && activeDef?.supported_filters.includes("department")) {
      sp.set("department_id", departmentId);
    }
    if (weekNo && activeDef?.supported_filters.includes("week")) {
      sp.set("week_no", weekNo);
    }
    if (m1Status && activeDef?.supported_filters.includes("m1_status")) {
      sp.set("m1_status", m1Status);
    }
    return sp.toString();
  };

  const queryString = buildQueryParams();

  const reportDataQuery = useQuery({
    queryKey: ["report-preview", activeReportId, queryString],
    enabled: Boolean(activeReportId),
    queryFn: () =>
      apiFetch<ReportExecutionPayload>(
        `/reports/${activeReportId}${queryString ? `?${queryString}` : ""}`
      ),
  });

  const tableColumns = useMemo<ColumnDef<Record<string, unknown>>[]>(() => {
    const cols = reportDataQuery.data?.columns ?? [];
    return cols.map((col) => ({
      id: col.key,
      header: () => <span className="whitespace-nowrap font-semibold text-[#12365A]">{col.header}</span>,
      accessorFn: (row) => row[col.key],
      cell: ({ getValue }) => {
        const val = getValue();
        const text = formatCellValue(val);
        if (text === "UNKNOWN" || text === "UNVERIFIED_IDENTITY" || text === "CHƯA CẤU HÌNH D05") {
          return <StatusChip status="WARNING" label={text} />;
        }
        return <span className="text-xs text-[#15243A]">{text}</span>;
      },
    }));
  }, [reportDataQuery.data?.columns]);

  const tableRows = useMemo(
    () => reportDataQuery.data?.rows ?? [],
    [reportDataQuery.data?.rows]
  );

  const table = useReactTable({
    data: tableRows,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const handleExportXlsx = async () => {
    if (!activeReportId) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const url = `/api/v1/reports/${activeReportId}/export${queryString ? `?${queryString}` : ""}`;
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Xuất Excel thất bại (${res.status}): ${txt.slice(0, 160)}`);
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? `${activeReportId}.xlsx`;
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Không thể xuất tệp Excel.");
    } finally {
      setDownloading(false);
    }
  };

  if (catalogQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (catalogQuery.isError) {
    return (
      <ErrorState
        message="Không thể tải danh mục 12 mẫu báo cáo thống nhất."
        onRetry={() => catalogQuery.refetch()}
      />
    );
  }

  const preview = reportDataQuery.data;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="no-print flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-slate-100 p-2 text-[#0F2D4E]">
              <BarChart3 className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Trung tâm Báo cáo Thống nhất</h1>
            <StatusChip status="INFO" label={`${catalog.length} mẫu được phân quyền`} />
          </div>
          <p className="mt-1.5 text-sm text-[#475569]">
            Xem trước, đối chiếu nguồn dữ liệu, xuất Excel (.xlsx) an toàn và in PDF khổ A4.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => reportDataQuery.refetch()}
            disabled={reportDataQuery.isFetching}
            className="border-[#CBD5E1] text-[#0F2D4E]"
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${reportDataQuery.isFetching ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            disabled={!preview}
            className="border-[#0F2D4E] text-[#0F2D4E]"
          >
            <Printer className="mr-1.5 h-4 w-4" />
            In / Lưu PDF (A4)
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleExportXlsx}
            disabled={!preview || downloading}
            className="bg-[#0F2D4E] text-white hover:bg-[#0B223C]"
          >
            <Download className="mr-1.5 h-4 w-4" />
            {downloading ? "Đang tạo XLSX..." : "Xuất Excel (.xlsx)"}
          </Button>
        </div>
      </div>

      {downloadError ? (
        <div className="no-print rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {downloadError}
        </div>
      ) : null}

      {/* Selector & Dynamic Filters */}
      <div className="no-print grid gap-4 rounded-xl border border-[#E2E8F0] bg-white p-4 lg:grid-cols-12">
        <div className="space-y-1 lg:col-span-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
            Nhóm báo cáo
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setSelectedReportId("");
            }}
            className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#15243A]"
          >
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1 lg:col-span-4">
          <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
            Mẫu báo cáo ({filteredCatalog.length})
          </label>
          <select
            aria-label="Chọn mẫu báo cáo"
            value={activeReportId}
            onChange={(e) => setSelectedReportId(e.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#12365A]"
          >
            {filteredCatalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} — {item.title}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-5">
          {activeDef?.supported_filters.includes("academic_year") ? (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
                Năm học
              </label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#15243A]"
              >
                <option value="">Tất cả năm học</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.code}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {activeDef?.supported_filters.includes("semester") ? (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
                Học kỳ
              </label>
              <select
                value={effectiveSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#15243A]"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {activeDef?.supported_filters.includes("week") ? (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
                Tuần đào tạo
              </label>
              <select
                value={weekNo}
                onChange={(e) => setWeekNo(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#15243A]"
              >
                <option value="">Tất cả các tuần</option>
                {(weeksQuery.data?.weeks ?? []).map((w) => (
                  <option key={w.week_no} value={String(w.week_no)}>
                    Tuần {w.week_no}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {activeDef?.supported_filters.includes("department") ? (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
                Khoa / Đơn vị
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#15243A]"
              >
                <option value="">Theo quyền hiện tại</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {activeDef?.supported_filters.includes("m1_status") ? (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase tracking-wide text-[#59697D]">
                Trạng thái M1
              </label>
              <select
                value={m1Status}
                onChange={(e) => setM1Status(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#15243A]"
              >
                <option value="">Tất cả M1</option>
                <option value="M1">M1</option>
                <option value="NON_M1">Không phải M1</option>
                <option value="UNKNOWN">UNKNOWN</option>
              </select>
            </div>
          ) : null}
        </div>
      </div>

      {/* Report Metadata Banner (kept visible in print A4) */}
      {preview ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#FF6900]" />
                <h2 className="text-base font-bold text-[#12365A]">
                  {preview.metadata.report_title}
                </h2>
                <StatusChip status="INFO" label={`${preview.metadata.report_id} • ${preview.metadata.report_version}`} />
                <StatusChip status="NEUTRAL" label={preview.metadata.data_classification} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#59697D]">
                <span>
                  Học kỳ: <strong className="text-[#15243A]">{preview.metadata.semester_code}</strong>
                </span>
                <span>
                  Phạm vi: <strong className="text-[#15243A]">{preview.metadata.scope}</strong>
                </span>
                <span>
                  Nguồn: <strong className="text-[#15243A]">{preview.metadata.source}</strong>
                </span>
                <span>
                  Tổng dòng: <strong className="text-[#12365A]">{preview.total_rows}</strong>
                </span>
              </div>
            </div>
            <div className="text-right text-[11px] text-[#59697D]">
              <div>Người xuất: {preview.metadata.generated_by}</div>
              <div>Thời điểm: {new Date(preview.metadata.generated_at).toLocaleString("vi-VN")}</div>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <strong>Lưu ý nghiệp vụ & tính pháp lý:</strong> {preview.metadata.disclaimer}
            </div>
          </div>

          {preview.export_rules.length > 0 ? (
            <div className="no-print mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#59697D]">
              <Info className="h-3.5 w-3.5 text-[#12365A]" />
              {preview.export_rules.map((rule) => (
                <span key={rule} className="rounded bg-slate-100 px-2 py-0.5">
                  {rule}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
        {reportDataQuery.isLoading ? (
          <div className="p-4">
            <LoadingSkeleton rows={6} />
          </div>
        ) : reportDataQuery.isError ? (
          <div className="p-4">
            <ErrorState
              message="Không thể tải dữ liệu báo cáo (hoặc vai trò hiện tại bị giới hạn)."
              onRetry={() => reportDataQuery.refetch()}
            />
          </div>
        ) : !preview || preview.rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Không có dữ liệu phù hợp bộ lọc"
              description="Thử thay đổi học kỳ, tuần học hoặc đơn vị áp dụng."
            />
          </div>
        ) : (
          <div className="max-h-[65vh] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[inset_0_-1px_0_#E2E8F0]">
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((header) => (
                      <TableHead key={header.id} className="border-b border-[#E2E8F0] px-3 py-2.5 text-xs">
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id} className="hover:bg-slate-50/80">
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="border-b border-[#E2E8F0] px-3 py-2">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
