"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

export interface AppContextPayload {
  user: UserSummary;
  active_semester_id: string | null;
  active_semester_code: string | null;
  policy_status: Record<string, string>;
}

interface AuthContextValue {
  user: UserSummary | null;
  semesters: SemesterRead[];
  selectedSemesterId: string;
  setSelectedSemesterId: (id: string) => void;
  policyStatus: Record<string, string>;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshContext: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [semesters, setSemesters] = useState<SemesterRead[]>([]);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("");
  const [policyStatus, setPolicyStatus] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

  const refreshContext = useCallback(async () => {
    try {
      const [ctx, semList] = await Promise.all([
        apiFetch<AppContextPayload>("/context"),
        apiFetch<SemesterRead[]>("/semesters"),
      ]);
      setUser(ctx.user);
      setPolicyStatus(ctx.policy_status);
      setSemesters(semList);
      setSelectedSemesterId((prev) => prev || ctx.active_semester_id || semList[0]?.id || "");
    } catch {
      setUser(null);
      setSemesters([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext]);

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
  }, []);

  const value = useMemo(
    () => ({
      user,
      semesters,
      selectedSemesterId,
      setSelectedSemesterId,
      policyStatus,
      loading,
      login,
      logout,
      refreshContext,
    }),
    [user, semesters, selectedSemesterId, policyStatus, loading, login, logout, refreshContext]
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
