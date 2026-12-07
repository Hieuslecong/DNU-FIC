"use client";

import React from "react";
import { EmptyState, PolicyPendingNotice } from "@/components/StateViews";

export default function SchedulePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#15243A]">Lịch & Điều phối</h1>
        <p className="text-sm text-[#59697D]">
          Ma trận lịch tuần (React + CSS Grid theo Giảng viên / Phòng / Lớp), danh sách phân công, lịch công tác và kiểm tra xung đột.
        </p>
      </div>

      <EmptyState
        title="Chưa có dữ liệu lịch học kỳ"
        description="Cần hoàn thành Stage 2 (Import TKB ExcelJS) và Stage 3 (Schedule Engine & CSS Grid Matrix) để hiển thị ca Sáng/Chiều/Tối và kiểm tra xung đột."
      />

      <PolicyPendingNotice
        decisionIds={["D01", "D02", "D07", "D08"]}
        title="Quy tắc lịch & Khung giờ tiết đang ở trạng thái tạm thời"
        description="Khi chưa có khung giờ tiết (D02), hệ thống chỉ hiển thị buổi Sáng/Chiều/Tối và đánh dấu potential conflict; ô trống không đồng nghĩa giảng viên rảnh."
      />
    </div>
  );
}
