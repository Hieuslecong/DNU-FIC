"use client";

import React, { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { CnttDocumentDetectionResult } from "@/lib/documents/cntt-detector";

interface DetectResponse {
  detection: CnttDocumentDetectionResult;
  file_hash: string;
}

interface ApplyResponse {
  ok: boolean;
  kind: string;
  result: {
    lecturers_upserted: number;
    profiles_updated: number;
    campaigns_synced: number;
    evaluations_synced: number;
    semester_id: string;
    semester_code: string;
  };
}

export function DocumentUpdateTab() {
  const { selectedSemesterId, refreshContext } = useAuth();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [detectResult, setDetectResult] = useState<DetectResponse | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const detectMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/v1/documents/detect", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? json?.message ?? "Không thể nhận diện tài liệu.");
      }
      return json as DetectResponse;
    },
    onSuccess: (data) => {
      setDetectResult(data);
      setApplyResult(null);
      setErrorMessage(null);
    },
    onError: (err: Error) => {
      setDetectResult(null);
      setErrorMessage(err.message);
    },
  });

  const applyMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("Chưa chọn file để cập nhật.");
      const fd = new FormData();
      fd.append("file", selectedFile);
      if (selectedSemesterId) fd.append("semester_id", selectedSemesterId);
      const res = await fetch("/api/v1/documents/apply", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? json?.message ?? "Không thể áp dụng dữ liệu.");
      }
      return json as ApplyResponse;
    },
    onSuccess: (data) => {
      setApplyResult(data);
      setErrorMessage(null);
      void refreshContext();
      void qc.invalidateQueries({ queryKey: ["quality-surveys"] });
      void qc.invalidateQueries({ queryKey: ["quality-summary"] });
      void qc.invalidateQueries({ queryKey: ["quality-evaluations"] });
      void qc.invalidateQueries({ queryKey: ["faculty"] });
      void qc.invalidateQueries({ queryKey: ["workload-summary"] });
      void qc.invalidateQueries({ queryKey: ["audit-logs"] });
    },
    onError: (err: Error) => {
      setErrorMessage(err.message);
    },
  });

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setApplyResult(null);
    setErrorMessage(null);
    detectMutation.mutate(file);
  };

  const detection = detectResult?.detection;

  return (
    <div className="space-y-5">
      {/* Header & Upload Dropzone */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F2D4E]">
              <Sparkles className="h-4 w-4 text-[#F26722]" />
              Cập nhật tài liệu &amp; Tự nhận diện dữ liệu Khoa CNTT
            </h2>
            <p className="mt-1 text-xs text-[#475569]">
              Tải lên file <strong>.pdf</strong> (Báo cáo khảo sát ĐH Đại Nam: Phụ lục 1–2, Bảng 2A, Bảng 2C) hoặc{" "}
              <strong>.xlsx</strong> (Thời khóa biểu / Danh sách giảng viên). Hệ thống tự kiểm tra mục{" "}
              <strong>Khoa Công nghệ thông tin</strong>, tự động loại bỏ các khoa khác và hiển thị bản xem trước trước khi cập nhật.
            </p>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0] ?? null;
            handleFilePicked(f);
          }}
          className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-8 text-center transition hover:border-[#0F2D4E]"
        >
          <FileUp className="h-8 w-8 text-[#0F2D4E]" />
          <div className="mt-2 text-sm font-medium text-[#0F172A]">
            {selectedFile ? selectedFile.name : "Kéo thả file PDF hoặc Excel vào đây"}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">
            Hỗ trợ `.pdf` và `.xlsx` (tối đa 30 MB) • Tự nhận diện &amp; lọc riêng Khoa CNTT
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.xlsx"
            className="hidden"
            onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            disabled={detectMutation.isPending}
            onClick={() => inputRef.current?.click()}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#0F2D4E] px-4 text-xs font-semibold text-white hover:bg-[#12365A] disabled:opacity-60"
          >
            {detectMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Đang quét &amp; nhận diện Khoa CNTT...
              </>
            ) : (
              <>
                <FileText className="h-3.5 w-3.5 text-[#F26722]" />
                Chọn tài liệu từ máy
              </>
            )}
          </button>
        </div>

        {errorMessage ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>{errorMessage}</div>
          </div>
        ) : null}
      </div>

      {/* Detection Rejected Banner */}
      {detection && !detection.is_cntt_document ? (
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-red-800">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            Không nhận diện được dữ liệu Khoa Công nghệ thông tin ({detection.code})
          </div>
          <p className="text-xs text-red-900">{detection.reason}</p>
          {detection.detected_departments && detection.detected_departments.length > 0 ? (
            <div className="pt-1 text-xs text-red-800">
              <span className="font-semibold">Các khoa/đơn vị tìm thấy trong file: </span>
              {detection.detected_departments.join(", ")}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Detection Success Preview: PDF Survey Report */}
      {detection && detection.is_cntt_document && detection.kind === "PDF_SURVEY_REPORT" ? (
        <div className="rounded-xl border border-emerald-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <div className="text-sm font-bold text-[#0F2D4E]">
                  Đã nhận diện đúng tài liệu Khoa Công nghệ thông tin (PDF Khảo sát)
                </div>
                <div className="mt-0.5 text-xs text-[#475569]">
                  {detection.file_name} • {detection.page_count} trang • Tách riêng Bảng 2A (từ trang{" "}
                  {detection.cntt_section_pages.bang2a_start ?? "?"}) &amp; Bảng 2C (trang{" "}
                  {detection.cntt_section_pages.bang2c_start ?? "?"}–{detection.cntt_section_pages.bang2c_end ?? "?"})
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#F26722] px-4 text-xs font-semibold text-white shadow-2xs hover:bg-[#EA580C] disabled:opacity-60"
            >
              {applyMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang đồng bộ vào DB...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Xác nhận cập nhật Khoa CNTT
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#59697D]">Giảng viên CNTT</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#0F2D4E]">
                {detection.lecturers.length}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#59697D]">Lượt SV phản hồi</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700">
                {detection.appendix1?.completed_total.toLocaleString("vi-VN") ?? "—"}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#59697D]">Phân bố xếp loại</div>
              <div className="mt-1 text-sm font-bold text-[#0F2D4E]">
                {detection.appendix2
                  ? `${detection.appendix2.excellent_count} XS • ${detection.appendix2.good_count} Giỏi • ${detection.appendix2.fair_count} Khá`
                  : "Theo Bảng 2A"}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[#59697D]">Góp ý Nhà trường</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#0F2D4E]">
                {detection.institutional_feedback.proposals.length}
              </div>
            </div>
          </div>

          <div className="max-h-80 overflow-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                <tr>
                  <th className="px-3 py-2">Mã GV</th>
                  <th className="px-3 py-2">Họ tên</th>
                  <th className="px-3 py-2">CH / TG</th>
                  <th className="px-3 py-2 text-right">Phiếu</th>
                  <th className="px-3 py-2 text-right">Điểm TB</th>
                  <th className="px-3 py-2">Xếp loại</th>
                  <th className="px-3 py-2">Nhận xét (Bảng 2C)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {detection.lecturers.map((l) => (
                  <tr key={l.employee_code} className="align-top">
                    <td className="px-3 py-2 font-mono">{l.employee_code}</td>
                    <td className="px-3 py-2 font-semibold text-[#0F2D4E]">{l.full_name}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{l.employment_type}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{l.response_count}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{l.average_score.toFixed(2)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{l.rating}</td>
                    <td className="max-w-sm px-3 py-2 whitespace-pre-line text-[#334155]">
                      {l.student_feedback ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Detection Success Preview: XLSX */}
      {detection &&
      detection.is_cntt_document &&
      (detection.kind === "XLSX_TKB" || detection.kind === "XLSX_FACULTY_M1") ? (
        <div className="rounded-xl border border-emerald-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
            <div className="flex items-start gap-2.5">
              <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <div className="text-sm font-bold text-[#0F2D4E]">
                  Đã nhận diện đúng tài liệu Excel có dữ liệu Khoa CNTT ({detection.kind})
                </div>
                <div className="mt-0.5 text-xs text-[#475569]">
                  Tìm thấy <strong>{detection.cntt_rows_count}</strong> dòng thuộc Khoa CNTT (đã lọc bỏ{" "}
                  <strong>{detection.skipped_other_dept_count}</strong> dòng thuộc khoa khác).
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={applyMutation.isPending}
              onClick={() => applyMutation.mutate()}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#F26722] px-4 text-xs font-semibold text-white shadow-2xs hover:bg-[#EA580C] disabled:opacity-60"
            >
              {applyMutation.isPending ? "Đang cập nhật..." : "Cập nhật giảng viên CNTT từ Excel"}
            </button>
          </div>

          <div className="max-h-72 overflow-auto rounded-lg border border-[#E2E8F0]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F6F8FB] font-semibold text-[#59697D]">
                <tr>
                  <th className="px-3 py-2">Sheet / Dòng</th>
                  <th className="px-3 py-2">Mã GV</th>
                  <th className="px-3 py-2">Giảng viên</th>
                  <th className="px-3 py-2">Học phần</th>
                  <th className="px-3 py-2">Khoa</th>
                  <th className="px-3 py-2">M1</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {detection.sample_rows.map((r, i) => (
                  <tr key={`${r.sheet_name}-${r.row_no}-${i}`}>
                    <td className="px-3 py-2 font-mono">{r.sheet_name} #{r.row_no}</td>
                    <td className="px-3 py-2 font-mono">{r.lecturer_code ?? "—"}</td>
                    <td className="px-3 py-2 font-semibold">{r.lecturer_name ?? "—"}</td>
                    <td className="px-3 py-2">{r.course_code ?? "—"}</td>
                    <td className="px-3 py-2">{r.department_raw ?? "CNTT"}</td>
                    <td className="px-3 py-2">{r.m1_raw ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Apply Success Result */}
      {applyResult?.ok ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <div className="font-bold">Cập nhật dữ liệu Khoa CNTT thành công (Học kỳ {applyResult.result.semester_code})</div>
            <p className="mt-1">
              Đã đồng bộ <strong>{applyResult.result.lecturers_upserted}</strong> giảng viên CNTT, cập nhật{" "}
              <strong>{applyResult.result.profiles_updated}</strong> hồ sơ phân loại M1,{" "}
              <strong>{applyResult.result.campaigns_synced}</strong> kết quả khảo sát &amp; nhận xét, và{" "}
              <strong>{applyResult.result.evaluations_synced}</strong> hồ sơ đánh giá.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
