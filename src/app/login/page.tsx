"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] p-4">
      <Card className="w-full max-w-md border-[#E2E8F0] bg-white shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#12365A] text-sm font-bold text-white">
              FIC
            </span>
            <div>
              <CardTitle className="text-xl text-[#15243A]">DNU Faculty Intelligence Center</CardTitle>
              <CardDescription className="text-xs text-[#59697D]">
                Khoa Công nghệ thông tin • Management Workspace V1.1
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-[#B91C1C]">
                {error}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="username">Tên đăng nhập</Label>
              <Input
                id="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: dean.cntt"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Mật khẩu</Label>
              <Input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#12365A] py-2.5 text-white hover:bg-[#0e2a47]"
            >
              <LockKeyhole className="mr-2 h-4 w-4" />
              <span>{submitting ? "Đang xác thực..." : "Đăng nhập"}</span>
            </Button>
          </form>

          <div className="mt-6 rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] p-3 text-xs text-[#59697D]">
            <div className="font-semibold text-[#15243A]">Môi trường Staging (Dữ liệu Synthetic)</div>
            <p className="mt-1">
              Tài khoản synthetic chỉ dùng cho phát triển và kiểm thử phân quyền (`admin.demo`, `dean.cntt`,
              `staff.cntt`, `lecturer.demo`). Không chứa dữ liệu nhân sự thật.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
