"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  RotateCcw,
  Upload,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, ForbiddenState, LoadingSkeleton } from "@/components/StateViews";

interface BatchSummaryStats {
  total_tkb_rows: number;
  total_k20_rows: number;
  hidden_tkb_rows: number;
  has_auto_filter: boolean;
  new_count: number;
  updated_count: number;
  unchanged_count: number;
  duplicate_count: number;
  conflict_count: number;
  missing_required_count: number;
  unresolved_identity_count: number;
  not_in_new_file_count: number;
  k20_issue_count: number;
}

interface BatchListItem {
  id: string;
  semester_id: string;
  semester_label: string;
  file_name: string;
  file_hash: string;
  file_size_bytes: number;
  parser_version: string;
  status: string;
  preview_version: number;
  uploaded_by: string;
  approved_by: string | null;
  approved_at: string | null;
  applied_at: string | null;
  rolled_back_at: string | null;
  summary: BatchSummaryStats;
  created_at: string;
}

interface ImportRowItem {
  id: string;
  source_sheet: string;
  source_row: number;
  is_hidden: boolean;
  business_key: string | null;
  classification: string;
  normalized: {
    courseCode?: string | null;
    courseName?: string | null;
    sectionNameRaw?: string | null;
    lecturerCodeRaw?: string | null;
    lecturerNameRaw?: string | null;
    roomCodeRaw?: string | null;
    dayOfWeek?: number | null;
    sessionOfDay?: string | null;
    plannedPeriods?: number | null;
    startDate?: string | null;
    endDate?: string | null;
    phaseType?: string;
  };
  issues: Array<{ code: string; severity: string; message: string }>;
}

interface ReconciliationIssueItem {
  id: string;
  issue_type: string;
  severity: string;
  source_sheet: string;
  source_row: number | null;
  message: string;
}

interface BatchDetailPayload {
  batch: BatchListItem;
  rows: {
    items: ImportRowItem[];
    total: number;
    page: number;
    page_size: number;
  };
  issues: ReconciliationIssueItem[];
}

const CLASSIFICATION_STYLES: Record<string, string> = {
  NEW: "bg-emerald-50 text-emerald-700 border-emerald-200",
  UPDATED: "bg-sky-50 text-sky-700 border-sky-200",
  UNCHANGED: "bg-slate-100 text-slate-600 border-slate-200",
  DUPLICATE: "bg-amber-50 text-amber-800 border-amber-200",
  CONFLICT: "bg-orange-50 text-[#F26722] border-orange-200",
  MISSING_REQUIRED_FIELD: "bg-red-50 text-red-700 border-red-200",
  UNRESOLVED_IDENTITY: "bg-amber-50 text-amber-800 border-amber-200",
  NOT_IN_NEW_FILE: "bg-purple-50 text-purple-700 border-purple-200",
};

