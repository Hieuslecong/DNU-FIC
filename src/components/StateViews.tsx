"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth-context";

const TONE_CLASSES: Record<string, string> = {
  VERIFIED_M1: "bg-emerald-50 text-[#166534] border-emerald-200",
  OTHER_CORE: "bg-blue-50 text-[#1D4ED8] border-blue-200",
  OTHER_PERMANENT: "bg-blue-50 text-[#1D4ED8] border-blue-200",
  VISITING: "bg-amber-50 text-[#92400E] border-amber-200",
  UNKNOWN: "bg-slate-100 text-[#59697D] border-slate-300",
  UNVERIFIED: "bg-slate-100 text-[#59697D] border-slate-300",
  PROVISIONAL: "bg-amber-50 text-[#92400E] border-amber-200",
  DRAFT: "bg-amber-50 text-[#92400E] border-amber-200",
  APPROVED: "bg-emerald-50 text-[#166534] border-emerald-200",
  SUPERSEDED: "bg-slate-100 text-[#59697D] border-slate-300",
  ARCHIVED: "bg-slate-100 text-[#59697D] border-slate-300",
  ON_TARGET: "bg-emerald-50 text-[#166534] border-emerald-200",
  UNDER_TARGET: "bg-amber-50 text-[#92400E] border-amber-200",
  OVER_TARGET: "bg-blue-50 text-[#1D4ED8] border-blue-200",
  OVER_MAX_LIMIT: "bg-red-50 text-[#B91C1C] border-red-200",
  POLICY_NOT_CONFIGURED: "bg-slate-100 text-[#59697D] border-slate-300",
  INCOMPLETE_DATA: "bg-amber-50 text-[#92400E] border-amber-200",
  CONFIRMED: "bg-emerald-50 text-[#166534] border-emerald-200",
  PENDING_CONFIRMATION: "bg-slate-100 text-[#59697D] border-slate-300",
  DISPUTED: "bg-red-50 text-[#B91C1C] border-red-200",
  CANCELLED: "bg-slate-100 text-[#59697D] border-slate-300",
  OPEN: "bg-blue-50 text-[#1D4ED8] border-blue-200",
  UNDER_REVIEW: "bg-indigo-50 text-indigo-700 border-indigo-200",
  FINALIZED: "bg-emerald-50 text-[#166534] border-emerald-200",
  SUBMITTED: "bg-blue-50 text-[#1D4ED8] border-blue-200",
  REVISION_REQUESTED: "bg-amber-50 text-[#92400E] border-amber-200",
  REJECTED: "bg-red-50 text-[#B91C1C] border-red-200",
  CLOSED: "bg-slate-100 text-[#59697D] border-slate-300",
  PUBLISHED: "bg-emerald-50 text-[#166534] border-emerald-200",
  WITHHELD_SMALL_SAMPLE: "bg-amber-50 text-[#92400E] border-amber-200",
  CRITERIA_CONFIGURED_PENDING_SCORING: "bg-blue-50 text-[#1D4ED8] border-blue-200",
};

const LABELS: Record<string, string> = {
  VERIFIED_M1: "M1 đã xác minh",
  OTHER_CORE: "Cơ hữu khác",
  OTHER_PERMANENT: "Cơ hữu khác",
  VISITING: "Thỉnh giảng",
  UNKNOWN: "Chưa xác minh",
  UNVERIFIED: "Chưa định danh",
  PROVISIONAL: "Tạm thời (chưa chốt D01)",
  DRAFT: "Bản nháp (DRAFT)",
  APPROVED: "Đã phê duyệt",
  SUPERSEDED: "Đã thay thế",
  ARCHIVED: "Lưu trữ",
  ON_TARGET: "Đạt định mức",
  UNDER_TARGET: "Chưa đủ định mức",
  OVER_TARGET: "Vượt định mức",
  OVER_MAX_LIMIT: "Vượt trần tối đa",
  POLICY_NOT_CONFIGURED: "Chưa cấu hình QĐ",
  INCOMPLETE_DATA: "Thiếu dữ liệu",
  CONFIRMED: "Đã xác nhận",
  PENDING_CONFIRMATION: "Chờ xác nhận",
  DISPUTED: "Đang tranh chấp",
  CANCELLED: "Đã hủy",
  OPEN: "Đang mở",
  UNDER_REVIEW: "Đang xem xét",
  FINALIZED: "Đã hoàn thành",
  SUBMITTED: "Chờ nhận xét / duyệt",
  REVISION_REQUESTED: "Cần bổ sung",
  REJECTED: "Từ chối",
  CLOSED: "Đã đóng",
  PUBLISHED: "Đủ mẫu công bố",
  WITHHELD_SMALL_SAMPLE: "Ẩn do thiếu mẫu",
  CRITERIA_CONFIGURED_PENDING_SCORING: "Đã cấu hình tiêu chí",
};

