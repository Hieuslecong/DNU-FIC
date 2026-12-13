"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ColumnDef,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckSquare,
  Columns3,
  Download,
  ExternalLink,
  Search,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, StatusChip } from "@/components/StateViews";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface FacultyItem {
  id: string;
  employee_code: string | null;
  full_name: string;
  degree: string | null;
  specialization: string | null;
  department_id: string | null;
  department_code: string | null;
  department_name: string | null;
  unit_name: string | null;
  verified_status: string;
  m1_status: string;
  source_employment_raw: string | null;
  course_count: number;
  section_count: number;
  assigned_periods: number;
  week_periods: number;
  week_sessions: number;
  conflict_count: number;
  schedule_status: "HAS_SESSIONS" | "PLANNED_OTHER_WEEKS" | "NO_RECORD_UNKNOWN";
  needs_verification: boolean;
  workload_status: string;
  is_synthetic: boolean;
}

interface FacultyListResponse {
  items: FacultyItem[];
  total: number;
  page: number;
  page_size: number;
  selected_week_no: number | null;
  as_of: string;
}

interface QuickDrawerDetail {
  id: string;
  employee_code: string | null;
  full_name: string;
  degree: string | null;
  specialization: string | null;
  department_name: string | null;
  course_departments: string[];
  m1_status: string;
  course_count: number;
  section_count: number;
  assigned_periods: number;
  week_planned_periods: number;
  week_sessions_count: number;
  selected_week_no: number | null;
  today_date_ict: string;
  today_sessions: Array<{
    sessionId: string;
    courseCode: string;
    courseName: string;
    sectionCode: string;
    sessionOfDay: string;
    periodCount: number;
    roomCode: string | null;
  }>;
  week_sessions: Array<{
    sessionId: string;
    date: string;
    dayOfWeek: number;
    sessionOfDay: string;
    periodCount: number;
    courseCode: string;
    sectionCode: string;
    roomCode: string | null;
    status: string;
  }>;
  assignments: Array<{
    id: string;
    course_code: string;
    course_name: string;
    section_code: string;
    room_code: string | null;
    planned_periods: number | null;
  }>;
  conflicts: Array<{ id: string; reason: string; severity: string }>;
}

const FILTER_CHIPS = [
  { value: "", label: "Tất cả" },
  { value: "VERIFIED_M1", label: "M1 đã xác minh" },
  { value: "OTHER_CORE", label: "Cơ hữu khác" },
  { value: "VISITING", label: "Thỉnh giảng" },
  { value: "UNKNOWN", label: "Chưa xác minh" },
];

export default function FacultyDirectoryPage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <FacultyDirectoryContent />
    </Suspense>
  );
}

