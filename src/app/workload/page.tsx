"use client";

import React from "react";
import { EmptyState, PolicyPendingNotice } from "@/components/StateViews";

export default function WorkloadPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Giờ giảng & Định mức</h1>
        <p className="text-sm text-[#59697D]">
          Theo dõi tiết phân công, tiết đã xác nhận, giờ chuẩn dự kiến, giảm trừ và chênh lệch định mức (Recharts + TanStack Table).
        </p>
      </div>

      <EmptyState
        title="Chưa có bảng giờ giảng"
        description="Module tính giờ chuẩn theo phiên bản chính sách (Stage 4) sẽ tính toán trên PostgreSQL từ dữ liệu TKB và xác nhận buổi dạy."
      />

      <PolicyPendingNotice
        decisionIds={["D05", "D06"]}
        title="Chính sách định mức & Nguồn xác nhận chưa phê duyệt"
        description="Hệ thống không sử dụng cùng một định mức giả định cho mọi giảng viên và không tự chuyển buổi kế hoạch thành thực hiện khi thiếu xác nhận."
      />
    </div>
  );
}
