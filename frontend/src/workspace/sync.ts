/**
 * GOOtester V13 — Client Incremental Event Sync & Multi-Tab BroadcastChannel (V13-F)
 * ----------------------------------------------------------------------------------
 * - Incremental polling via `GET /api/app/workspace/events?after=<cursor>` every 12–18s (jittered)
 *   when tab is visible and online.
 * - Immediately pauses when `document.visibilityState === 'hidden'` or `navigator.onLine === false` (V13-140, V13-143).
 * - Immediate catch-up poll on focus / visibility visible / online reconnect.
 * - Exponential backoff honoring HTTP `429 Retry-After` capped at 60s (V13-141).
 * - Immediate polling halt on HTTP `401` triggering `S28` session recovery (V13-142).
 * - Handles `410 CURSOR_RESET_REQUIRED` via full bootstrap + active thread resync (V13-130).
 * - Tenant-opaque `BroadcastChannel('gootester_v13_sync')` carrying invalidation hints ONLY
 *   (zero PII, zero secrets, ignores foreign tenant hints — V13-139).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "../api/client";
import { ApiClientError } from "../api/types";
import type { WorkspaceEventItem } from "./types";
import { computeOpaqueTenantTag, registerWorkspacePurgeHandler } from "./security";

export const WORKSPACE_SYNC_CHANNEL = "gootester_v13_sync";
const MIN_POLL_MS = 12_000;
const MAX_POLL_MS = 18_000;
const MAX_BACKOFF_MS = 60_000;

export interface BroadcastSyncHint {
  type: "invalidate";
  tenant_tag: string;
  thread_id?: string | null;
  reason: string;
  ts: number;
}

export interface UseWorkspaceSyncOptions {
  enabled: boolean;
  userId: string | null | undefined;
  initialCursor: number;
  onEvents: (events: WorkspaceEventItem[], nextCursor: number) => void;
  onCursorResetRequired: () => Promise<number | void>;
  onRemoteHint: (hint: BroadcastSyncHint) => void;
  onSessionExpired: () => void;
}

export interface WorkspaceSyncState {
  isOnline: boolean;
  isStale: boolean;
  lastSyncedAt: string | null;
  degradedSources: string[];
  retryAfterSec: number | null;
  isPolling: boolean;
  syncNow: () => Promise<void>;
  broadcastHint: (reason: string, threadId?: string | null) => void;
  setCursor: (cursor: number) => void;
}

function nextJitteredDelayMs(): number {
  return MIN_POLL_MS + Math.floor(Math.random() * (MAX_POLL_MS - MIN_POLL_MS + 1));
}

export function useWorkspaceRealtimeSync(options: UseWorkspaceSyncOptions): WorkspaceSyncState {
  const {
    enabled,
    userId,
    initialCursor,
    onEvents,
    onCursorResetRequired,
    onRemoteHint,
    onSessionExpired
  } = options;

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine !== false : true
  );
  const [isStale, setIsStale] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [degradedSources, setDegradedSources] = useState<string[]>([]);
  const [retryAfterSec, setRetryAfterSec] = useState<number | null>(null);
  const [isPolling, setIsPolling] = useState<boolean>(false);

  const cursorRef = useRef<number>(Math.max(0, initialCursor));
  const backoffAttemptRef = useRef<number>(0);
  const haltedByAuthRef = useRef<boolean>(false);
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const tenantTag = computeOpaqueTenantTag(userId);

  const onEventsRef = useRef(onEvents);
  const onResetRef = useRef(onCursorResetRequired);
  const onHintRef = useRef(onRemoteHint);
  const onExpiredRef = useRef(onSessionExpired);
  onEventsRef.current = onEvents;
  onResetRef.current = onCursorResetRequired;
  onHintRef.current = onRemoteHint;
  onExpiredRef.current = onSessionExpired;

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (initialCursor > cursorRef.current) {
      cursorRef.current = initialCursor;
    }
  }, [initialCursor]);

  const setCursor = useCallback((cursor: number) => {
    if (Number.isFinite(cursor) && cursor >= 0) {
      cursorRef.current = cursor;
    }
  }, []);

  const broadcastHint = useCallback(
    (reason: string, threadId?: string | null) => {
      if (!tenantTag || !channelRef.current) return;
      try {
        const msg: BroadcastSyncHint = {
          type: "invalidate",
          tenant_tag: tenantTag,
          thread_id: threadId || null,
          reason: reason.slice(0, 48),
          ts: Date.now()
        };
        channelRef.current.postMessage(msg);
      } catch {
        // ignore closed channel errors
      }
    },
    [tenantTag]
  );

  const scheduleNext = useCallback(
    (overrideDelayMs?: number) => {
      clearScheduledTimer();
      if (!enabled || haltedByAuthRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const delay = overrideDelayMs !== undefined ? overrideDelayMs : nextJitteredDelayMs();
      timerRef.current = window.setTimeout(() => {
        void pollOnceRef.current();
      }, delay);
    },
    [enabled, clearScheduledTimer]
  );

  const pollOnce = useCallback(async () => {
    if (!enabled || haltedByAuthRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setIsOnline(false);
      setIsStale(true);
      clearScheduledTimer();
      return;
    }

    abortInFlight();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsPolling(true);

    try {
      const resp = await apiClient.getWorkspaceEvents({ after: cursorRef.current, limit: 50 }, ctrl.signal);
      if (ctrl.signal.aborted) return;

      backoffAttemptRef.current = 0;
      setRetryAfterSec(null);
      setIsOnline(true);
      setLastSyncedAt(resp.as_of || new Date().toISOString());
      setDegradedSources(resp.partial ? resp.degraded_sources || ["partial_source"] : []);
      setIsStale(Boolean(resp.partial));

      if (resp.next_cursor > cursorRef.current) {
        cursorRef.current = resp.next_cursor;
      }
      if (resp.events.length > 0) {
        onEventsRef.current(resp.events, resp.next_cursor);
      }

      if (resp.has_more) {
        // Drain next bounded batch promptly without stalling UI
        scheduleNext(300);
      } else {
        scheduleNext();
      }
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          haltedByAuthRef.current = true;
          clearScheduledTimer();
          abortInFlight();
          onExpiredRef.current();
          return;
        }
        if (err.status === 410 || err.code === "CURSOR_RESET_REQUIRED") {
          setIsStale(true);
          const freshCursor = await onResetRef.current();
          if (typeof freshCursor === "number" && Number.isFinite(freshCursor)) {
            cursorRef.current = freshCursor;
          }
          setIsStale(false);
          scheduleNext();
          return;
        }
        if (err.status === 429) {
          backoffAttemptRef.current = Math.min(backoffAttemptRef.current + 1, 5);
          const expMs = Math.min(MAX_BACKOFF_MS, 4000 * Math.pow(2, backoffAttemptRef.current));
          const headerMs = err.retryAfterSec ? Math.min(MAX_BACKOFF_MS, err.retryAfterSec * 1000) : 0;
          const waitMs = Math.max(expMs, headerMs);
          setRetryAfterSec(Math.ceil(waitMs / 1000));
          setIsStale(true);
          scheduleNext(waitMs);
          return;
        }
        if (err.status === 403) {
          // Stop aggressive retries on forbidden/disabled workspace
          setIsStale(true);
          clearScheduledTimer();
          return;
        }
      }

      // Transient network/5xx error: mark stale and exponential backoff capped at 60s
      backoffAttemptRef.current = Math.min(backoffAttemptRef.current + 1, 5);
      const waitMs = Math.min(MAX_BACKOFF_MS, 5000 * Math.pow(2, backoffAttemptRef.current));
      setIsStale(true);
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setIsOnline(false);
        clearScheduledTimer();
      } else {
        scheduleNext(waitMs);
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
      }
      setIsPolling(false);
    }
  }, [enabled, abortInFlight, clearScheduledTimer, scheduleNext]);

  const pollOnceRef = useRef(pollOnce);
  pollOnceRef.current = pollOnce;

  const syncNow = useCallback(async () => {
    clearScheduledTimer();
    haltedByAuthRef.current = false;
    await pollOnce();
  }, [clearScheduledTimer, pollOnce]);

  // Visibility, Focus, Online/Offline & Session Purge listeners
  useEffect(() => {
    if (!enabled) {
      clearScheduledTimer();
      abortInFlight();
      return;
    }

    haltedByAuthRef.current = false;
    scheduleNext();

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearScheduledTimer();
        abortInFlight();
      } else if (!haltedByAuthRef.current && (typeof navigator === "undefined" || navigator.onLine !== false)) {
        void pollOnceRef.current();
      }
    };

    const onFocus = () => {
      if (!haltedByAuthRef.current && document.visibilityState !== "hidden") {
        void pollOnceRef.current();
      }
    };

    const onOffline = () => {
      setIsOnline(false);
      setIsStale(true);
      clearScheduledTimer();
      abortInFlight();
    };

    const onOnline = () => {
      setIsOnline(true);
      if (!haltedByAuthRef.current) {
        void pollOnceRef.current();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    const unregisterPurge = registerWorkspacePurgeHandler(() => {
      haltedByAuthRef.current = true;
      clearScheduledTimer();
      abortInFlight();
      cursorRef.current = 0;
      if (channelRef.current) {
        try {
          channelRef.current.close();
        } catch {
          // ignore
        }
        channelRef.current = null;
      }
    });

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      unregisterPurge();
      clearScheduledTimer();
      abortInFlight();
    };
  }, [enabled, scheduleNext, clearScheduledTimer, abortInFlight]);

  // Tenant-opaque BroadcastChannel multi-tab invalidation (V13-139)
  useEffect(() => {
    if (!enabled || !tenantTag || typeof BroadcastChannel === "undefined") return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(WORKSPACE_SYNC_CHANNEL);
      channelRef.current = bc;
      bc.onmessage = (event: MessageEvent<unknown>) => {
        if (haltedByAuthRef.current) return;
        const data = event.data as Partial<BroadcastSyncHint> | null;
        if (!data || data.type !== "invalidate" || data.tenant_tag !== tenantTag) {
          // Ignore foreign user hints or malformed payloads
          return;
        }
        onHintRef.current({
          type: "invalidate",
          tenant_tag: tenantTag,
          thread_id: typeof data.thread_id === "string" ? data.thread_id : null,
          reason: typeof data.reason === "string" ? data.reason : "remote_update",
          ts: typeof data.ts === "number" ? data.ts : Date.now()
        });
      };
    } catch {
      bc = null;
    }

    return () => {
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      if (channelRef.current === bc) {
        channelRef.current = null;
      }
    };
  }, [enabled, tenantTag]);

  return {
    isOnline,
    isStale,
    lastSyncedAt,
    degradedSources,
    retryAfterSec,
    isPolling,
    syncNow,
    broadcastHint,
    setCursor
  };
}
