"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

export interface ScopeSummary {
  role_code: string;
  role_name: string;
  scope_type: string;
  department_id: string | null;
  department_code: string | null;
  unit_id: string | null;
}

export interface UserSummary {
  id: string;
  username: string;
  email: string;
  full_name: string;
  is_synthetic: boolean;
  lecturer_id: string | null;
  roles: string[];
  scopes: ScopeSummary[];
}

export interface SemesterRead {
  id: string;
  academic_year_id: string;
  academic_year_code: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  is_active: boolean;
}

export interface DepartmentRead {
  id: string;
  code: string;
  name: string;
}

export interface AcademicYearRead {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
}

export interface AppContextPayload {
  user: UserSummary;
  active_semester_id: string | null;
  active_semester_code: string | null;
  departments?: DepartmentRead[];
  academic_years?: AcademicYearRead[];
  policy_status: Record<string, string>;
}

interface AuthContextValue {
  user: UserSummary | null;
  semesters: SemesterRead[];
  departments: DepartmentRead[];
  academicYears: AcademicYearRead[];
  selectedSemesterId: string;
  setSelectedSemesterId: (id: string) => void;
  selectedWeekNo: number | null;
  setSelectedWeekNo: (weekNo: number | null) => void;
  policyStatus: Record<string, string>;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshContext: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<UserSummary | null>(null);
  const [semesters, setSemesters] = useState<SemesterRead[]>([]);
  const [departments, setDepartments] = useState<DepartmentRead[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYearRead[]>([]);
  const [selectedSemesterId, setSelectedSemesterIdState] = useState<string>("");
  const [selectedWeekNo, setSelectedWeekNo] = useState<number | null>(null);
  const [policyStatus, setPolicyStatus] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

  const setSelectedSemesterId = useCallback((id: string) => {
    setSelectedSemesterIdState(id);
    setSelectedWeekNo(null);
    if (typeof window !== "undefined") {
      if (id) window.sessionStorage.setItem("dnu_fic_semester_id", id);
      else window.sessionStorage.removeItem("dnu_fic_semester_id");
    }
  }, []);

  const refreshContext = useCallback(async () => {
    try {
      const [ctx, semList] = await Promise.all([
        apiFetch<AppContextPayload>("/context"),
        apiFetch<SemesterRead[]>("/semesters"),
      ]);
      setUser(ctx.user);
      setPolicyStatus(ctx.policy_status);
      setDepartments(ctx.departments ?? []);
      setAcademicYears(ctx.academic_years ?? []);
      setSemesters(semList);
      const storedId =
        typeof window !== "undefined" ? window.sessionStorage.getItem("dnu_fic_semester_id") : null;
      const validStored = storedId && semList.some((s) => s.id === storedId) ? storedId : null;
      setSelectedSemesterIdState(
        (prev) => prev || validStored || ctx.active_semester_id || semList[0]?.id || ""
      );
    } catch {
      setUser(null);
      setSemesters([]);
      setDepartments([]);
      setAcademicYears([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (pathname === "/login") {
      setLoading(false);
      return;
    }
    void refreshContext();
  }, [pathname, refreshContext]);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await apiFetch<{ access_token: string; user: UserSummary }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      setUser(res.user);
      await refreshContext();
    },
    [refreshContext]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignore logout error
    }
    setUser(null);
    setSemesters([]);
    setSelectedSemesterId("");
  }, [setSelectedSemesterId]);

  const value = useMemo(
    () => ({
      user,
      semesters,
      departments,
      academicYears,
      selectedSemesterId,
      setSelectedSemesterId,
      selectedWeekNo,
      setSelectedWeekNo,
      policyStatus,
      loading,
      login,
      logout,
      refreshContext,
    }),
    [user, semesters, departments, academicYears, selectedSemesterId, setSelectedSemesterId, selectedWeekNo, policyStatus, loading, login, logout, refreshContext]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