export function ImportWizardTab() {
  const { user, semesters, selectedSemesterId } = useAuth();
  const queryClient = useQueryClient();

  const canView = user?.roles.some((r) =>
    ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF", "DEPT_HEAD", "AUDITOR"].includes(r)
  ) ?? false;
  const canWrite = user?.roles.some((r) =>
    ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF", "DEPT_HEAD"].includes(r)
  ) ?? false;

  const [targetSemesterId, setTargetSemesterId] = useState<string>(selectedSemesterId || "");
  const effectiveSemesterId = targetSemesterId || selectedSemesterId || semesters[0]?.id || "";
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [classificationFilter, setClassificationFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [actionNotice, setActionNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const historyQuery = useQuery({
    queryKey: ["import-batches", effectiveSemesterId],
    queryFn: () =>
      apiFetch<BatchListItem[]>(
        effectiveSemesterId ? `/imports?semester_id=${encodeURIComponent(effectiveSemesterId)}` : "/imports"
      ),
    enabled: canView,
    refetchInterval: 20_000,
  });

  const detailQuery = useQuery({
    queryKey: ["import-batch-detail", activeBatchId, classificationFilter, searchTerm, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: "25",
      });
      if (classificationFilter !== "ALL") qs.set("classification", classificationFilter);
      if (searchTerm.trim()) qs.set("q", searchTerm.trim());
      return apiFetch<BatchDetailPayload>(`/imports/${activeBatchId}?${qs.toString()}`);
    },
    enabled: canView && Boolean(activeBatchId),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("Vui lòng chọn file .xlsx.");
      if (!effectiveSemesterId) throw new Error("Vui lòng chọn học kỳ đích.");
      const fd = new FormData();
      fd.set("semester_id", effectiveSemesterId);
      fd.set("file", selectedFile);
      return apiFetch<{ id: string; file_name: string }>("/imports", {
        method: "POST",
        body: fd,
      });
    },
    onSuccess: (res) => {
      setActionNotice({ kind: "ok", text: `Đã tạo bản xem trước cho ${res.file_name}. Vui lòng kiểm tra trước khi duyệt.` });
      setActiveBatchId(res.id);
      setPage(1);
      setClassificationFilter("ALL");
      setSelectedFile(null);
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
    },
    onError: (err) => {
      setActionNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Upload thất bại.",
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (params: { batchId: string; previewVersion: number }) =>
      apiFetch<{ created_assignments: number; updated_assignments: number }>(
        `/imports/${params.batchId}/approve`,
        {
          method: "POST",
          body: JSON.stringify({ preview_version: params.previewVersion }),
        }
      ),
    onSuccess: (res) => {
      setActionNotice({
        kind: "ok",
        text: `Đã áp dụng thành công: tạo mới ${res.created_assignments}, cập nhật ${res.updated_assignments} phân công.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["import-batch-detail", activeBatchId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["weekly-schedule"] });
      void queryClient.invalidateQueries({ queryKey: ["faculty-directory"] });
      void queryClient.invalidateQueries({ queryKey: ["faculty-detail"] });
    },
    onError: (err) => {
      setActionNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Phê duyệt thất bại.",
      });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: async (batchId: string) =>
      apiFetch<{ reverted_count: number; preserved_manual_edits: number }>(
        `/imports/${batchId}/rollback`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setActionNotice({
        kind: "ok",
        text: `Đã rollback ${res.reverted_count} phân công (bảo toàn ${res.preserved_manual_edits} bản ghi chỉnh sửa thủ công).`,
      });
      void queryClient.invalidateQueries({ queryKey: ["import-batches"] });
      void queryClient.invalidateQueries({ queryKey: ["import-batch-detail", activeBatchId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["weekly-schedule"] });
      void queryClient.invalidateQueries({ queryKey: ["faculty-directory"] });
      void queryClient.invalidateQueries({ queryKey: ["faculty-detail"] });
    },
    onError: (err) => {
      setActionNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Rollback thất bại.",
      });
    },
  });

  const columns = useMemo<ColumnDef<ImportRowItem>[]>(
    () => [
      {
        id: "source",
        header: "Sheet / Dòng",
        cell: ({ row }) => (
          <div className="text-xs">
            <div className="font-mono font-semibold text-[#15243A]">
              {row.original.source_sheet} #{row.original.source_row}
            </div>
            {row.original.is_hidden ? (
              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                Dòng ẩn / lọc
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "classification",
        header: "Phân loại",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={CLASSIFICATION_STYLES[row.original.classification] ?? "bg-slate-50"}
          >
            {row.original.classification}
          </Badge>
        ),
      },
      {
        id: "course",
        header: "Học phần & Lớp",
        cell: ({ row }) => (
          <div className="max-w-xs text-xs">
            <div className="font-semibold text-[#15243A]">
              {row.original.normalized.courseCode ?? "—"} • {row.original.normalized.courseName ?? "—"}
            </div>
            <div className="truncate text-[#59697D]">
              {row.original.normalized.sectionNameRaw ?? "—"}
            </div>
          </div>
        ),
      },
      {
        id: "lecturer",
        header: "Giảng viên",
        cell: ({ row }) => (
          <div className="text-xs">
            <div className="font-medium text-[#15243A]">
              {row.original.normalized.lecturerNameRaw ?? "Chưa phân công"}
            </div>
            <div className="font-mono text-[#59697D]">
              Mã: {row.original.normalized.lecturerCodeRaw ?? "(Trống)"}
            </div>
          </div>
        ),
      },
      {
        id: "schedule",
        header: "Lịch & Tiết",
        cell: ({ row }) => (
          <div className="text-xs text-[#59697D]">
            <div>
              {row.original.normalized.dayOfWeek ? `Thứ ${row.original.normalized.dayOfWeek}` : "—"} •{" "}
              {row.original.normalized.sessionOfDay ?? "—"} • {row.original.normalized.roomCodeRaw ?? "—"}
            </div>
            <div className="font-mono text-[11px]">
              {row.original.normalized.plannedPeriods ?? "—"} tiết •{" "}
              {row.original.normalized.startDate ?? "?"} → {row.original.normalized.endDate ?? "?"}
            </div>
          </div>
        ),
      },
      {
        id: "issues",
        header: "Ghi chú / Cảnh báo",
        cell: ({ row }) =>
          row.original.issues.length === 0 ? (
            <span className="text-xs text-emerald-700">Hợp lệ</span>
          ) : (
            <div className="space-y-1">
              {row.original.issues.slice(0, 2).map((iss, idx) => (
                <div
                  key={`${row.original.id}-${idx}`}
                  className={`text-[11px] ${
                    iss.severity === "ERROR" ? "text-red-700" : "text-amber-800"
                  }`}
                >
                  [{iss.code}] {iss.message}
                </div>
              ))}
            </div>
          ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: detailQuery.data?.rows.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  if (!canView) {
    return (
      <ForbiddenState message="Vai trò hiện tại không có quyền xem hoặc thực hiện Import thời khóa biểu." />
    );
  }

  const batch = detailQuery.data?.batch;
  const totalPages = detailQuery.data
    ? Math.max(1, Math.ceil(detailQuery.data.rows.total / detailQuery.data.rows.page_size))
    : 1;

  return (
    <div className="space-y-6">
      {actionNotice ? (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            actionNotice.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {actionNotice.kind === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{actionNotice.text}</span>
        </div>
      ) : null}

      {/* Step 1: Upload & Target Semester */}
      <Card className="border-[#E2E8F0] bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-[#15243A]">
            <Upload className="h-4 w-4 text-[#F26722]" />
            <span>Bước 1 — Chọn học kỳ đích & Tải lên Workbook Thời khóa biểu (.xlsx)</span>
          </CardTitle>
          <CardDescription className="text-xs text-[#59697D]">
            Đọc đủ 47 cột theo header (gồm dòng ẩn &amp; AutoFilter), đối chiếu sheet phụ K20, tự động loại bỏ
            dữ liệu nhạy cảm (AD–AF) và không suy diễn M1 / giờ chuẩn.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!canWrite ? (
            <p className="text-xs text-[#59697D]">
              Tài khoản đang ở chế độ chỉ xem; chỉ TECH_ADMIN, FACULTY_LEAD, ACADEMIC_STAFF hoặc DEPT_HEAD mới có quyền tải file lên.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="import-semester" className="text-xs font-medium text-[#15243A]">
                  Học kỳ đích
                </label>
                <select
                  id="import-semester"
                  value={effectiveSemesterId}
                  onChange={(e) => setTargetSemesterId(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#E2E8F0] bg-white px-3 text-sm text-[#15243A]"
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academic_year_code} • {s.code} ({s.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="import-file" className="text-xs font-medium text-[#15243A]">
                  File TKB (.xlsx, tối đa 20 MB)
                </label>
                <Input
                  id="import-file"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
              </div>

              <div className="flex items-end">
                <Button
                  type="button"
                  disabled={!selectedFile || !effectiveSemesterId || uploadMutation.isPending}
                  onClick={() => uploadMutation.mutate()}
                  className="w-full bg-[#12365A] text-white hover:bg-[#0e2a47]"
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  {uploadMutation.isPending ? "Đang parse & đối chiếu..." : "Tải lên & Xem trước Diff"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 2 & 3: Preview & Approve */}
      {activeBatchId ? (
        detailQuery.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : detailQuery.isError ? (
          <ErrorState
            message={(detailQuery.error as Error).message}
            onRetry={() => detailQuery.refetch()}
          />
        ) : batch ? (
          <Card className="border-[#E2E8F0] bg-white">
            <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle className="text-base text-[#15243A]">
                  Bước 2 &amp; 3 — Xem trước &amp; Phê duyệt Batch: {batch.file_name}
                </CardTitle>
                <CardDescription className="font-mono text-xs text-[#59697D]">
                  SHA-256: {batch.file_hash.slice(0, 16)}… • Trạng thái: {batch.status} • v
                  {batch.preview_version} • Dòng ẩn đọc được: {batch.summary.hidden_tkb_rows}
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/api/v1/imports/${batch.id}/report`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#15243A] hover:bg-[#F6F8FB]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Xuất CSV đối chiếu
                </a>
                {canWrite && batch.status === "PREVIEW_READY" ? (
                  <Button
                    type="button"
                    disabled={approveMutation.isPending}
                    onClick={() =>
                      approveMutation.mutate({
                        batchId: batch.id,
                        previewVersion: batch.preview_version,
                      })
                    }
                    className="bg-[#F26722] text-white hover:bg-[#d95817]"
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    {approveMutation.isPending ? "Đang áp dụng..." : "Phê duyệt & Áp dụng (Apply)"}
                  </Button>
                ) : null}
                {canWrite && batch.status === "APPLIED" ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={rollbackMutation.isPending}
                    onClick={() => rollbackMutation.mutate(batch.id)}
                  >
                    <RotateCcw className="mr-1.5 h-4 w-4" />
                    {rollbackMutation.isPending ? "Đang rollback..." : "Rollback bù trừ"}
                  </Button>
                ) : null}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Summary Counters */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {[
                  ["Mới (NEW)", batch.summary.new_count],
                  ["Cập nhật", batch.summary.updated_count],
                  ["Không đổi", batch.summary.unchanged_count],
                  ["Chưa rõ mã GV", batch.summary.unresolved_identity_count],
                  ["Trùng lặp", batch.summary.duplicate_count],
                  ["Xung đột / Lỗi ngày", batch.summary.conflict_count],
                  ["Thiếu trường", batch.summary.missing_required_count],
                  ["Lệch sheet K20", batch.summary.k20_issue_count],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] px-3 py-2"
                  >
                    <div className="text-[11px] text-[#59697D]">{label}</div>
                    <div className="text-lg font-bold text-[#15243A]">{val}</div>
                  </div>
                ))}
              </div>

              {/* Filter Controls */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Lọc trạng thái dòng"
                    value={classificationFilter}
                    onChange={(e) => {
                      setClassificationFilter(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 rounded-md border border-[#E2E8F0] bg-white px-3 text-xs text-[#15243A]"
                  >
                    <option value="ALL">Tất cả phân loại</option>
                    <option value="NEW">NEW</option>
                    <option value="UPDATED">UPDATED</option>
                    <option value="UNCHANGED">UNCHANGED</option>
                    <option value="UNRESOLVED_IDENTITY">UNRESOLVED_IDENTITY</option>
                    <option value="DUPLICATE">DUPLICATE</option>
                    <option value="CONFLICT">CONFLICT</option>
                    <option value="MISSING_REQUIRED_FIELD">MISSING_REQUIRED_FIELD</option>
                    <option value="NOT_IN_NEW_FILE">NOT_IN_NEW_FILE</option>
                  </select>
                  <Input
                    type="search"
                    placeholder="Tìm mã môn, lớp, giảng viên..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 w-64 text-xs"
                  />
                </div>
                <div className="text-xs text-[#59697D]">
                  Hiển thị trang {page}/{totalPages} (tổng {detailQuery.data?.rows.total ?? 0} dòng)
                </div>
              </div>

              {/* Preview Table */}
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] text-[#59697D]">
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id}>
                        {hg.headers.map((header) => (
                          <th key={header.id} className="px-3 py-2.5 font-semibold">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {table.getRowModel().rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-[#59697D]">
                          Không có dòng nào phù hợp bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      table.getRowModel().rows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#F6F8FB]">
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-3 py-2.5 align-top">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 ? (
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Trang trước
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Trang sau
                  </Button>
                </div>
              ) : null}

              {/* Reconciliation Issues (K20 & Errors) */}
              {(detailQuery.data?.issues.length ?? 0) > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                  <div className="mb-2 text-xs font-semibold text-amber-900">
                    Vấn đề đối chiếu (K20 &amp; Kiểm tra dữ liệu — {detailQuery.data?.issues.length} mục đầu)
                  </div>
                  <ul className="max-h-44 space-y-1 overflow-y-auto text-xs text-amber-900">
                    {detailQuery.data?.issues.map((iss) => (
                      <li key={iss.id}>
                        <span className="font-mono font-semibold">
                          [{iss.issue_type}] {iss.source_sheet}
                          {iss.source_row ? `#${iss.source_row}` : ""}:
                        </span>{" "}
                        {iss.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null
      ) : null}

      {/* History List */}
      <Card className="border-[#E2E8F0] bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-[#15243A]">
            <History className="h-4 w-4 text-[#12365A]" />
            <span>Lịch sử Batch Import</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {historyQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : historyQuery.isError ? (
            <ErrorState
              message={(historyQuery.error as Error).message}
              onRetry={() => historyQuery.refetch()}
            />
          ) : !historyQuery.data || historyQuery.data.length === 0 ? (
            <EmptyState
              title="Chưa có batch import nào trong học kỳ này"
              description="Tải lên workbook .xlsx ở Bước 1 để tạo bản xem trước và kiểm chứng dữ liệu."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] text-[#59697D]">
                  <tr>
                    <th className="px-3 py-2.5">File</th>
                    <th className="px-3 py-2.5">Học kỳ</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                    <th className="px-3 py-2.5">Số dòng (Ẩn)</th>
                    <th className="px-3 py-2.5">Người tải</th>
                    <th className="px-3 py-2.5">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {historyQuery.data.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F6F8FB]">
                      <td className="px-3 py-2.5 font-medium text-[#15243A]">{b.file_name}</td>
                      <td className="px-3 py-2.5 text-[#59697D]">{b.semester_label}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline">{b.status}</Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {b.summary?.total_tkb_rows ?? 0} ({b.summary?.hidden_tkb_rows ?? 0})
                      </td>
                      <td className="px-3 py-2.5">{b.uploaded_by}</td>
                      <td className="px-3 py-2.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setActiveBatchId(b.id);
                            setPage(1);
                          }}
                        >
                          Xem chi tiết
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
