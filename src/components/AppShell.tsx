"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { LoadingSkeleton, StatusChip } from "@/components/StateViews";

interface SearchHit {
  entity_type: string;
  id: string;
  title: string;
  subtitle: string;
  badge: string | null;
  route: string;
}

const PRIMARY_MENUS = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/faculty", label: "Giảng viên", icon: Users },
  { href: "/schedule", label: "Lịch & Điều phối", icon: CalendarDays },
  { href: "/workload", label: "Giờ giảng & Định mức", icon: Clock3 },
  { href: "/quality", label: "Khảo sát & Đánh giá", icon: ClipboardCheck },
  { href: "/reports", label: "Báo cáo", icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, semesters, selectedSemesterId, setSelectedSemesterId, loading, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [loading, user, pathname, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!user || !searchQuery.trim()) {
      setSearchHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: searchQuery.trim() });
        if (selectedSemesterId) params.set("semester_id", selectedSemesterId);
        const hits = await apiFetch<SearchHit[]>(`/search?${params.toString()}`);
        setSearchHits(hits);
        setSearchOpen(true);
      } catch {
        setSearchHits([]);
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedSemesterId, user]);

  if (pathname === "/login") {
    return <>{children}</>;
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#F6F8FB] p-8">
        <div className="mx-auto max-w-4xl">
          <LoadingSkeleton rows={5} />
        </div>
      </div>
    );
  }

  const canViewSettings = user.roles.some((r) =>
    ["TECH_ADMIN", "FACULTY_LEAD", "ACADEMIC_STAFF", "AUDITOR"].includes(r)
  );

  return (
    <div className="flex min-h-screen bg-[#F6F8FB] text-[#15243A]">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] flex-col border-r border-[#E2E8F0] bg-[#12365A] text-white transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF6900] text-sm font-bold text-white">
              FIC
            </span>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight">DNU-FIC</div>
              <div className="text-[11px] text-slate-300">Khoa CNTT • V1.1</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Đóng menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Điều hướng chính">
          <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            6 Phân hệ chính
          </div>
          {PRIMARY_MENUS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-white/15 text-white shadow-xs" : "text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {canViewSettings ? (
            <div className="pt-4">
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Quản trị & Nguồn
              </div>
              <Link
                href="/settings"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname.startsWith("/settings")
                    ? "bg-white/15 text-white"
                    : "text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Cài đặt & Nguồn dữ liệu</span>
              </Link>
            </div>
          ) : null}
        </nav>

        <div className="border-t border-white/10 p-3 text-xs text-slate-200">
          <div className="font-medium text-white">{user.full_name}</div>
          <div className="mt-0.5 text-[11px] text-slate-300">{user.roles.join(", ")}</div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-white/20 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-4 py-2 lg:flex-nowrap lg:gap-4 lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-lg border border-[#E2E8F0] p-2 text-[#15243A] lg:hidden"
              aria-label="Mở menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="relative min-w-[140px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#59697D]" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchQuery.trim() && setSearchOpen(true)}
                placeholder="Tìm giảng viên (có/không dấu) hoặc mã… (Ctrl+K)"
                aria-label="Tìm kiếm toàn cục"
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] py-2 pl-9 pr-3 text-sm text-[#15243A] placeholder:text-[#59697D] focus:border-[#12365A] focus:bg-white focus:outline-none"
              />
              {searchOpen && (searchHits.length > 0 || searching) ? (
                <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-lg">
                  {searching ? (
                    <div className="px-3 py-2 text-xs text-[#59697D]">Đang tìm kiếm...</div>
                  ) : (
                    searchHits.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery("");
                          router.push(hit.route);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-[#F6F8FB]"
                      >
                        <div>
                          <div className="text-sm font-medium text-[#15243A]">{hit.title}</div>
                          <div className="text-xs text-[#59697D]">{hit.subtitle}</div>
                        </div>
                        {hit.badge ? <StatusChip status={hit.badge} /> : null}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F6F8FB] px-2.5 py-1.5 text-xs text-[#59697D] md:flex">
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#92400E]" />
              <span>Staging Synthetic • Polling 30s</span>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#59697D]">
              <span className="hidden sm:inline">Học kỳ:</span>
              <select
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                aria-label="Chọn học kỳ"
                className="max-w-[145px] truncate rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#15243A] sm:max-w-[260px]"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.academic_year_code} • {s.code} ({s.status})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
