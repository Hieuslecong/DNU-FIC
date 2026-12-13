"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Building2,
  MessageSquareText,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  StatusChip,
} from "@/components/StateViews";

interface FacultyAppendixSummary {
  source_file?: string;
  detected_semester?: string;
  bang2b_count?: number;
  appendix1?: {
    k15: number;
    k16: number;
    k17: number;
    k18: number;
    k19: number;
    completed_total: number;
    pending_total: number;
    response_rate_percent: number;
  } | null;
  appendix2?: {
    total_lecturers: number;
    excellent_count: number;
    good_count: number;
    fair_count: number;
    average_count: number;
    poor_count: number;
  } | null;
  institutional_feedback?: {
    strengths: string[];
    proposals: Array<{ stt: number; content: string; note: string | null }>;
  } | null;
}

interface SurveyCampaignRow {
  id: string;
  name: string;
  status: string;
  semester_code: string;
  course_code: string;
  course_name: string;
  section_code: string;
  lecturer_id: string;
  lecturer_name: string;
  employee_code: string | null;
  min_responses_to_publish: number;
  valid_response_count: number;
  eligible_count: number;
  publish_state: string;
  average_score: number | null;
  rating_label: string | null;
  employment_type: string | null;
  student_feedback: string | null;
  faculty_summary: FacultyAppendixSummary | null;
  is_synthetic: boolean;
}

interface SurveyAnalyticsPayload {
  campaign: {
    id: string;
    name: string;
    course_code: string;
    section_code: string;
    lecturer_name: string;
    is_official_form: boolean;
  };
  publish_state: "PUBLISHED" | "WITHHELD_SMALL_SAMPLE";
  valid_response_count: number;
  eligible_count: number;
  min_responses_to_publish: number;
  summary: {
    response_rate_percent: number;
    overall_average?: number | null;
    rating_label?: string | null;
    groups: Array<{ group_code: string; average_likert: number | null; response_count: number }>;
    questions: Array<{
      question_id: string;
      code: string;
      group_code: string;
      prompt: string;
      question_type: string;
      average_likert: number | null;
      likert_distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
    }>;
  } | null;
  moderated_comments: Array<{ id: string; question_code: string; group_code: string; text: string | null }>;
  notice?: string;
}

