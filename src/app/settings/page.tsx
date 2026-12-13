"use client";

import React, { useEffect, useState } from "react";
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
import { DataQualityTab } from "@/components/DataQualityTab";
import { DocumentUpdateTab } from "@/components/DocumentUpdateTab";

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
  actor_name?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  scope: string;
  request_id: string;
  occurred_at: string;
}

export default function SettingsPage() {
  const { user, selectedSemesterId, policyStatus } = useAuth();
  const [tab, setTab] = useState<"semesters" | "policies" | "import" | "documents" | "quality" | "audit">("semesters");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search).get("tab");
    if (p === "documents" || p === "policies" || p === "import" || p === "quality" || p === "audit") {
      setTab(p);
    }
  }, []);
  const [auditActionFilter, setAuditActionFilter] = useState("");
  const [auditEntityFilter, setAuditEntityFilter] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");

  const canAudit = user?.roles.some((r) => ["TECH_ADMIN", "FACULTY_LEAD", "AUDITOR"].includes(r)) ?? false;

  const weeksQuery = useQuery({
    queryKey: ["semester-weeks", selectedSemesterId],
    queryFn: () => apiFetch<AcademicWeek[]>(`/semesters/${selectedSemesterId}/weeks`),
    enabled: Boolean(selectedSemesterId) && tab === "semesters",
  });

  const auditQuery = useQuery({
    queryKey: ["audit-logs", auditActionFilter, auditEntityFilter, auditSearch, auditFrom, auditTo],
    queryFn: () => {
      const sp = new URLSearchParams({ limit: "60" });
      if (auditActionFilter.trim()) sp.set("action", auditActionFilter.trim());
      if (auditEntityFilter.trim()) sp.set("entity_type", auditEntityFilter.trim());
      if (auditSearch.trim()) sp.set("q", auditSearch.trim());
      if (auditFrom) sp.set("from", auditFrom);
      if (auditTo) sp.set("to", auditTo);
      return apiFetch<AuditItem[]>(`/audit?${sp.toString()}`);
    },
    enabled: tab === "audit" && canAudit,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Cài đặt &amp; Nguồn dữ liệu</h1>
        <p className="mt-0.5 text-sm text-[#475569]">
          Quản trị học kỳ, tuần đào tạo, import Excel TKB, quy định giờ giảng và nhật ký kiểm toán.
        </p>
      </div>

      <div className="flex gap-3 overflow-x-auto whitespace-nowrap rounded-t-xl border-b border-[#E2E8F0] bg-white px-4 shadow-2xs">
        <button
          type="button"
          onClick={() => setTab("semesters")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "semesters" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Học kỳ & Tuần đào tạo
        </button>
        <button
          type="button"
          onClick={() => setTab("policies")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "policies" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Quy định giờ giảng
        </button>
        <button
          type="button"
          onClick={() => setTab("import")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "import" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Nhập thời khóa biểu
        </button>
        <button
          type="button"
          onClick={() => setTab("documents")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "documents" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Cập nhật tài liệu CNTT
        </button>
        <button
          type="button"
          onClick={() => setTab("quality")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "quality" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Chất lượng dữ liệu
        </button>
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={`shrink-0 border-b-2 px-2 py-3 text-sm font-medium transition ${
            tab === "audit" ? "border-[#0F2D4E] font-semibold text-[#0F2D4E]" : "border-transparent text-[#64748B] hover:text-[#0F172A]"
          }`}
        >
          Nhật ký Audit
        </button>
      </div>

      {tab === "semesters" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs">
            <h2 className="text-base font-semibold text-[#0F172A]">Trạng thái quyết định nghiệp vụ (D01–D10)</h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(policyStatus).map(([k, v]) => {
                const statusMap: Record<string, { label: string; active: boolean }> = {
                  APPROVED: { label: "Đã phê duyệt", active: true },
                  CONFIGURED: { label: "Đã cấu hình", active: true },
                  STANDARD_DNU: { label: "Chuẩn DNU", active: true },
                  OPEN: { label: "Đang mở", active: true },
                  PROVISIONAL: { label: "Tạm thời", active: false },
                  DISABLED: { label: "Chưa kích hoạt", active: false },
                };
                const mapped = statusMap[v] ?? { label: "Chờ cấu hình", active: false };
                return (
                  <div key={k} className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
                    <span className="font-medium text-[#0F172A]">{k}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${
                        mapped.active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-[#92400E]"
                      }`}
                    >
                      {mapped.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {weeksQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : weeksQuery.isError ? (
            <ErrorState message={(weeksQuery.error as Error).message} onRetry={() => weeksQuery.refetch()} />
          ) : !weeksQuery.data || weeksQuery.data.length === 0 ? (
            <EmptyState
              title="Chưa cấu hình tuần đào tạo cho học kỳ này"
              description="Chọn học kỳ HK2 (2026–2027) để xem đầy đủ các tuần đào tạo (Tuần 18–34)."
            />
          ) : (
            <div className="max-h-[60vh] overflow-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#475569] shadow-[inset_0_-1px_0_#E2E8F0]">
                  <tr>
                    <th className="px-4 py-3">Tuần</th>
                    <th className="px-4 py-3">Ngày bắt đầu</th>
                    <th className="px-4 py-3">Ngày kết thúc</th>
                    <th className="px-4 py-3">Nhãn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                  {weeksQuery.data.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-[#0F2D4E]">Tuần {w.week_no}</td>
                      <td className="px-4 py-2.5 text-[#0F172A]">{w.start_date}</td>
                      <td className="px-4 py-2.5 text-[#0F172A]">{w.end_date}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{w.label ?? "—"}</td>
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

      {tab === "documents" ? <DocumentUpdateTab /> : null}

      {tab === "quality" ? <DataQualityTab /> : null}

      {tab === "audit" ? (
        !canAudit ? (
          <ForbiddenState message="Chỉ TECH_ADMIN, FACULTY_LEAD hoặc AUDITOR mới có quyền xem nhật ký audit." />
        ) : auditQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : auditQuery.isError ? (
          <ErrorState message={(auditQuery.error as Error).message} onRetry={() => auditQuery.refetch()} />
        ) : (
          <div className="space-y-3">
            <div className="grid gap-2 rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Tìm từ khóa / Request ID / Entity ID..."
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
              />
              <input
                type="text"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                placeholder="Lọc Action (VD: REPORT_EXPORTED)"
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
              />
              <input
                type="text"
                value={auditEntityFilter}
                onChange={(e) => setAuditEntityFilter(e.target.value)}
                placeholder="Entity type (VD: REPORT)"
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
              />
              <input
                type="date"
                aria-label="Từ ngày"
                value={auditFrom}
                onChange={(e) => setAuditFrom(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
              />
              <input
                type="date"
                aria-label="Đến ngày"
                value={auditTo}
                onChange={(e) => setAuditTo(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] px-2.5 py-1.5"
              />
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                  <tr>
                    <th className="px-4 py-3">Thời điểm (UTC)</th>
                    <th className="px-4 py-3">Tác nhân</th>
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
                      <td className="px-4 py-2.5 text-[#59697D]">
                        {item.actor_name ?? item.actor_id?.slice(0, 8) ?? "SYSTEM"}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-[#15243A]">{item.action}</td>
                      <td className="px-4 py-2.5">
                        {item.entity_type}:{item.entity_id.slice(0, 12)}
                      </td>
                      <td className="px-4 py-2.5">{item.scope}</td>
                      <td className="px-4 py-2.5 font-mono text-[#59697D]">{item.request_id.slice(0, 12)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : null}
    </div>
  );
}
