"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, Clock3, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const errCode = new URLSearchParams(window.location.search).get("error");
    if (errCode === "sso_invalid") {
      setError("Liên kết SSO không hợp lệ hoặc đã hết hạn (chỉ dùng được 1 lần). Vui lòng đăng nhập lại.");
    } else if (errCode === "sso_user_not_found") {
      setError("Tài khoản SSO chưa được kích hoạt hoặc chưa tồn tại trong hệ thống DNU-FIC.");
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Không thể kết nối máy chủ xác thực.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-[#F4F7FA] lg:grid-cols-12">
      {/* Left Executive Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0F2D4E] p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#EA580C]/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EA580C] text-sm font-bold tracking-wide text-white shadow-md">
            FIC
          </span>
          <div>
            <div className="text-lg font-bold tracking-tight">DNU Faculty Intelligence Center</div>
            <div className="text-xs font-medium text-slate-300">Trường Đại học Đại Nam</div>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-snug tracking-tight text-white">
            Trung tâm Điều hành Giảng dạy &amp; Định mức Toàn trường
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Hợp nhất thời khóa biểu học kỳ, danh mục giảng viên 29 khoa/viện, theo dõi khối lượng giờ giảng và quy trình
            đánh giá chất lượng trên một nền tảng tập trung.
          </p>

          <ul className="space-y-3.5 pt-2 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[#FB923C]" />
              <span>Điều phối lịch tuần theo thời gian thực và cảnh báo trùng lịch tự động</span>
            </li>
            <li className="flex items-start gap-3">
              <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-[#FB923C]" />
              <span>Tính toán định mức giờ chuẩn theo phiên bản quy định được phê duyệt</span>
            </li>
            <li className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FB923C]" />
              <span>Phân quyền chặt chẽ theo phạm vi Khoa / Viện và lưu vết kiểm toán</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Bảo mật phiên đăng nhập nội bộ &amp; chuẩn dữ liệu đào tạo DNU</span>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex flex-col items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F2D4E] text-sm font-bold text-white">
              FIC
            </span>
            <div>
              <div className="text-lg font-bold text-[#0F172A]">DNU Faculty Intelligence Center</div>
              <div className="text-xs text-[#475569]">Trường Đại học Đại Nam</div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-7 shadow-sm sm:p-9">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-[#0F172A]">Đăng nhập hệ thống</h2>
              <p className="mt-1 text-sm text-[#475569]">
                Nhập tài khoản được cấp quyền để truy cập không gian điều hành.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-[#B91C1C]"
                >
                  {error}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="username" className="text-xs font-semibold text-[#334155]">
                  Tên đăng nhập
                </Label>
                <Input
                  id="username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ví dụ: admin.demo hoặc dean.cntt"
                  className="h-10 border-[#CBD5E1] bg-white text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs font-semibold text-[#334155]">
                  Mật khẩu
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-10 border-[#CBD5E1] bg-white pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64748B] hover:text-[#0F172A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="h-10 w-full bg-[#0F2D4E] text-sm font-semibold text-white shadow-xs transition hover:bg-[#0B223C]"
              >
                <LockKeyhole className="mr-2 h-4 w-4" />
                <span>{submitting ? "Đang xác thực..." : "Đăng nhập"}</span>
              </Button>
            </form>

            <p className="mt-6 border-t border-[#E2E8F0] pt-4 text-center text-xs text-[#64748B]">
              Hệ thống quản trị điều hành giảng dạy • Trường Đại học Đại Nam
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
