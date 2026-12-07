"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck, Users } from "lucide-react";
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
  PolicyPendingNotice,
  StatusChip,
} from "@/components/StateViews";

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
  min_responses_to_publish: number;
  valid_response_count: number;
  eligible_count: number;
  publish_state: string;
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

export function QualitySurveysTab() {
  const { user, selectedSemesterId } = useAuth();
  const qc = useQueryClient();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [studentCodesInput, setStudentCodesInput] = useState("");
  const [eligibilityFeedback, setEligibilityFeedback] = useState<string | null>(null);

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

  const analytics = analyticsQuery.data;
  const likertAggregate = analytics?.summary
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
      <PolicyPendingNotice
        decisionIds={["D09"]}
        title="Khảo sát ý kiến người học — Bảo vệ ẩn danh & Ngưỡng mẫu tối thiểu (D09)"
        description="Quyền tham gia xác minh qua danh sách sinh viên hợp lệ tách biệt hoàn toàn khỏi câu trả lời. Mọi đợt khảo sát chưa đủ ngưỡng mẫu trả về WITHHELD_SMALL_SAMPLE."
      />

      {campaignsQuery.isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : campaignsQuery.isError ? (
        <ErrorState message={(campaignsQuery.error as Error).message} onRetry={() => campaignsQuery.refetch()} />
      ) : !campaignsQuery.data || campaignsQuery.data.length === 0 ? (
        <EmptyState
          title="Chưa có đợt khảo sát nào trong học kỳ này"
          description="Đợt khảo sát chỉ mở khi có danh sách sinh viên hợp lệ (D09) và không tự sinh phản hồi cho giảng viên thực tế."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
              <tr>
                <th className="px-4 py-3">Đợt khảo sát</th>
                <th className="px-4 py-3">Học phần / Lớp</th>
                <th className="px-4 py-3">Giảng viên</th>
                <th className="px-4 py-3">Mẫu hợp lệ</th>
                <th className="px-4 py-3">Công bố</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {campaignsQuery.data.map((c) => (
                <tr key={c.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#15243A]">{c.name}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <StatusChip status={c.status} />
                      {c.is_synthetic ? (
                        <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                          SYNTHETIC
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#15243A]">{c.course_code}</div>
                    <div className="text-[#59697D]">{c.section_code}</div>
                  </td>
                  <td className="px-4 py-3 font-medium text-[#15243A]">{c.lecturer_name}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {c.valid_response_count} / {c.eligible_count} (ngưỡng {c.min_responses_to_publish})
                  </td>
                  <td className="px-4 py-3">
                    <StatusChip status={c.publish_state} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedCampaignId(c.id)}
                        className="rounded border border-[#12365A] px-2.5 py-1 text-[11px] font-semibold text-[#12365A]"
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
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2">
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
                      {analytics.valid_response_count} mẫu). Không sử dụng đơn lẻ điểm trung bình khảo sát để xếp hạng giảng viên.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-lg border border-[#E2E8F0] p-4">
                      <h4 className="mb-2 text-xs font-semibold text-[#15243A]">Điểm trung bình theo nhóm tiêu chí</h4>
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
                  </div>

                  {analytics.moderated_comments.length > 0 ? (
                    <div className="rounded-lg border border-[#E2E8F0] p-4">
                      <h4 className="mb-2 text-xs font-semibold text-[#15243A]">
                        Ý kiến tự do đã qua kiểm duyệt ({analytics.moderated_comments.length})
                      </h4>
                      <ul className="space-y-1.5 text-xs">
                        {analytics.moderated_comments.map((cm) => (
                          <li key={cm.id} className="rounded bg-[#F8FAFC] px-3 py-2 text-[#334155]">
                            <span className="font-mono font-semibold text-[#12365A]">[{cm.group_code}]</span> {cm.text}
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
    </div>
  );
}
