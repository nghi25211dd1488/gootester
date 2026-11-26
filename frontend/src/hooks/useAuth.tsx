import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, clearAdminStepUpToken, getAdminStepUpToken } from "../api/client";
import { ApiClientError, UserProfile } from "../api/types";

const AUTH_CHANNEL_NAME = "gootester_auth";

function broadcastAuthEvent(type: "logout" | "switch_account" | "auth_changed"): void {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
    ch.postMessage({ type, at: Date.now() });
    ch.close();
  } catch {
    // ignore in restricted environments
  }
}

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

function readEmbeddedHtmlAuthUser(): UserProfile | undefined {
  if (typeof document === "undefined") return undefined;
  const rootEl = document.getElementById("root");
  if (!rootEl) return undefined;
  const raw = rootEl.getAttribute("data-gt-auth");
  if (!raw) return undefined;
  rootEl.removeAttribute("data-gt-auth");
  try {
    const parsed = JSON.parse(raw) as UserProfile | null;
    if (parsed && typeof parsed === "object" && typeof parsed.id === "string") {
      return parsed;
    }
  } catch {
    // ignore malformed attribute
  }
  return undefined;
}

const initialEmbeddedAuthUser: UserProfile | undefined = readEmbeddedHtmlAuthUser();

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null>(initialEmbeddedAuthUser?.id ?? null);
  const [localStepUp, setLocalStepUp] = useState<boolean>(Boolean(getAdminStepUpToken()));

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    initialData: initialEmbeddedAuthUser,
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
    refetchOnWindowFocus: true
  });

  const user = meQuery.data ?? null;

  // Strictly clear TanStack Query cache & step-up state on tenant change or logout
  useEffect(() => {
    const nextId = user?.id ?? null;
    if (prevUserIdRef.current !== null && prevUserIdRef.current !== nextId) {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      clearAdminStepUpToken();
      setLocalStepUp(false);
    }
    prevUserIdRef.current = nextId;
  }, [user?.id, queryClient]);

  // Listen for cross-tab auth events on BroadcastChannel("gootester_auth")
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.onmessage = (ev) => {
        const msg = ev.data as { type?: string } | null;
        if (msg?.type === "logout" || msg?.type === "switch_account") {
          clearAdminStepUpToken();
          setLocalStepUp(false);
          queryClient.clear();
          queryClient.setQueryData(["auth", "me"], null);
          void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
        } else if (msg?.type === "auth_changed") {
          void queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
        }
      };
    } catch {
      ch = null;
    }
    return () => {
      if (ch) {
        try {
          ch.close();
        } catch {
          // ignore
        }
      }
    };
  }, [queryClient]);

  const refreshAuth = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  }, [queryClient]);

  const logout = useCallback(async () => {
    // Never swallow server failure: only clear local session & broadcast once logout succeeds
    await apiClient.logout();
    clearAdminStepUpToken();
    setLocalStepUp(false);
    queryClient.clear();
    queryClient.setQueryData(["auth", "me"], null);
    broadcastAuthEvent("logout");
  }, [queryClient]);

  const logoutAll = useCallback(async () => {
    // Never swallow server failure: only clear local session & broadcast once logoutAll succeeds
    await apiClient.logoutAll();
    clearAdminStepUpToken();
    setLocalStepUp(false);
    queryClient.clear();
    queryClient.setQueryData(["auth", "me"], null);
    broadcastAuthEvent("logout");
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