const EXPLICIT_TONES: Record<"success" | "warning" | "danger" | "info" | "neutral", string> = {
  success: "bg-emerald-50 text-[#166534] border-emerald-200",
  warning: "bg-amber-50 text-[#92400E] border-amber-200",
  danger: "bg-red-50 text-[#B91C1C] border-red-200",
  info: "bg-blue-50 text-[#12365A] border-blue-200",
  neutral: "bg-slate-100 text-[#59697D] border-slate-300",
};

export function StatusChip({
  status,
  label,
  tone,
}: {
  status?: string;
  label?: string;
  tone?: "success" | "warning" | "danger" | "info" | "neutral";
}) {
  const cls = tone
    ? EXPLICIT_TONES[tone]
    : (status ? TONE_CLASSES[status] : undefined) ?? "bg-slate-100 text-[#59697D] border-slate-300";
  const text = label ?? (status ? LABELS[status] ?? status : "");
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {text}
    </span>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: rows }).map((_, idx) => (
        <Skeleton key={idx} className="h-12 w-full rounded-lg border border-[#E2E8F0] bg-white" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white p-8 text-center">
      <p className="text-base font-semibold text-[#15243A]">{title}</p>
      <p className="mx-auto mt-1 max-w-lg text-sm text-[#59697D]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-[#B91C1C]">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">Không thể tải dữ liệu</p>
          <p className="text-sm">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-red-100"
        >
          Thử lại
        </button>
      ) : null}
    </div>
  );
}

export function ForbiddenState({ message = "Bạn không có quyền truy cập khu vực này." }: { message?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-6 text-[#92400E]">
      <Lock className="h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">Giới hạn phân quyền</p>
        <p className="text-sm">{message}</p>
      </div>
    </div>
  );
}

const ACTIVE_POLICY_STATES = new Set(["APPROVED", "CONFIGURED", "STANDARD_DNU", "OPEN"]);

function isDecisionActive(policyStatus: Record<string, string>, decisionId: string): boolean {
  const entry = Object.entries(policyStatus).find(([k]) => k === decisionId || k.startsWith(`${decisionId}_`));
  return entry ? ACTIVE_POLICY_STATES.has(entry[1]) : false;
}

export function PolicyPendingNotice({
  decisionIds,
  title,
  description,
}: {
  decisionIds: string[];
  title: string;
  description: string;
}) {
  const { policyStatus } = useAuth();
  const allActive = decisionIds.length > 0 && decisionIds.every((id) => isDecisionActive(policyStatus, id));

  return (
    <div
      className={`rounded-xl border bg-white p-5 ${
        allActive ? "border-emerald-200 bg-emerald-50/30" : "border-[#E2E8F0]"
      }`}
    >
      <div className="flex items-start gap-3">
        {allActive ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        ) : (
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#92400E]" />
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#15243A]">{title}</h3>
            {decisionIds.map((id) => {
              const active = isDecisionActive(policyStatus, id);
              return (
                <span
                  key={id}
                  className={`rounded border px-2 py-0.5 text-xs font-medium ${
                    active
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-[#92400E]"
                  }`}
                >
                  {active ? `Đã áp dụng ${id}` : `Chờ phê duyệt ${id}`}
                </span>
              );
            })}
          </div>
          <p className="mt-1 text-sm text-[#59697D]">{description}</p>
        </div>
      </div>
    </div>
  );
}