function FacultyDirectoryContent() {
  const searchParams = useSearchParams();
  const initialM1 = searchParams.get("m1_status") ?? "";
  const { user, departments, selectedSemesterId, selectedWeekNo } = useAuth();
  const qc = useQueryClient();

  const [m1Filter, setM1Filter] = useState(initialM1);
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [sortBy, setSortBy] = useState<"full_name" | "assigned_periods">("full_name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({
    specialization: true,
    department: true,
    sections: true,
    week_stats: true,
  });
  const [selectedFaculty, setSelectedFaculty] = useState<FacultyItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkM1Status, setBulkM1Status] = useState("VERIFIED_M1");
  const [bulkEvidence, setBulkEvidence] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importEvidence, setImportEvidence] = useState("M1_OFFICIAL_ROSTER");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [classifyMsg, setClassifyMsg] = useState<string | null>(null);

  const canExport =
    user?.roles.some((r) =>
      ["TECH_ADMIN", "FACULTY_LEAD", "DEPT_HEAD", "ACADEMIC_STAFF", "AUDITOR"].includes(r)
    ) ?? false;
  const canClassify =
    user?.roles.some((r) =>
      ["TECH_ADMIN", "FACULTY_LEAD", "DEPT_HEAD", "ACADEMIC_STAFF"].includes(r)
    ) ?? false;
  const canImportM1 =
    user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF"].includes(r)) ?? false;

  const query = useQuery({
    queryKey: [
      "faculty-directory",
      selectedSemesterId,
      selectedWeekNo,
      departmentFilter,
      m1Filter,
      searchInput,
      sortBy,
      sortDir,
      page,
    ],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "25",
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (selectedSemesterId) params.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) params.set("week_no", String(selectedWeekNo));
      if (departmentFilter) params.set("department_id", departmentFilter);
      if (m1Filter) params.set("m1_status", m1Filter);
      if (searchInput.trim()) params.set("q", searchInput.trim());
      return apiFetch<FacultyListResponse>(`/faculty?${params.toString()}`);
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const drawerQuery = useQuery({
    queryKey: ["faculty-quick-drawer", selectedFaculty?.id, selectedSemesterId, selectedWeekNo],
    queryFn: () => {
      const params = new URLSearchParams();
      if (selectedSemesterId) params.set("semester_id", selectedSemesterId);
      if (selectedWeekNo !== null) params.set("week_no", String(selectedWeekNo));
      return apiFetch<QuickDrawerDetail>(`/faculty/${selectedFaculty?.id}?${params.toString()}`);
    },
    enabled: Boolean(selectedFaculty?.id),
  });

  const exportUrl = useMemo(() => {
    const params = new URLSearchParams({ sort_by: sortBy, sort_dir: sortDir });
    if (selectedSemesterId) params.set("semester_id", selectedSemesterId);
    if (selectedWeekNo !== null) params.set("week_no", String(selectedWeekNo));
    if (departmentFilter) params.set("department_id", departmentFilter);
    if (m1Filter) params.set("m1_status", m1Filter);
    if (searchInput.trim()) params.set("q", searchInput.trim());
    return `/api/v1/faculty/export?${params.toString()}`;
  }, [selectedSemesterId, selectedWeekNo, departmentFilter, m1Filter, searchInput, sortBy, sortDir]);

  const bulkClassifyMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ updated_count: number }>("/faculty/classifications", {
        method: "POST",
        body: JSON.stringify({
          semester_id: selectedSemesterId,
          items: Array.from(selectedIds).map((id) => ({
            lecturer_id: id,
            m1_status: bulkM1Status,
            verification_status: "VERIFIED",
            evidence_ref: bulkEvidence.trim() || null,
          })),
        }),
      }),
    onSuccess: (res) => {
      setClassifyMsg(`Đã cập nhật phân loại D04 cho ${res.updated_count} giảng viên.`);
      setSelectedIds(new Set());
      setBulkOpen(false);
      void qc.invalidateQueries({ queryKey: ["faculty-directory"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setClassifyMsg(`Lỗi phân loại hàng loạt: ${err.message}`);
    },
  });

  const importM1Mutation = useMutation({
    mutationFn: async () => {
      if (!importFile) throw new Error("Vui lòng chọn file Excel danh sách M1 (.xlsx).");
      const fd = new FormData();
      fd.set("semester_id", selectedSemesterId);
      fd.set("evidence_ref", importEvidence.trim() || "M1_EXCEL_IMPORT");
      fd.set("file", importFile);
      const res = await fetch("/api/v1/faculty/classifications/import", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Import M1 thất bại.");
      }
      return json as { updated_count: number; unmatched_codes: string[]; rejected_tokens: string[] };
    },
    onSuccess: (res) => {
      setClassifyMsg(
        `Đã cập nhật ${res.updated_count} hồ sơ từ Excel M1. Mã không khớp: ${res.unmatched_codes.length}; giá trị bị từ chối: ${res.rejected_tokens.length}.`
      );
      setImportOpen(false);
      setImportFile(null);
      void qc.invalidateQueries({ queryKey: ["faculty-directory"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
    },
    onError: (err: Error) => {
      setClassifyMsg(`Lỗi import Excel M1: ${err.message}`);
    },
  });

  const columns = useMemo<ColumnDef<FacultyItem>[]>(
    () => [
      ...(canClassify
        ? [
            {
              id: "select",
              header: "",
              cell: ({ row }: { row: { original: FacultyItem } }) => (
                <input
                  type="checkbox"
                  aria-label={`Chọn ${row.original.full_name}`}
                  checked={selectedIds.has(row.original.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const next = new Set(selectedIds);
                    if (e.target.checked) next.add(row.original.id);
                    else next.delete(row.original.id);
                    setSelectedIds(next);
                  }}
                />
              ),
            } as ColumnDef<FacultyItem>,
          ]
        : []),
      {
        id: "full_name",
        accessorKey: "full_name",
        header: "Giảng viên & Mã",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="font-semibold text-[#15243A]">{item.full_name}</div>
              <div className="text-xs text-[#59697D]">
                Mã: <span className="font-mono">{item.employee_code ?? "Chưa có mã"}</span>
                {item.degree ? ` • ${item.degree}` : ""}
              </div>
            </div>
          );
        },
      },
      {
        id: "specialization",
        header: "Chuyên môn",
        cell: ({ row }) => (
          <div className="max-w-[180px] truncate text-xs text-[#59697D]">
            {row.original.specialization ?? "Chưa cập nhật"}
          </div>
        ),
      },
      {
        id: "department",
        header: "Khoa chủ quản / Bộ môn",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="text-xs">
              <div className="font-medium text-[#15243A]">{item.department_name ?? "Chưa xác minh"}</div>
              <div className="text-[#59697D]">{item.unit_name ?? "—"}</div>
            </div>
          );
        },
      },
      {
        id: "m1_status",
        header: "Phân loại M1",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1">
              <StatusChip
                label={item.m1_status}
                tone={
                  item.m1_status === "VERIFIED_M1"
                    ? "success"
                    : item.m1_status === "UNKNOWN"
                      ? "warning"
                      : "neutral"
                }
              />
              {item.source_employment_raw ? (
                <div className="text-[11px] text-[#59697D]">Nguồn: {item.source_employment_raw}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "sections",
        header: "Học phần / Lớp HP",
        cell: ({ row }) => (
          <div className="tabular-nums text-xs text-[#0F172A]">
            <span className="font-semibold">{row.original.course_count}</span> môn •{" "}
            <span className="font-semibold">{row.original.section_count}</span> lớp HP
          </div>
        ),
      },
      {
        id: "assigned_periods",
        header: () => (
          <button
            type="button"
            onClick={() => {
              if (sortBy === "assigned_periods") {
                setSortDir((d) => (d === "desc" ? "asc" : "desc"));
              } else {
                setSortBy("assigned_periods");
                setSortDir("desc");
              }
            }}
            className="inline-flex items-center gap-1 font-semibold hover:text-[#12365A]"
          >
            <span>Tiết phân công kỳ</span>
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
        ),
        cell: ({ row }) => (
          <div className="tabular-nums text-xs">
            <span className="font-bold text-[#0F2D4E]">{row.original.assigned_periods.toLocaleString("vi-VN")}</span> tiết
            <div className="text-[11px] text-[#64748B]">Định mức: Chưa cấu hình (D05)</div>
          </div>
        ),
      },
      {
        id: "week_stats",
        header: `Tuần ${query.data?.selected_week_no ?? "chọn"}`,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="tabular-nums text-xs">
              <div className="font-medium text-[#0F172A]">
                {item.week_periods} tiết ({item.week_sessions} buổi)
              </div>
              <div className="text-[11px] text-[#64748B]">
                {item.schedule_status === "HAS_SESSIONS"
                  ? "Có lịch tuần"
                  : item.schedule_status === "PLANNED_OTHER_WEEKS"
                    ? "Dạy tuần khác"
                    : "Chưa ghi nhận lịch"}
              </div>
            </div>
          );
        },
      },
      {
        id: "verification",
        header: "Cảnh báo",
        cell: ({ row }) => {
          const item = row.original;
          if (item.conflict_count > 0) {
            return (
              <StatusChip label={`${item.conflict_count} xung đột`} tone="danger" />
            );
          }
          if (item.needs_verification) {
            return <StatusChip label="Cần xác minh" tone="warning" />;
          }
          return <StatusChip label="Đầy đủ" tone="success" />;
        },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedFaculty(row.original);
            }}
            className="rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#12365A] hover:bg-[#F6F8FB]"
          >
            Tra cứu nhanh
          </button>
        ),
      },
    ],
    [sortBy, query.data?.selected_week_no, canClassify, selectedIds]
  );

  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    state: { columnVisibility },
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });

  const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.page_size)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Danh mục Giảng viên</h1>
            {query.data ? (
              <span className="rounded-full border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0F2D4E]">
                {query.data.total.toLocaleString("vi-VN")} giảng viên
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-[#475569]">
            Danh mục giảng viên đồng bộ theo TKB chính thức toàn trường •{" "}
            {query.data?.as_of ? `Cập nhật: ${new Date(query.data.as_of).toLocaleTimeString("vi-VN")}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canClassify && selectedIds.size > 0 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setBulkOpen((v) => !v)}
              className="bg-[#12365A] text-white hover:bg-[#0D2742]"
            >
              <CheckSquare className="mr-1.5 h-3.5 w-3.5" />
              Phân loại ({selectedIds.size})
            </Button>
          ) : null}

          {canImportM1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setImportOpen((v) => !v)}
            >
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              Import M1 (.xlsx)
            </Button>
          ) : null}

          <div className="relative">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setColumnMenuOpen((o) => !o)}
            >
              <Columns3 className="mr-1.5 h-3.5 w-3.5" />
              Cột hiển thị
            </Button>
            {columnMenuOpen ? (
              <div className="absolute right-0 z-20 mt-1 w-52 rounded-lg border border-[#E2E8F0] bg-white p-2 shadow-lg">
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.id !== "full_name" && c.id !== "actions")
                  .map((col) => (
                    <label
                      key={col.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-[#15243A] hover:bg-[#F6F8FB]"
                    >
                      <input
                        type="checkbox"
                        checked={col.getIsVisible()}
                        onChange={col.getToggleVisibilityHandler()}
                      />
                      <span>{typeof col.columnDef.header === "string" ? col.columnDef.header : col.id}</span>
                    </label>
                  ))}
              </div>
            ) : null}
          </div>

          {canExport ? (
            <a
              href={exportUrl}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#15243A] hover:bg-[#F6F8FB]"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất CSV
            </a>
          ) : null}
        </div>
      </div>

      {/* Feedback & Inline Drawers for Bulk Classify / Import M1 */}
      {classifyMsg ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#12365A]">
          {classifyMsg}
        </div>
      ) : null}

      {bulkOpen && canClassify && selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#12365A]/30 bg-white p-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Nhóm M1 áp dụng</label>
            <select
              value={bulkM1Status}
              onChange={(e) => setBulkM1Status(e.target.value)}
              className="h-9 rounded-lg border border-[#CBD5E1] px-2.5 text-xs text-[#15243A]"
            >
              <option value="VERIFIED_M1">VERIFIED_M1 (M1 đã xác minh)</option>
              <option value="OTHER_CORE">OTHER_CORE (Cơ hữu khác)</option>
              <option value="VISITING">VISITING (Thỉnh giảng)</option>
              <option value="UNKNOWN">UNKNOWN (Chưa xác minh)</option>
            </select>
          </div>
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Số quyết định / Minh chứng (D04)</label>
            <input
              type="text"
              value={bulkEvidence}
              onChange={(e) => setBulkEvidence(e.target.value)}
              placeholder="VD: DS M1 HK2 2026-2027..."
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs text-[#15243A]"
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={bulkClassifyMutation.isPending}
            onClick={() => bulkClassifyMutation.mutate()}
            className="bg-[#12365A] text-white"
          >
            {bulkClassifyMutation.isPending ? "Đang lưu..." : `Lưu phân loại (${selectedIds.size} GV)`}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setBulkOpen(false)}>
            Đóng
          </Button>
        </div>
      ) : null}

      {importOpen && canImportM1 ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#CBD5E1] bg-white p-4">
          <div className="min-w-[200px]">
            <label className="mb-1 block text-xs font-medium text-[#59697D]">File danh sách M1 (.xlsx: ma_nv, phan_loai)</label>
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              className="text-xs text-[#15243A]"
            />
          </div>
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium text-[#59697D]">Minh chứng / Nguồn danh sách</label>
            <input
              type="text"
              value={importEvidence}
              onChange={(e) => setImportEvidence(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs text-[#15243A]"
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={importM1Mutation.isPending || !importFile}
            onClick={() => importM1Mutation.mutate()}
            className="bg-[#12365A] text-white"
          >
            {importM1Mutation.isPending ? "Đang import..." : "Xác nhận Import M1"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(false)}>
            Đóng
          </Button>
        </div>
      ) : null}

      {/* Filters Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.value || "ALL"}
              type="button"
              onClick={() => {
                setM1Filter(chip.value);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                m1Filter === chip.value
                  ? "bg-[#0F2D4E] text-white shadow-2xs"
                  : "border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {departments.length > 0 ? (
            <select
              aria-label="Lọc theo khoa"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 max-w-[230px] truncate rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#0F172A]"
            >
              <option value="">Tất cả khoa / viện ({departments.length})</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : null}

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên (có/không dấu) hoặc mã..."
              className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 text-xs text-[#0F172A] outline-none focus:border-[#0F2D4E]"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState
          title="Không tìm thấy giảng viên phù hợp"
          description="Thử thay đổi bộ lọc M1, khoa hoặc từ khóa tìm kiếm."
        />
      ) : (
        <div className="space-y-3">
          <div className="max-h-[70vh] overflow-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[inset_0_-1px_0_#E2E8F0]">
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((header) => (
                      <TableHead key={header.id} className="whitespace-nowrap py-3 text-xs font-semibold text-[#475569]">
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
                  <TableRow
                    key={row.id}
                    className="cursor-pointer hover:bg-[#F6F8FB]"
                    onClick={() => setSelectedFaculty(row.original)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center justify-between text-xs text-[#59697D]">
            <span>
              Tổng {query.data.total} giảng viên • Trang {page}/{totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Sau
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Profile Drawer */}
      <Sheet open={Boolean(selectedFaculty)} onOpenChange={(open) => !open && setSelectedFaculty(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-white sm:max-w-lg">
          {selectedFaculty ? (
            <>
              <SheetHeader>
                <SheetTitle className="text-[#15243A]">{selectedFaculty.full_name}</SheetTitle>
                <SheetDescription>
                  Mã: {selectedFaculty.employee_code ?? "Chưa có mã"} •{" "}
                  {selectedFaculty.department_name ?? "Chưa gán khoa"}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 space-y-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip
                    label={`M1: ${selectedFaculty.m1_status}`}
                    tone={selectedFaculty.m1_status === "VERIFIED_M1" ? "success" : "warning"}
                  />
                  <StatusChip
                    label={`${selectedFaculty.assigned_periods} tiết kế hoạch kỳ`}
                    tone="info"
                  />
                  {selectedFaculty.conflict_count > 0 ? (
                    <StatusChip label={`${selectedFaculty.conflict_count} xung đột`} tone="danger" />
                  ) : null}
                </div>

                {drawerQuery.isLoading ? (
                  <LoadingSkeleton rows={4} />
                ) : drawerQuery.isError ? (
                  <ErrorState
                    message={(drawerQuery.error as Error).message}
                    onRetry={() => drawerQuery.refetch()}
                  />
                ) : drawerQuery.data ? (
                  <div className="space-y-4 text-xs">
                    {/* Today schedule */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3">
                      <div className="font-semibold text-[#15243A]">
                        Lịch hôm nay ({drawerQuery.data.today_date_ict} • Asia/Ho_Chi_Minh)
                      </div>
                      {drawerQuery.data.today_sessions.length === 0 ? (
                        <p className="mt-1 text-[#59697D]">
                          Chưa ghi nhận buổi dạy trong ngày (trạng thái chưa ghi nhận, không tự gán rảnh).
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {drawerQuery.data.today_sessions.map((s) => (
                            <li key={s.sessionId} className="rounded bg-[#F6F8FB] p-2">
                              <span className="font-semibold text-[#12365A]">{s.courseCode}</span> • {s.sectionCode} ({s.sessionOfDay}, {s.periodCount} tiết, {s.roomCode ?? "—"})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Weekly schedule */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3">
                      <div className="font-semibold text-[#15243A]">
                        Lịch tuần {drawerQuery.data.selected_week_no ?? "đang chọn"} ({drawerQuery.data.week_sessions_count} buổi / {drawerQuery.data.week_planned_periods} tiết)
                      </div>
                      {drawerQuery.data.week_sessions.length === 0 ? (
                        <p className="mt-1 text-[#59697D]">Chưa ghi nhận lịch trong tuần này.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {drawerQuery.data.week_sessions.slice(0, 8).map((s) => (
                            <li key={s.sessionId} className="flex items-center justify-between rounded bg-[#F6F8FB] px-2.5 py-1.5">
                              <div>
                                <div className="font-medium text-[#15243A]">
                                  Thứ {s.dayOfWeek === 8 ? "CN" : s.dayOfWeek} ({s.date}) • {s.sessionOfDay}
                                </div>
                                <div className="text-[#59697D]">
                                  {s.courseCode} • {s.sectionCode} • {s.roomCode ?? "—"}
                                </div>
                              </div>
                              <span className="font-mono font-semibold text-[#FF6900]">{s.periodCount} tiết</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Assigned courses */}
                    <div className="rounded-lg border border-[#E2E8F0] p-3">
                      <div className="font-semibold text-[#15243A]">
                        Học phần phân công ({drawerQuery.data.course_count} môn • {drawerQuery.data.section_count} lớp HP)
                      </div>
                      {drawerQuery.data.assignments.length === 0 ? (
                        <p className="mt-1 text-[#59697D]">Chưa có phân công giảng dạy trong học kỳ.</p>
                      ) : (
                        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                          {drawerQuery.data.assignments.map((a) => (
                            <li key={a.id} className="flex items-center justify-between border-b border-[#E2E8F0] py-1 last:border-0">
                              <span className="truncate pr-2 text-[#15243A]">
                                {a.course_code} — {a.section_code} ({a.room_code ?? "—"})
                              </span>
                              <span className="shrink-0 font-mono font-semibold text-[#12365A]">
                                {a.planned_periods ?? 0} tiết
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Conflicts */}
                    {drawerQuery.data.conflicts.length > 0 ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4" />
                          Cảnh báo lịch chồng lấn ({drawerQuery.data.conflicts.length})
                        </div>
                        <ul className="mt-1.5 space-y-1">
                          {drawerQuery.data.conflicts.map((c) => (
                            <li key={c.id}>{c.reason}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <SheetFooter className="mt-6">
                <Link
                  href={`/faculty/${selectedFaculty.id}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#12365A] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0e2a47]"
                >
                  <span>Xem hồ sơ đầy đủ (5 tab)</span>
                  <ExternalLink className="h-4 w-4" />
                </Link>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
