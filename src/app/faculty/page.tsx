"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ExternalLink, Search } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, StatusChip } from "@/components/StateViews";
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
  department_code: string | null;
  department_name: string | null;
  unit_name: string | null;
  verified_status: string;
  m1_status: string;
  source_employment_raw: string | null;
  assigned_periods: number | null;
  standard_hours_forecast: string | null;
  target_hours: string | null;
  delta_hours: string | null;
  workload_status: string;
  is_synthetic: boolean;
}

interface FacultyListResponse {
  items: FacultyItem[];
  total: number;
  page: number;
  page_size: number;
  as_of: string;
}

const FILTER_CHIPS = [
  { value: "", label: "Tất cả" },
  { value: "VERIFIED_M1", label: "M1 đã xác minh" },
  { value: "OTHER_PERMANENT", label: "Cơ hữu khác" },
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
  const { selectedSemesterId } = useAuth();

  const [m1Filter, setM1Filter] = useState(initialM1);
  const [searchInput, setSearchInput] = useState("");
  const [selectedFaculty, setSelectedFaculty] = useState<FacultyItem | null>(null);

  const query = useQuery({
    queryKey: ["faculty-directory", selectedSemesterId, m1Filter, searchInput],
    queryFn: () => {
      const params = new URLSearchParams({ page: "1", page_size: "50" });
      if (selectedSemesterId) params.set("semester_id", selectedSemesterId);
      if (m1Filter) params.set("m1_status", m1Filter);
      if (searchInput.trim()) params.set("q", searchInput.trim());
      return apiFetch<FacultyListResponse>(`/faculty?${params.toString()}`);
    },
  });

  const columns = useMemo<ColumnDef<FacultyItem>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "Giảng viên & Mã",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="font-semibold text-[#15243A]">{item.full_name}</div>
              <div className="text-xs text-[#59697D]">
                Mã: {item.employee_code ?? "Chưa có mã (Hàng chờ)"}
                {item.degree ? ` • ${item.degree}` : ""}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "department_name",
        header: "Khoa / Bộ môn",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <div className="text-[#15243A]">{item.department_name ?? "Chưa gán"}</div>
              <div className="text-xs text-[#59697D]">{item.unit_name ?? "—"}</div>
            </div>
          );
        },
      },
      {
        accessorKey: "m1_status",
        header: "Nhóm nhân sự kỳ",
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div>
              <StatusChip status={item.m1_status} />
              {item.source_employment_raw ? (
                <div className="mt-1 text-xs text-[#59697D]">Nguồn TKB: {item.source_employment_raw}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: "assigned_periods",
        header: "Tiết phân công",
        cell: ({ row }) => (
          <span className="text-[#59697D]">
            {row.original.assigned_periods !== null ? `${row.original.assigned_periods} tiết` : "Chưa có dữ liệu"}
          </span>
        ),
      },
      {
        accessorKey: "target_hours",
        header: "Định mức / Dự kiến",
        cell: ({ row }) => (
          <span className="text-[#59697D]">
            {row.original.target_hours !== null
              ? `${row.original.standard_hours_forecast ?? "—"} / ${row.original.target_hours}`
              : "Chưa thiết lập"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">Hành động</div>,
        cell: ({ row }) => (
          <div className="text-right" onClick={(e) => e.stopPropagation()}>
            <Link
              href={`/faculty/${row.original.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#12365A] hover:bg-[#F6F8FB]"
            >
              <span>Hồ sơ 5 tab</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Danh mục giảng viên</h1>
        <p className="text-sm text-[#59697D]">
          Tìm kiếm có/không dấu, phân biệt mã định danh khi trùng tên, lọc nhóm M1 đã xác minh.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#59697D]" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên hoặc mã giảng viên..."
            className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] py-2 pl-9 pr-3 text-sm focus:border-[#12365A] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_CHIPS.map((chip) => {
            const active = m1Filter === chip.value;
            return (
              <button
                key={chip.value || "ALL"}
                type="button"
                onClick={() => setM1Filter(chip.value)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#12365A] bg-[#12365A] text-white"
                    : "border-[#E2E8F0] bg-white text-[#59697D] hover:bg-[#F6F8FB]"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {query.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : query.isError ? (
        <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />
      ) : !query.data || query.data.items.length === 0 ? (
        <EmptyState
          title="Không tìm thấy giảng viên phù hợp"
          description="Thử tìm kiếm không dấu hoặc xóa bộ lọc M1 hiện tại."
          action={
            <button
              type="button"
              onClick={() => {
                setM1Filter("");
                setSearchInput("");
              }}
              className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#15243A] hover:bg-[#F6F8FB]"
            >
              Xóa bộ lọc
            </button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
          <Table>
            <TableHeader className="bg-[#F6F8FB]">
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => (
                    <TableHead key={header.id} className="text-xs font-semibold text-[#59697D]">
                      {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  onClick={() => setSelectedFaculty(row.original)}
                  className="cursor-pointer hover:bg-[#F6F8FB]"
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
      )}

      <Sheet open={Boolean(selectedFaculty)} onOpenChange={(open) => !open && setSelectedFaculty(null)}>
        <SheetContent side="right">
          {selectedFaculty ? (
            <>
              <SheetHeader className="border-b border-[#E2E8F0] pb-4">
                <SheetTitle>{selectedFaculty.full_name}</SheetTitle>
                <SheetDescription>
                  Mã: {selectedFaculty.employee_code ?? "Chưa xác minh"} •{" "}
                  {selectedFaculty.department_name ?? "Chưa gán khoa"}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 space-y-4 text-sm">
                <div>
                  <div className="text-xs font-medium text-[#59697D]">Nhóm nhân sự theo kỳ</div>
                  <div className="mt-1">
                    <StatusChip status={selectedFaculty.m1_status} />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-[#59697D]">Chuyên môn</div>
                  <div className="mt-1 text-[#15243A]">{selectedFaculty.specialization ?? "Chưa có dữ liệu"}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-[#59697D]">Lịch hôm nay & Tiếp theo</div>
                  <div className="mt-1 rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-3 text-xs text-[#59697D]">
                    Chưa có dữ liệu TKB cho học kỳ này (Stage 2/3).
                  </div>
                </div>
              </div>

              <SheetFooter className="border-t border-[#E2E8F0]">
                <Link
                  href={`/faculty/${selectedFaculty.id}`}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#12365A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0e2a47]"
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