const RATING_BADGE: Record<string, string> = {
  "Xuất sắc": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Giỏi": "bg-blue-50 text-[#0F2D4E] border-blue-200",
  "Khá": "bg-amber-50 text-amber-800 border-amber-200",
};

export function QualitySurveysTab() {
  const { user, selectedSemesterId } = useAuth();
  const qc = useQueryClient();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [studentCodesInput, setStudentCodesInput] = useState("");
  const [eligibilityFeedback, setEligibilityFeedback] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [contractFilter, setContractFilter] = useState<"ALL" | "Cơ hữu" | "Thỉnh giảng">("ALL");
  const [ratingFilter, setRatingFilter] = useState<string>("ALL");

  const canManage = user?.roles.some((r) => ["QA_OFFICER", "FACULTY_LEAD", "ACADEMIC_STAFF"].includes(r)) ?? false;

  const campaignsQuery = useQuery({
    queryKey: ["quality-surveys", selectedSemesterId],
    queryFn: () =>
      apiFetch<SurveyCampaignRow[]>(
        `/quality/surveys${selectedSemesterId ? `?semester_id=${selectedSemesterId}` : ""}`
      ),
  });

  const analyticsQuery = useQuery({
    queryKey: ["quality-survey-analytics", selectedCampaignId],
    queryFn: () => apiFetch<SurveyAnalyticsPayload>(`/quality/surveys/${selectedCampaignId}/analytics`),
    enabled: Boolean(selectedCampaignId),
  });

  const issueTokensMutation = useMutation({
    mutationFn: () => {
      const codes = studentCodesInput
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return apiFetch<{ issued_count: number; duplicate_skipped: number }>(
        `/quality/surveys/${selectedCampaignId}/eligibility`,
        {
          method: "POST",
          body: JSON.stringify({ student_codes: codes }),
        }
      );
    },
    onSuccess: (res) => {
      setStudentCodesInput("");
      setEligibilityFeedback(
        `Đã cấp ${res.issued_count} mã tham gia 1 lần ẩn danh (bỏ qua trùng: ${res.duplicate_skipped}). Token không lưu dạng rõ trong DB.`
      );
      void qc.invalidateQueries({ queryKey: ["quality-surveys"] });
      void qc.invalidateQueries({ queryKey: ["quality-survey-analytics", selectedCampaignId] });
    },
    onError: (err: Error) => {
      setEligibilityFeedback(`Lỗi cấp mã tham gia: ${err.message}`);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: string }) =>
      apiFetch("/quality/surveys", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["quality-surveys"] });
    },
  });

  const rows = useMemo(() => campaignsQuery.data ?? [], [campaignsQuery.data]);
  const facultySummary = useMemo(
    () => rows.find((r) => r.faculty_summary)?.faculty_summary ?? null,
    [rows]
  );

  const sortedAndFilteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (contractFilter !== "ALL" && r.employment_type !== contractFilter) return false;
        if (ratingFilter !== "ALL" && r.rating_label !== ratingFilter) return false;
        if (!q) return true;
        return (
          r.lecturer_name.toLowerCase().includes(q) ||
          (r.employee_code ?? "").toLowerCase().includes(q) ||
          (r.student_feedback ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.average_score ?? -1) - (a.average_score ?? -1));
  }, [rows, searchTerm, contractFilter, ratingFilter]);

  const ratingChartData = useMemo(() => {
    if (facultySummary?.appendix2) {
      return [
        { label: "Xuất sắc", count: facultySummary.appendix2.excellent_count },
        { label: "Giỏi", count: facultySummary.appendix2.good_count },
        { label: "Khá", count: facultySummary.appendix2.fair_count },
        { label: "Trung bình", count: facultySummary.appendix2.average_count },
      ];
    }
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.rating_label) counts.set(r.rating_label, (counts.get(r.rating_label) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
  }, [facultySummary, rows]);

  const analytics = analyticsQuery.data;
  const likertAggregate = analytics?.summary?.questions?.length
    ? (["1", "2", "3", "4", "5"] as const).map((score) => ({
        score: `${score} điểm`,
        count: analytics.summary!.questions.reduce(
          (acc, q) => acc + (q.likert_distribution?.[score] ?? 0),
          0
        ),
      }))
    : [];

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <div>
            <div className="font-semibold">
              Dữ liệu Khảo sát Chính thức Khoa CNTT ({facultySummary?.detected_semester ?? "HK3 - NH 2025-2026"})
            </div>
            <p className="mt-0.5 text-emerald-900">
              Áp dụng Bộ câu hỏi 22 tiêu chí (Phụ lục 6 — ĐH Đại Nam), bảo vệ ẩn danh người học và ngưỡng công bố tối thiểu.
            </p>
          </div>
        </div>
        <Link
          href="/settings?tab=documents"
          className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
        >
          Cập nhật tài liệu PDF mới
        </Link>
      </div>

      {/* Faculty Appendix 1 & 2 KPI Summary */}
      {facultySummary?.appendix1 || facultySummary?.appendix2 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-8">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>GV được khảo sát</span>
                <Users className="h-4 w-4 text-[#12365A]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#0F2D4E]">
                {facultySummary.appendix2?.total_lecturers ?? rows.length}
              </div>
              <div className="text-[11px] text-[#59697D]">Theo Khoa quản lý GV</div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Lượt SV đã khảo sát</span>
                <MessageSquareText className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                {(facultySummary.appendix1?.completed_total ?? 0).toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-[#59697D]">
                Tỷ lệ: {facultySummary.appendix1?.response_rate_percent ?? 0}% (Chưa KS:{" "}
                {(facultySummary.appendix1?.pending_total ?? 0).toLocaleString("vi-VN")})
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Xếp loại Xuất sắc</span>
                <Award className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                {facultySummary.appendix2?.excellent_count ?? 0}
              </div>
              <div className="text-[11px] text-[#59697D]">
                Giỏi: {facultySummary.appendix2?.good_count ?? 0} • Khá:{" "}
                {facultySummary.appendix2?.fair_count ?? 0}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#59697D]">
                <span>Lớp học phần KS</span>
                <Building2 className="h-4 w-4 text-[#F26722]" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-[#0F2D4E]">
                {facultySummary.bang2b_count ?? 174}
              </div>
              <div className="text-[11px] text-[#59697D]">Số dòng Bảng 2B CNTT</div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 lg:col-span-4">
            <div className="mb-2 text-xs font-semibold text-[#0F172A]">Phân bố xếp loại GV CNTT</div>
            <div className="h-28 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ratingChartData}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#475569" }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#475569" }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="Số GV" fill="#12365A" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white p-3 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên, mã giảng viên hoặc nội dung nhận xét..."
            className="h-8 w-full rounded-lg border border-[#CBD5E1] pl-8 pr-3 text-xs"
          />
        </div>
        <select
          aria-label="Lọc hợp đồng"
          value={contractFilter}
          onChange={(e) => setContractFilter(e.target.value as "ALL" | "Cơ hữu" | "Thỉnh giảng")}
          className="h-8 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs"
        >
          <option value="ALL">Tất cả hình thức (Cơ hữu &amp; Thỉnh giảng)</option>
          <option value="Cơ hữu">Cơ hữu</option>
          <option value="Thỉnh giảng">Thỉnh giảng</option>
        </select>
        <select
          aria-label="Lọc xếp loại"
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value)}
          className="h-8 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs"
        >
          <option value="ALL">Tất cả xếp loại</option>
          <option value="Xuất sắc">Xuất sắc</option>
          <option value="Giỏi">Giỏi</option>
          <option value="Khá">Khá</option>
        </select>
      </div>

      {campaignsQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : campaignsQuery.isError ? (
        <ErrorState message={(campaignsQuery.error as Error).message} onRetry={() => campaignsQuery.refetch()} />
      ) : sortedAndFilteredRows.length === 0 ? (
        <EmptyState
          title="Chưa có dữ liệu khảo sát khớp bộ lọc"
          description="Kiểm tra từ khóa tìm kiếm hoặc sử dụng tính năng Cập nhật tài liệu (PDF / Excel) trong Cài đặt."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
              <tr>
                <th className="px-4 py-3">Giảng viên CNTT</th>
                <th className="px-4 py-3">CH / TG</th>
                <th className="px-4 py-3 text-right">Số phiếu</th>
                <th className="px-4 py-3 text-right">Điểm TB</th>
                <th className="px-4 py-3">Xếp loại</th>
                <th className="px-4 py-3">Nhận xét sinh viên (Bảng 2C)</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {sortedAndFilteredRows.map((c) => (
                <tr key={c.id} className="align-top hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <Link
                      href={`/faculty/${c.lecturer_id}?tab=survey`}
                      className="font-semibold text-[#0F2D4E] hover:underline"
                    >
                      {c.lecturer_name}
                    </Link>
                    <div className="mt-0.5 font-mono text-[11px] text-[#59697D]">
                      {c.employee_code ?? "—"}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        c.employment_type === "Thỉnh giảng"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      }`}
                    >
                      {c.employment_type ?? "Cơ hữu"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#15243A]">
                    {c.valid_response_count.toLocaleString("vi-VN")}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-[#0F2D4E]">
                    {c.average_score !== null ? c.average_score.toFixed(2) : "—"}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {c.rating_label ? (
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          RATING_BADGE[c.rating_label] ?? "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {c.rating_label}
                      </span>
                    ) : (
                      <StatusChip status={c.publish_state} />
                    )}
                  </td>
                  <td className="max-w-md px-4 py-3">
                    {c.student_feedback ? (
                      <div className="whitespace-pre-line text-xs leading-relaxed text-[#334155]">
                        {c.student_feedback}
                      </div>
                    ) : (
                      <span className="text-[#94A3B8]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedCampaignId(c.id)}
                        className="rounded border border-[#12365A] px-2.5 py-1 text-[11px] font-semibold text-[#12365A] hover:bg-[#12365A]/5"
                      >
                        Phân tích
                      </button>
                      {canManage && c.status === "DRAFT" ? (
                        <button
                          type="button"
                          onClick={() => toggleStatusMutation.mutate({ id: c.id, status: "OPEN" })}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Mở đợt
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedCampaignId ? (
        <div className="space-y-4 rounded-xl border border-[#CBD5E1] bg-white p-5">
          {analyticsQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : analyticsQuery.isError ? (
            <ErrorState message={(analyticsQuery.error as Error).message} onRetry={() => analyticsQuery.refetch()} />
          ) : analytics ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#15243A]">
                    {analytics.campaign.name} — {analytics.campaign.lecturer_name}
                  </h3>
                  <p className="text-xs text-[#59697D]">
                    {analytics.campaign.course_code} ({analytics.campaign.section_code}) • Hợp lệ:{" "}
                    {analytics.valid_response_count}/{analytics.eligible_count}
                  </p>
                </div>
                <StatusChip status={analytics.publish_state} />
              </div>

              {canManage ? (
                <div className="space-y-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#15243A]">
                    <Users className="h-3.5 w-3.5 text-[#12365A]" />
                    Nhập danh sách mã SV đủ điều kiện (cấp token 1 lần, phân tách bởi dấu phẩy hoặc xuống dòng)
                  </div>
                  {eligibilityFeedback ? (
                    <div className="text-xs text-[#12365A]">{eligibilityFeedback}</div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={studentCodesInput}
                      onChange={(e) => setStudentCodesInput(e.target.value)}
                      placeholder="VD: SV001, SV002, SV003..."
                      className="h-8 flex-1 rounded border border-[#CBD5E1] bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!studentCodesInput.trim() || issueTokensMutation.isPending}
                      onClick={() => issueTokensMutation.mutate()}
                      className="h-8 rounded bg-[#12365A] px-3 text-xs font-semibold text-white"
                    >
                      Cấp token 1 lần
                    </button>
                  </div>
                </div>
              ) : null}

              {analytics.publish_state === "WITHHELD_SMALL_SAMPLE" ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <div className="font-semibold">WITHHELD_SMALL_SAMPLE — Đang ẩn dữ liệu thống kê chi tiết</div>
                    <p className="mt-1">{analytics.notice}</p>
                  </div>
                </div>
              ) : analytics.summary ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-[#12365A]">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                      Tỷ lệ phản hồi hợp lệ: <strong>{analytics.summary.response_rate_percent}%</strong> (
                      {analytics.valid_response_count} mẫu).
                      {typeof analytics.summary.overall_average === "number"
                        ? ` Điểm TB: ${analytics.summary.overall_average.toFixed(2)}/5.00 (${analytics.summary.rating_label ?? "—"}).`
                        : ""}{" "}
                      Không sử dụng đơn lẻ điểm trung bình khảo sát để xếp hạng nhân sự.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-lg border border-[#E2E8F0] p-4">
                      <h4 className="mb-2 text-xs font-semibold text-[#15243A]">Điểm trung bình theo tiêu chí</h4>
                      <div className="h-56 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analytics.summary.groups}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                            <XAxis dataKey="group_code" tick={{ fontSize: 10, fill: "#59697D" }} />
                            <YAxis domain={[0, 5]} tick={{ fontSize: 11, fill: "#59697D" }} />
                            <Tooltip />
                            <Bar dataKey="average_likert" name="Điểm TB (1–5)" fill="#12365A" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {likertAggregate.length > 0 ? (
                      <div className="rounded-lg border border-[#E2E8F0] p-4">
                        <h4 className="mb-2 text-xs font-semibold text-[#15243A]">Phân bố thang Likert 1–5</h4>
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={likertAggregate}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                              <XAxis dataKey="score" tick={{ fontSize: 11, fill: "#59697D" }} />
                              <YAxis tick={{ fontSize: 11, fill: "#59697D" }} />
                              <Tooltip />
                              <Bar dataKey="count" name="Số lượt chọn" fill="#10B981" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {analytics.moderated_comments.length > 0 ? (
                    <div className="rounded-lg border border-[#E2E8F0] p-4">
                      <h4 className="mb-2 text-xs font-semibold text-[#15243A]">
                        Ý kiến tự do từ sinh viên ({analytics.moderated_comments.length})
                      </h4>
                      <ul className="space-y-1.5 text-xs">
                        {analytics.moderated_comments.map((cm) => (
                          <li key={cm.id} className="whitespace-pre-line rounded bg-[#F8FAFC] px-3 py-2 text-[#334155]">
                            <span className="font-mono font-semibold text-[#12365A]">[{cm.group_code}]</span>{" "}
                            {cm.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {/* Institutional Feedback (Page 36 Bảng 2C mục b) */}
      {facultySummary?.institutional_feedback &&
      (facultySummary.institutional_feedback.strengths.length > 0 ||
        facultySummary.institutional_feedback.proposals.length > 0) ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#0F2D4E]">
              Góp ý của sinh viên Khoa CNTT về Nhà trường &amp; Chương trình (Bảng 2C mục b)
            </h3>
            <p className="text-xs text-[#64748B]">
              Tổng hợp theo khoa quản lý sinh viên kèm đơn vị tiếp nhận xử lý
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 lg:col-span-4">
              <div className="mb-2 text-xs font-semibold text-emerald-800">Ưu điểm ghi nhận</div>
              <ul className="space-y-1.5 text-xs text-emerald-950">
                {facultySummary.institutional_feedback.strengths.map((s, idx) => (
                  <li key={idx}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 lg:col-span-8">
              <div className="mb-2 text-xs font-semibold text-[#0F2D4E]">
                Ý kiến đề xuất ({facultySummary.institutional_feedback.proposals.length})
              </div>
              <div className="space-y-2 text-xs">
                {facultySummary.institutional_feedback.proposals.map((p) => (
                  <div
                    key={p.stt}
                    className="flex flex-wrap items-start justify-between gap-2 rounded border border-[#E2E8F0] bg-white px-3 py-2"
                  >
                    <span className="flex-1 text-[#1E293B]">
                      <strong className="text-[#0F2D4E]">{p.stt}.</strong> {p.content}
                    </span>
                    {p.note ? (
                      <span className="shrink-0 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-[#F26722]">
                        {p.note}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
