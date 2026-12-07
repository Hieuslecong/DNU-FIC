"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PolicyPendingNotice,
  StatusChip,
} from "@/components/StateViews";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface FacultyProfileResponse {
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
  fte: string | null;
  semester_id: string | null;
  assigned_periods: number | null;
  confirmed_periods: number | null;
  standard_hours_actual: string | null;
  standard_hours_forecast: string | null;
  target_hours: string | null;
  delta_hours: string | null;
  workload_status: string;
  reason_codes: string[];
  today_schedule_state: string;
  next_session_state: string;
  survey_state: string;
  evaluation_state: string;
  is_synthetic: boolean;
  version: number;
  as_of: string;
}

const PROFILE_TABS = [
  { key: "overview", label: "Tổng quan" },
  { key: "schedule", label: "Lịch & Công tác" },
  { key: "workload", label: "Giờ giảng" },
  { key: "survey", label: "Khảo sát" },
  { key: "evaluation", label: "Đánh giá & Nhận xét" },
] as const;

export default function FacultyProfilePage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <FacultyProfileContent />
    </Suspense>
  );
}

function FacultyProfileContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedSemesterId } = useAuth();

  const activeTab = searchParams.get("tab") ?? "overview";

  const query = useQuery({
    queryKey: ["faculty-profile", params.id, selectedSemesterId],
    queryFn: () => {
      const qs = selectedSemesterId ? `?semester_id=${selectedSemesterId}` : "";
      return apiFetch<FacultyProfileResponse>(`/faculty/${params.id}${qs}`);
    },
  });

  if (query.isLoading) return <LoadingSkeleton rows={6} />;
  if (query.isError) return <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} />;

  const profile = query.data!;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/faculty"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#15243A] hover:bg-[#F6F8FB]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Danh mục giảng viên</span>
        </Link>
      </div>

      <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#12365A] text-lg font-bold text-white">
              {profile.full_name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#15243A]">{profile.full_name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#59697D]">
                <span>Mã: {profile.employee_code ?? "Chưa có mã"}</span>
                <span>•</span>
                <span>{profile.department_name ?? "Chưa gán khoa"}</span>
                {profile.unit_name ? (
                  <>
                    <span>•</span>
                    <span>{profile.unit_name}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={profile.m1_status} />
            <StatusChip status={profile.verified_status} />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#E2E8F0] pt-4 md:grid-cols-4">
          <div>
            <div className="text-xs text-[#59697D]">Tiết phân công</div>
            <div className="mt-1 text-lg font-semibold text-[#15243A]">
              {profile.assigned_periods ?? "Chưa có dữ liệu"}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#59697D]">Giờ chuẩn đã xác nhận</div>
            <div className="mt-1 text-lg font-semibold text-[#15243A]">
              {profile.standard_hours_actual ?? "Chưa có dữ liệu"}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#59697D]">Dự kiến / Định mức</div>
            <div className="mt-1 text-lg font-semibold text-[#15243A]">
              {profile.target_hours ?? "Chưa thiết lập"}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#59697D]">Lớp học phần</div>
            <div className="mt-1 text-lg font-semibold text-[#15243A]">Chưa import TKB</div>
          </div>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => router.replace(`/faculty/${profile.id}?tab=${String(val)}`)}
        className="space-y-4"
      >
        <TabsList variant="line" className="w-full justify-start rounded-xl border border-[#E2E8F0] bg-white px-4 py-1">
          {PROFILE_TABS.map((tab) => (
            <TabsTrigger key={tab.key} value={tab.key} className="px-3 py-2 text-sm">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="text-base font-semibold text-[#15243A]">Thông tin nhân sự & Định danh</h2>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#59697D]">Học hàm / Học vị</dt>
                  <dd className="font-medium text-[#15243A]">{profile.degree ?? "Chưa có dữ liệu"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#59697D]">Chuyên môn</dt>
                  <dd className="font-medium text-[#15243A]">{profile.specialization ?? "Chưa có dữ liệu"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#59697D]">CH/TG nguồn</dt>
                  <dd className="font-medium text-[#15243A]">{profile.source_employment_raw ?? "Chưa có dữ liệu"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#59697D]">FTE</dt>
                  <dd className="font-medium text-[#15243A]">{profile.fte ?? "Chưa thiết lập"}</dd>
                </div>
              </dl>
            </div>
            <EmptyState
              title="Lịch hôm nay & Buổi tiếp theo"
              description="Trạng thái: NO_RECORD_UNKNOWN. Sẽ cập nhật khi hoàn thành Stage 2/3 import TKB."
            />
          </div>
        </TabsContent>

        <TabsContent value="schedule">
          <EmptyState
            title="Lịch giảng dạy & Lịch công tác"
            description="Tuần giảng dạy và lịch công tác sẽ hiển thị ở Stage 3. Ô trống không mặc định là rảnh."
          />
        </TabsContent>

        <TabsContent value="workload">
          <PolicyPendingNotice
            decisionIds={["D05", "D06"]}
            title="Giờ giảng & Định mức chưa thiết lập"
            description={`Mã lý do hiện tại: ${profile.reason_codes.join(", ")}. Không hiển thị 0 giả cho giờ chuẩn thực hiện hoặc định mức.`}
          />
        </TabsContent>

        <TabsContent value="survey">
          <PolicyPendingNotice
            decisionIds={["D09"]}
            title="Khảo sát ý kiến người học đang tắt"
            description="Chỉ hiển thị kết quả tổng hợp khi mẫu khảo sát, điều kiện hợp lệ và ngưỡng ẩn danh nhóm nhỏ (D09) được phê duyệt (Stage 7)."
          />
        </TabsContent>

        <TabsContent value="evaluation">
          <PolicyPendingNotice
            decisionIds={["D10"]}
            title="Đánh giá & Nhận xét theo kỳ"
            description="Quy trình tự đánh giá, nhận xét bộ môn/lãnh đạo và chốt bản chính thức theo phiên bản sẽ kích hoạt ở Stage 7."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
