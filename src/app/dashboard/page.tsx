"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, CheckCircle2, Clock3, Users } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EmptyState, ErrorState, LoadingSkeleton, PolicyPendingNotice } from "@/components/StateViews";

interface FacultyListResponse {
  items: {
    id: string;
    m1_status: string;
  }[];
  total: number;
}

export default function DashboardPage() {
  const { selectedSemesterId, semesters } = useAuth();
  const activeSemester = semesters.find((s) => s.id === selectedSemesterId);

  const facultyQuery = useQuery({
    queryKey: ["dashboard-faculty-summary", selectedSemesterId],
    queryFn: () =>
      apiFetch<FacultyListResponse>(
        `/faculty?page=1&page_size=100${selectedSemesterId ? `&semester_id=${selectedSemesterId}` : ""}`
      ),
    enabled: Boolean(selectedSemesterId),
  });

  const m1VerifiedCount =
    facultyQuery.data?.items.filter((f) => f.m1_status === "VERIFIED_M1").length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#15243A]">Tổng quan điều hành khoa</h1>
          <p className="text-sm text-[#59697D]">
            {activeSemester
              ? `${activeSemester.name} (${activeSemester.start_date} → ${activeSemester.end_date})`
              : "Chưa chọn học kỳ"}
          </p>
        </div>
        <Link
          href="/faculty"
          className="inline-flex items-center gap-2 rounded-lg bg-[#12365A] px-4 py-2 text-sm font-medium text-white hover:bg-[#0e2a47]"
        >
          <span>Mở danh mục giảng viên</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {facultyQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : facultyQuery.isError ? (
        <ErrorState message={(facultyQuery.error as Error).message} onRetry={() => facultyQuery.refetch()} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            href="/faculty"
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
              <span>Giảng viên trong phạm vi</span>
              <Users className="h-4 w-4 text-[#12365A]" />
            </div>
            <div className="mt-2 text-3xl font-bold text-[#15243A]">{facultyQuery.data?.total ?? 0}</div>
            <div className="mt-1 text-xs text-[#59697D]">Dữ liệu synthetic staging</div>
          </Link>

          <Link
            href="/faculty?m1_status=VERIFIED_M1"
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
              <span>M1 đã xác minh</span>
              <CheckCircle2 className="h-4 w-4 text-[#166534]" />
            </div>
            <div className="mt-2 text-3xl font-bold text-[#15243A]">
              {m1VerifiedCount} / {facultyQuery.data?.total ?? 0}
            </div>
            <div className="mt-1 text-xs text-[#92400E]">Chính sách D04 chưa chốt đầy đủ</div>
          </Link>

          <Link
            href="/schedule"
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
              <span>Số tiết kế hoạch tuần</span>
              <CalendarClock className="h-4 w-4 text-[#1D4ED8]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-[#59697D]">Chưa có dữ liệu</div>
            <div className="mt-1 text-xs text-[#59697D]">Chờ import TKB ExcelJS (Stage 2)</div>
          </Link>

          <Link
            href="/workload"
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 transition hover:border-[#12365A]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#59697D]">
              <span>Việc cần xử lý / Định mức</span>
              <Clock3 className="h-4 w-4 text-[#C2410C]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-[#59697D]">Chưa thiết lập</div>
            <div className="mt-1 text-xs text-[#59697D]">Chờ policy D05 (Stage 4)</div>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <EmptyState
            title="Công việc cần xử lý (Action Queue)"
            description="Sẽ hiển thị xung đột lịch, cảnh báo vượt định mức, batch import chờ duyệt và đánh giá quá hạn sau khi kích hoạt Stage 2–5."
          />
        </div>
        <div className="lg:col-span-5">
          <EmptyState
            title="Lịch hôm nay"
            description="Chưa có dữ liệu TKB được import cho học kỳ này. Trạng thái mặc định là chưa có bản ghi (không suy đoán rảnh)."
          />
        </div>
      </div>

      <PolicyPendingNotice
        decisionIds={["D01", "D02", "D04", "D05"]}
        title="Trạng thái Stage 1 (V1.1 Lean Foundation)"
        description="Hệ thống đang kết nối PostgreSQL qua Prisma + Next.js API Route Handlers với dữ liệu synthetic. Các số liệu TKB, giờ chuẩn và định mức giữ trạng thái null/Chưa thiết lập cho đến khi import TKB và phê duyệt chính sách."
      />
    </div>
  );
}
