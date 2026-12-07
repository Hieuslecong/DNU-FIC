"use client";

import React from "react";
import { PolicyPendingNotice } from "@/components/StateViews";

export default function QualityPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Khảo sát & Đánh giá</h1>
        <p className="text-sm text-[#59697D]">
          Hai phân hệ: Khảo sát ý kiến (ẩn danh theo ngưỡng) và Hồ sơ đánh giá, nhận xét lãnh đạo theo kỳ.
        </p>
      </div>

      <PolicyPendingNotice
        decisionIds={["D09", "D10"]}
        title="Phân hệ Khảo sát & Đánh giá chính thức đang khóa chờ phê duyệt"
        description="Triển khai đầy đủ tại Stage 7 với ngưỡng ẩn danh nhóm nhỏ phía server, token 1 lần, và quy trình draft → submit → return → approve → locked."
      />
    </div>
  );
}
