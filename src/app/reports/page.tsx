"use client";

import React from "react";
import { EmptyState, PolicyPendingNotice } from "@/components/StateViews";

export default function ReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Báo cáo & So sánh học kỳ</h1>
        <p className="text-sm text-[#59697D]">
          Xuất báo cáo ExcelJS/CSV/PDF có kiểm soát quyền, metadata phiên bản dữ liệu/chính sách và chống formula injection.
        </p>
      </div>

      <EmptyState
        title="Chưa có báo cáo được tạo"
        description="Các mẫu báo cáo phân công kỳ, M1, định mức, khảo sát và so sánh học kỳ sẽ được kích hoạt tại Stage 8."
      />

      <PolicyPendingNotice
        decisionIds={["D11"]}
        title="Chính sách export & bảo vệ PII"
        description="Mọi export đều lọc theo scope và loại bỏ hoàn toàn CCCD, số bảo hiểm, số hợp đồng."
      />
    </div>
  );
}
