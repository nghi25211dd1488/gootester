import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { consoleApi, revokeAllTrackedObjectUrls } from "./api";
import { clearBootPromise, consumeBootPromise, getSyncBootPayload, refreshBootPromise } from "./boot";
import { ConsoleApiError, type ConsoleBootResponse, type UserProfile } from "./types";

export type ConsoleTheme = "light" | "dark";

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

export interface ConsoleAuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isLoggingOut: boolean;
  isAuthenticated: boolean;
  isVerified: boolean;
  isAdmin: boolean;
  defaultGoogleGroup: string;
  theme: ConsoleTheme;
  setTheme: (theme: ConsoleTheme) => void;
  toggleTheme: () => void;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<AuthActionResult>;
  logoutAll: () => Promise<AuthActionResult>;
  switchAccount: (preserveReturnPath?: string) => Promise<AuthActionResult>;
}

const AUTH_CHANNEL_NAME = "gootester_auth";
const ConsoleAuthContext = createContext<ConsoleAuthContextValue | null>(null);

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

export const ConsoleAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const initialSyncBoot = useRef<ConsoleBootResponse | null | undefined>(undefined);
  if (initialSyncBoot.current === undefined) {
    initialSyncBoot.current = getSyncBootPayload();
    if (initialSyncBoot.current) {
      const syncUser = initialSyncBoot.current.authenticated ? initialSyncBoot.current.user : null;
      queryClient.setQueryData(["console", "auth"], syncUser);
      if (initialSyncBoot.current.default_google_group) {
        queryClient.setQueryData(["console", "default_group"], initialSyncBoot.current.default_google_group);
      }
      if (initialSyncBoot.current.overview) {
        queryClient.setQueryData(["console", "overview"], initialSyncBoot.current.overview);
      }
      if (initialSyncBoot.current.plans) {
        queryClient.setQueryData(["console", "plans"], initialSyncBoot.current.plans);
      }
    }
  }
  const syncBoot = initialSyncBoot.current;
  const [user, setUser] = useState<UserProfile | null>(() =>
    syncBoot && syncBoot.authenticated ? syncBoot.user : null
  );
  const [defaultGoogleGroup, setDefaultGoogleGroup] = useState<string>(
    () => syncBoot?.default_google_group || ""
  );
  const [isLoading, setIsLoading] = useState<boolean>(() => !syncBoot);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [theme, setThemeState] = useState<ConsoleTheme>(() => {
    if (typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "dark") {
      return "dark";
    }
    return "light";
  });

  const loggingOutRef = useRef(false);
  const currentUserIdRef = useRef<string | null>(syncBoot && syncBoot.authenticated ? syncBoot.user?.id ?? null : null);

  const applyBootData = useCallback(
    (boot: ConsoleBootResponse) => {
      const nextUser = boot.authenticated ? boot.user : null;
      currentUserIdRef.current = nextUser?.id ?? null;
      setUser(nextUser);
      if (boot.default_google_group) {
        setDefaultGoogleGroup(boot.default_google_group);
        queryClient.setQueryData(["console", "default_group"], boot.default_google_group);
      }
      queryClient.setQueryData(["console", "auth"], nextUser);
      if (boot.overview) {
        queryClient.setQueryData(["console", "overview"], boot.overview);
      }
      if (boot.plans) {
        queryClient.setQueryData(["console", "plans"], boot.plans);
      }
    },
    [queryClient]
  );

  // Hydrate immediately from eager boot promise (skip when already synchronously hydrated from HTML data-gt-boot)
  useEffect(() => {
    if (syncBoot) return;
    let active = true;
    consumeBootPromise()
      .then((boot) => {
        if (!active || loggingOutRef.current) return;
        applyBootData(boot);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyBootData, syncBoot]);

  // Apply theme attribute strictly in memory (never browser storage)
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
    }
  }, [theme]);

  const setTheme = useCallback((next: ConsoleTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const refreshAuth = useCallback(async () => {
    if (loggingOutRef.current) return;
    try {
      const boot = await refreshBootPromise();
      if (!loggingOutRef.current) {
        applyBootData(boot);
      }
    } catch {
      // Keep current state on transient error
    }
  }, [applyBootData]);

  // Cross-tab BroadcastChannel + window focus session sync
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
        ch.onmessage = (ev) => {
          const msg = ev.data as { type?: string } | null;
          if (msg?.type === "logout" || msg?.type === "switch_account") {
            loggingOutRef.current = true;
            setIsLoggingOut(true);
            revokeAllTrackedObjectUrls();
            queryClient.clear();
            clearBootPromise();
            setUser(null);
            window.location.assign(msg.type === "switch_account" ? "/login?switch=1" : "/login");
          } else if (msg?.type === "auth_changed") {
            void refreshAuth();
          }
        };
      } catch {
        ch = null;
      }
    }

    const onFocus = () => {
      if (loggingOutRef.current) return;
      void consoleApi
        .getMe()
        .then((res) => {
          if (loggingOutRef.current) return;
          const nextUser = res.authenticated ? res.user : null;
          if (!nextUser && currentUserIdRef.current) {
            revokeAllTrackedObjectUrls();
            queryClient.clear();
            clearBootPromise();
            setUser(null);
            currentUserIdRef.current = null;
            return;
          }
          if (nextUser && currentUserIdRef.current && nextUser.id !== currentUserIdRef.current) {
            // Another tab signed into a different account: refresh full console data cleanly
            queryClient.clear();
            void refreshAuth();
            return;
          }
          if (nextUser) {
            setUser(nextUser);
            currentUserIdRef.current = nextUser.id;
          }
        })
        .catch(() => {
          // Ignore transient offline errors on focus
        });
    };

    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      if (ch) {
        try {
          ch.close();
        } catch {
          // ignore
        }
      }
    };
  }, [queryClient, refreshAuth]);

  const performSignOut = useCallback(
    async (kind: "single" | "all" | "switch", preserveReturnPath?: string): Promise<AuthActionResult> => {
      if (loggingOutRef.current) return { ok: true };
      loggingOutRef.current = true;
      setIsLoggingOut(true);
      try {
        if (kind === "all") {
          await consoleApi.logoutAll();
        } else {
          await consoleApi.logout();
        }
      } catch (err) {
        // Do NOT fake logout if server call failed!
        loggingOutRef.current = false;
        setIsLoggingOut(false);
        const message =
          err instanceof ConsoleApiError
            ? err.message
            : "Could not sign out right now. Check your connection and try again.";
        return { ok: false, error: message };
      }

      revokeAllTrackedObjectUrls();
      queryClient.clear();
      clearBootPromise();
      currentUserIdRef.current = null;
      setUser(null);

      broadcastAuthEvent(kind === "switch" ? "switch_account" : "logout");

      if (kind === "switch") {
        const nextQuery =
          preserveReturnPath && preserveReturnPath.startsWith("/") && !preserveReturnPath.startsWith("//")
            ? `&next=${encodeURIComponent(preserveReturnPath)}`
            : "";
        window.location.assign(`/login?switch=1${nextQuery}`);
      } else {
        window.location.assign("/login");
      }
      return { ok: true };
    },
    [queryClient]
  );

  const logout = useCallback(() => performSignOut("single"), [performSignOut]);
  const logoutAll = useCallback(() => performSignOut("all"), [performSignOut]);
  const switchAccount = useCallback(
    (preserveReturnPath?: string) => performSignOut("switch", preserveReturnPath),
    [performSignOut]
  );

  const value = useMemo<ConsoleAuthContextValue>(
    () => ({
      user,
      isLoading,
      isLoggingOut,
      isAuthenticated: Boolean(user),
      isVerified: Boolean(user?.email_verified),
      isAdmin: user?.role === "admin",
      defaultGoogleGroup,
      theme,
      setTheme,
      toggleTheme,
      refreshAuth,
      logout,
      logoutAll,
      switchAccount
    }),
    [user, isLoading, isLoggingOut, defaultGoogleGroup, theme, setTheme, toggleTheme, refreshAuth, logout, logoutAll, switchAccount]
  );

  return <ConsoleAuthContext.Provider value={value}>{children}</ConsoleAuthContext.Provider>;
};

export function useConsoleAuth(): ConsoleAuthContextValue {
  const ctx = useContext(ConsoleAuthContext);
  if (!ctx) {
    throw new Error("useConsoleAuth must be used inside ConsoleAuthProvider.");
  }
  return ctx;
}
