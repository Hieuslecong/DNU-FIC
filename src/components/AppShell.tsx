"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
  { href: "/academic", label: "Phân tích học vụ", icon: BarChart3 },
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
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem("dnu_fic_sidebar_hidden") === "true") {
        setSidebarHidden(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setSidebarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("dnu_fic_sidebar_hidden", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, [toggleSidebar]);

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
    <div data-academic={pathname === "/academic" ? "true" : undefined} className="flex min-h-screen bg-[#F4F7FA] text-[#0F172A]">
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        data-sidebar-hidden={sidebarHidden ? "true" : "false"}
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] shrink-0 flex-col whitespace-nowrap border-r border-slate-800/20 bg-[#0F2D4E] text-white transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarHidden ? "lg:w-[68px]" : "lg:w-[232px]"}`}
      >
        <div
          className={`flex h-14 items-center border-b border-white/10 ${
            sidebarHidden ? "justify-between px-4 lg:justify-center lg:px-2" : "justify-between px-4"
          }`}
        >
          <Link href="/dashboard" className="flex items-center gap-3" title="DNU-FIC">
            <span style={pathname === "/academic" ? {backgroundColor:"#b94309"} : undefined} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EA580C] text-xs font-bold tracking-wide text-white shadow-sm">
              FIC
            </span>
            <div className={`leading-tight ${sidebarHidden ? "lg:hidden" : ""}`}>
              <div className="text-sm font-bold tracking-tight text-white">DNU-FIC</div>
              <div className="text-[11px] font-medium text-slate-300">ĐH Đại Nam • Điều hành</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Đóng menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className={`flex-1 space-y-1 ${sidebarHidden ? "p-3 lg:px-2 lg:py-3" : "p-3"}`} aria-label="Điều hướng chính">
          <div className={`px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${sidebarHidden ? "lg:hidden" : ""}`}>
            Phân hệ điều hành
          </div>
          {PRIMARY_MENUS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg py-2.5 text-sm transition-colors ${
                  sidebarHidden ? "px-3 lg:justify-center lg:px-2" : "px-3"
                } ${
                  active
                    ? "bg-white/15 font-semibold text-white ring-1 ring-white/15"
                    : "font-medium text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#FB923C]" : "text-slate-300"}`} />
                <span className={sidebarHidden ? "lg:hidden" : ""}>{item.label}</span>
              </Link>
            );
          })}

          {canViewSettings ? (
            <div className={sidebarHidden ? "pt-5 lg:border-t lg:border-white/10 lg:pt-3" : "pt-5"}>
              <div className={`px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${sidebarHidden ? "lg:hidden" : ""}`}>
                Quản trị &amp; Nguồn
              </div>
              <Link
                href="/settings"
                title="Cài đặt & Nguồn dữ liệu"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg py-2.5 text-sm transition-colors ${
                  sidebarHidden ? "px-3 lg:justify-center lg:px-2" : "px-3"
                } ${
                  pathname.startsWith("/settings")
                    ? "bg-white/15 font-semibold text-white ring-1 ring-white/15"
                    : "font-medium text-slate-200 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Settings
                  className={`h-4 w-4 shrink-0 ${pathname.startsWith("/settings") ? "text-[#FB923C]" : "text-slate-300"}`}
                />
                <span className={sidebarHidden ? "lg:hidden" : ""}>Cài đặt &amp; Nguồn dữ liệu</span>
              </Link>
            </div>
          ) : null}
        </nav>

        <div className={`border-t border-white/10 bg-black/15 text-xs text-slate-200 ${sidebarHidden ? "p-3.5 lg:p-2.5" : "p-3.5"}`}>
          <div className={sidebarHidden ? "lg:hidden" : ""}>
            <div className="truncate font-semibold text-white">{user.full_name}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-300">{user.roles.join(", ")}</div>
          </div>
          <button
            type="button"
            title="Đăng xuất"
            onClick={async () => {
              await logout();
              router.push("/login");
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/15 ${
              sidebarHidden ? "mt-3 lg:mt-0 lg:px-2 lg:py-2" : "mt-3"
            }`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span className={sidebarHidden ? "lg:hidden" : ""}>Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white/95 px-3.5 py-1.5 backdrop-blur-sm lg:flex-nowrap lg:gap-4 lg:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="shrink-0 rounded-lg border border-[#E2E8F0] p-2 text-[#0F172A] hover:bg-slate-50 lg:hidden"
              aria-label="Mở menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleSidebar}
              className="hidden shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] p-2 text-[#0F172A] transition hover:bg-slate-50 lg:inline-flex"
              aria-label="Ẩn/Hiện thanh điều hướng"
              title="Ẩn/Hiện thanh điều hướng (Ctrl+B)"
            >
              {sidebarHidden ? <PanelLeftOpen className="h-4 w-4 text-[#0F2D4E]" /> : <PanelLeftClose className="h-4 w-4 text-[#475569]" />}
            </button>

            <div ref={searchContainerRef} className="relative min-w-[140px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => searchQuery.trim() && setSearchOpen(true)}
                placeholder="Tìm giảng viên (có/không dấu) hoặc mã…"
                aria-label="Tìm kiếm toàn cục"
                className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-14 text-sm text-[#0F172A] placeholder:text-[#64748B] transition focus:border-[#0F2D4E] focus:bg-white focus:outline-none"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#64748B] sm:inline-block">
                Ctrl+K
              </kbd>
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
            <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-medium text-emerald-800 md:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>Dữ liệu trực tuyến</span>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#475569]">
              <span className="hidden sm:inline">Học kỳ:</span>
              <select
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                aria-label="Chọn học kỳ"
                className="h-9 max-w-[160px] truncate rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#0F172A] shadow-2xs transition focus:border-[#0F2D4E] focus:outline-none sm:max-w-[280px]"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        <main className={`mx-auto w-full flex-1 p-3.5 lg:p-5 ${sidebarHidden ? "max-w-full" : "max-w-[1600px]"}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
