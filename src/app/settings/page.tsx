"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingSkeleton,
} from "@/components/StateViews";
import { ImportWizardTab } from "@/components/ImportWizardTab";
import { PolicySettingsTab } from "@/components/PolicySettingsTab";

interface AcademicWeek {
  id: string;
  week_no: number;
  start_date: string;
  end_date: string;
  label: string | null;
}

interface AuditItem {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  scope: string;
  request_id: string;
  occurred_at: string;
}

export default function SettingsPage() {
  const { user, selectedSemesterId, policyStatus } = useAuth();
  const [tab, setTab] = useState<"semesters" | "policies" | "import" | "audit">("semesters");

  const canAudit = user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD", "AUDITOR"].includes(r)) ?? false;

  const weeksQuery = useQuery({
    queryKey: ["semester-weeks", selectedSemesterId],
    queryFn: () => apiFetch<AcademicWeek[]>(`/semesters/${selectedSemesterId}/weeks`),
    enabled: Boolean(selectedSemesterId) && tab === "semesters",
  });

  const auditQuery = useQuery({
    queryKey: ["audit-logs"],
    queryFn: () => apiFetch<AuditItem[]>("/audit?limit=30"),
    enabled: tab === "audit" && canAudit,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Cài đặt & Nguồn dữ liệu</h1>
        <p className="text-sm text-[#59697D]">
          Quản trị học kỳ, tuần đào tạo, import ExcelJS TKB, chính sách D01–D14 và nhật ký kiểm toán.
        </p>
      </div>

      <div className="flex gap-3 rounded-t-xl border-b border-[#E2E8F0] bg-white px-4">
        <button
          type="button"
          onClick={() => setTab("semesters")}
          className={`border-b-2 px-2 py-3 text-sm font-medium ${
            tab === "semesters" ? "border-[#12365A] text-[#12365A]" : "border-transparent text-[#59697D]"
          }`}
        >
          Học kỳ & Tuần đào tạo
        </button>
        <button
          type="button"
          onClick={() => setTab("policies")}
          className={`border-b-2 px-2 py-3 text-sm font-medium ${
            tab === "policies" ? "border-[#12365A] text-[#12365A]" : "border-transparent text-[#59697D]"
          }`}
        >
          Quy định giờ giảng
        </button>
        <button
          type="button"
          onClick={() => setTab("import")}
          className={`border-b-2 px-2 py-3 text-sm font-medium ${
            tab === "import" ? "border-[#12365A] text-[#12365A]" : "border-transparent text-[#59697D]"
          }`}
        >
          Nhập thời khóa biểu
        </button>
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={`border-b-2 px-2 py-3 text-sm font-medium ${
            tab === "audit" ? "border-[#12365A] text-[#12365A]" : "border-transparent text-[#59697D]"
          }`}
        >
          Nhật ký Audit
        </button>
      </div>

      {tab === "semesters" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-base font-semibold text-[#15243A]">Trạng thái quyết định nghiệp vụ (D01–D10)</h2>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(policyStatus).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2 text-xs">
                  <span className="font-medium text-[#15243A]">{k}</span>
                  <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-[#92400E]">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {weeksQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : weeksQuery.isError ? (
            <ErrorState message={(weeksQuery.error as Error).message} onRetry={() => weeksQuery.refetch()} />
          ) : !weeksQuery.data || weeksQuery.data.length === 0 ? (
            <EmptyState
              title="Chưa cấu hình tuần đào tạo cho học kỳ này"
              description="Chọn học kỳ HK2 (2026-2027) để xem 12 tuần synthetic 18–29."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] text-xs font-semibold text-[#59697D]">
                  <tr>
                    <th className="px-4 py-3">Tuần</th>
                    <th className="px-4 py-3">Ngày bắt đầu</th>
                    <th className="px-4 py-3">Ngày kết thúc</th>
                    <th className="px-4 py-3">Nhãn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {weeksQuery.data.map((w) => (
                    <tr key={w.id}>
                      <td className="px-4 py-2.5 font-medium">Tuần {w.week_no}</td>
                      <td className="px-4 py-2.5">{w.start_date}</td>
                      <td className="px-4 py-2.5">{w.end_date}</td>
                      <td className="px-4 py-2.5 text-[#59697D]">{w.label ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === "policies" ? <PolicySettingsTab /> : null}

      {tab === "import" ? <ImportWizardTab /> : null}

      {tab === "audit" ? (
        !canAudit ? (
          <ForbiddenState message="Chỉ TECH_ADMIN, FACULTY_LEAD hoặc AUDITOR mới có quyền xem nhật ký audit." />
        ) : auditQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : auditQuery.isError ? (
          <ErrorState message={(auditQuery.error as Error).message} onRetry={() => auditQuery.refetch()} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                <tr>
                  <th className="px-4 py-3">Thời điểm (UTC)</th>
                  <th className="px-4 py-3">Hành động</th>
                  <th className="px-4 py-3">Đối tượng</th>
                  <th className="px-4 py-3">Phạm vi</th>
                  <th className="px-4 py-3">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(auditQuery.data ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5 font-mono">{item.occurred_at}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#15243A]">{item.action}</td>
                    <td className="px-4 py-2.5">
                      {item.entity_type}:{item.entity_id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-2.5">{item.scope}</td>
                    <td className="px-4 py-2.5 font-mono text-[#59697D]">{item.request_id.slice(0, 12)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </div>
  );
}
