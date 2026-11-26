import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, clearAdminStepUpToken, getAdminStepUpToken } from "../api/client";
import { ApiClientError, UserProfile } from "../api/types";
import { purgeAllWorkspaceSessionState } from "../workspace/security";

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isVerified: boolean;
  isAdmin: boolean;
  hasStepUp: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  markStepUpVerified: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null>(null);
  const [localStepUp, setLocalStepUp] = useState<boolean>(Boolean(getAdminStepUpToken()));

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async ({ signal }) => {
      try {
        const res = await apiClient.getMe(signal);
        return res.user ?? null;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false
  });

  const user = meQuery.data ?? null;

  // B15 + I11: Strictly clear TanStack Query cache & ALL V13 workspace memory/uploads/ObjectURLs on tenant change or logout
  useEffect(() => {
    const nextId = user?.id ?? null;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextId) {
      purgeAllWorkspaceSessionState();
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      clearAdminStepUpToken();
      setLocalStepUp(false);
    }
    prevUserIdRef.current = nextId;
  }, [user?.id, queryClient]);

  const refreshAuth = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  }, [queryClient]);

  const logout = useCallback(async () => {
    purgeAllWorkspaceSessionState();
    try {
      await apiClient.logout();
    } finally {
      purgeAllWorkspaceSessionState();
      clearAdminStepUpToken();
      setLocalStepUp(false);
      queryClient.clear();
      queryClient.setQueryData(["auth", "me"], null);
    }
  }, [queryClient]);

  const logoutAll = useCallback(async () => {
    purgeAllWorkspaceSessionState();
    try {
      await apiClient.logoutAll();
    } finally {
      purgeAllWorkspaceSessionState();
      clearAdminStepUpToken();
      setLocalStepUp(false);
      queryClient.clear();
      queryClient.setQueryData(["auth", "me"], null);
    }
  }, [queryClient]);

  const markStepUpVerified = useCallback(() => {
    setLocalStepUp(true);
    void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(() => {
    const verified = Boolean(user && Number(user.email_verified) === 1);
    return {
      user,
      isLoading: meQuery.isLoading,
      isAuthenticated: Boolean(user),
      isVerified: verified,
      isAdmin: Boolean(user && user.role === "admin" && verified),
      hasStepUp: Boolean(localStepUp || user?.stepup_verified),
      refreshAuth,
      logout,
      logoutAll,
      markStepUpVerified
    };
  }, [user, meQuery.isLoading, localStepUp, refreshAuth, logout, logoutAll, markStepUpVerified]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
