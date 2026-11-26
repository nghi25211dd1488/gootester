/**
 * GOOtester V13 — CSP-Safe Bounded Windowed Message List (V13-144..145, V13-188, V13-200)
 * --------------------------------------------------------------------------------------
 * - ZERO inline style= attributes (strict `style-src 'self'` compliant).
 * - Renders a bounded active slice (`WINDOW_SIZE = 60` messages max) even when given 10,000+
 *   messages, keeping DOM node count strictly bounded (< 1,500 nodes) with zero remount re-animation.
 * - Captures topmost visible message anchor before prepending older history and synchronously
 *   restores `scrollTop` in `useLayoutEffect` so reading older history never jumps (V13-144).
 * - Only auto-scrolls on new incoming message when user is within 96px of bottom; otherwise shows
 *   an accessible "New update ↓" pill (M02, V13-188).
 * - Exposes explicit keyboard-navigable "Load earlier messages" / "Show newer messages" buttons
 *   plus IntersectionObserver sentinels and a single polite live region (V13-145, V13-191).
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { WorkspaceLocale, WorkspaceMessageEnvelope } from "./types";
import { formatShortDate } from "./i18n";
import { useMotion } from "./motion";

export const WORKSPACE_WINDOW_SIZE = 60;
const WINDOW_STEP = 30;
const BOTTOM_STICKY_PX = 96;

export interface MessageListProps {
  threadId: string;
  messages: WorkspaceMessageEnvelope[];
  hasMoreOlderOnServer: boolean;
  loadingOlder: boolean;
  onLoadOlderFromServer: () => Promise<void>;
  renderMessage: (msg: WorkspaceMessageEnvelope, indexInWindow: number, isLatest: boolean) => React.ReactNode;
  topSlot?: React.ReactNode;
  bottomSlot?: React.ReactNode;
  loadEarlierLabel: string;
  showNewerLabel: string;
  newUpdatePillLabel: string;
  locale?: WorkspaceLocale;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

interface ScrollAnchorSnapshot {
  messageId: string;
  prevTop: number;
}

export const MessageList: React.FC<MessageListProps> = ({
  threadId,
  messages,
  hasMoreOlderOnServer,
  loadingOlder,
  onLoadOlderFromServer,
  renderMessage,
  topSlot,
  bottomSlot,
  loadEarlierLabel,
  showNewerLabel,
  newUpdatePillLabel,
  locale = "en",
  scrollContainerRef
}) => {
  const { animateCanvasSwitch, reducedMotion } = useMotion();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<ScrollAnchorSnapshot | null>(null);
  const perThreadScrollRef = useRef<Map<string, number>>(new Map());
  const prevThreadIdRef = useRef<string>(threadId);
  const prevTailIdRef = useRef<string | null>(null);
  const nearBottomRef = useRef<boolean>(true);
  const hasInitialScrolledRef = useRef<boolean>(false);
  const userScrolledUpRef = useRef<boolean>(false);
  const lastScrollTopRef = useRef<number>(0);

  // Sliding window end index into `messages` (defaults to tail of array)
  const [windowEnd, setWindowEnd] = useState<number>(messages.length);
  const [pinnedToTail, setPinnedToTail] = useState<boolean>(true);
  const [unseenNewCount, setUnseenNewCount] = useState<number>(0);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");

  const total = messages.length;
  const effectiveEnd = pinnedToTail ? total : Math.min(total, Math.max(WORKSPACE_WINDOW_SIZE, windowEnd));
  const effectiveStart = Math.max(0, effectiveEnd - WORKSPACE_WINDOW_SIZE);

  // Scroll to bottom once on initial mount for long histories (useEffect ensures parent scrollContainerRef is attached — V13-145, V13-200)
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller || hasInitialScrolledRef.current || total === 0) return;
    hasInitialScrolledRef.current = true;
    if (total > WORKSPACE_WINDOW_SIZE && scroller.scrollHeight > scroller.clientHeight && scroller.scrollTop === 0) {
      scroller.scrollTop = scroller.scrollHeight;
      lastScrollTopRef.current = scroller.scrollTop;
    }
  }, [total, scrollContainerRef]);

  const visibleMessages = useMemo(
    () => messages.slice(effectiveStart, effectiveEnd),
    [messages, effectiveStart, effectiveEnd]
  );

  const hasOlderLocal = effectiveStart > 0;
  const hasNewerLocal = effectiveEnd < total;
  const canLoadEarlier = hasOlderLocal || hasMoreOlderOnServer;

  // Save & restore scroll position across thread switches (M11)
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (prevThreadIdRef.current !== threadId) {
      if (scroller) {
        perThreadScrollRef.current.set(prevThreadIdRef.current, scroller.scrollTop);
      }
      prevThreadIdRef.current = threadId;
      setPinnedToTail(true);
      setWindowEnd(messages.length);
      setUnseenNewCount(0);
      prevTailIdRef.current = messages.length > 0 ? messages[messages.length - 1]!.id : null;
      animateCanvasSwitch(contentRef.current);

      requestAnimationFrame(() => {
        const el = scrollContainerRef.current;
        if (!el) return;
        const saved = perThreadScrollRef.current.get(threadId);
        if (saved !== undefined) {
          el.scrollTop = saved;
        } else {
          el.scrollTop = el.scrollHeight;
        }
      });
    }
  }, [threadId, messages.length, animateCanvasSwitch, scrollContainerRef]);

  // Track user's distance from bottom
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const onScroll = () => {
      if (scroller.scrollTop < lastScrollTopRef.current - 4) {
        userScrolledUpRef.current = true;
      }
      lastScrollTopRef.current = scroller.scrollTop;
      const dist = scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
      const isNear = dist <= BOTTOM_STICKY_PX;
      nearBottomRef.current = isNear;
      if (isNear && !hasNewerLocal) {
        userScrolledUpRef.current = false;
        setUnseenNewCount(0);
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [scrollContainerRef, hasNewerLocal]);

  // Capture topmost visible message anchor before prepending older rows
  const captureTopAnchor = useCallback(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const scrollerTop = scroller.getBoundingClientRect().top;
    const nodes = scroller.querySelectorAll<HTMLElement>("[data-ws-msg-id]");
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom >= scrollerTop + 2) {
        const id = node.getAttribute("data-ws-msg-id");
        if (id) {
          anchorRef.current = { messageId: id, prevTop: rect.top };
        }
        return;
      }
    }
  }, [scrollContainerRef]);

  // Restore scroll anchor synchronously after prepending older messages (V13-144)
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const scroller = scrollContainerRef.current;
    if (!anchor || !scroller) return;
    anchorRef.current = null;
    const safeId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(anchor.messageId)
        : anchor.messageId.replace(/["\\]/g, "\\$&");
    const target = scroller.querySelector<HTMLElement>(`[data-ws-msg-id="${safeId}"]`);
    if (!target) return;
    const newTop = target.getBoundingClientRect().top;
    const delta = newTop - anchor.prevTop;
    if (Math.abs(delta) > 0.5) {
      scroller.scrollTop += delta;
    }
  }, [effectiveStart, messages.length, scrollContainerRef]);

  // Handle new tail message arrival (M02 auto-scroll <= 96px or show "New update ↓" pill)
  useEffect(() => {
    const tail = messages.length > 0 ? messages[messages.length - 1] : null;
    if (!tail) return;
    if (prevTailIdRef.current && prevTailIdRef.current !== tail.id) {
      // Announce single completed summary politely for screen readers (V13-191)
      if (tail.safe_text) {
        setLiveAnnouncement(tail.safe_text.slice(0, 220));
      }
      const scroller = scrollContainerRef.current;
      const shouldStick =
        pinnedToTail &&
        (tail.author_kind === "customer" ||
          !scroller ||
          nearBottomRef.current ||
          scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight) <= BOTTOM_STICKY_PX);

      if (shouldStick) {
        nearBottomRef.current = true;
        setWindowEnd(messages.length);
        setUnseenNewCount(0);
        if (scroller) {
          if (typeof scroller.scrollTo === "function") {
            scroller.scrollTo({
              top: scroller.scrollHeight,
              behavior: reducedMotion ? "auto" : "smooth"
            });
          } else {
            scroller.scrollTop = scroller.scrollHeight;
          }
        }
      } else {
        setUnseenNewCount((c) => c + 1);
      }
    }
    prevTailIdRef.current = tail.id;
  }, [messages, pinnedToTail, reducedMotion, scrollContainerRef]);

  const handleLoadEarlier = useCallback(async () => {
    captureTopAnchor();
    if (hasOlderLocal) {
      setPinnedToTail(false);
      setWindowEnd((prev) => Math.max(WORKSPACE_WINDOW_SIZE, prev - WINDOW_STEP));
      return;
    }
    if (hasMoreOlderOnServer && !loadingOlder) {
      await onLoadOlderFromServer();
    }
  }, [captureTopAnchor, hasOlderLocal, hasMoreOlderOnServer, loadingOlder, onLoadOlderFromServer]);

  const handleShowNewer = useCallback(() => {
    const nextEnd = Math.min(total, effectiveEnd + WINDOW_STEP);
    setWindowEnd(nextEnd);
    if (nextEnd >= total) {
      setPinnedToTail(true);
      setUnseenNewCount(0);
    }
  }, [total, effectiveEnd]);

  const handleJumpToLatest = useCallback(() => {
    setPinnedToTail(true);
    setWindowEnd(messages.length);
    setUnseenNewCount(0);
    requestAnimationFrame(() => {
      const scroller = scrollContainerRef.current;
      if (scroller) {
        if (typeof scroller.scrollTo === "function") {
          scroller.scrollTo({ top: scroller.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
        } else {
          scroller.scrollTop = scroller.scrollHeight;
        }
      }
    });
  }, [messages.length, reducedMotion, scrollContainerRef]);

  // Passive IntersectionObserver sentinel for effortless scrolling through large histories
  useEffect(() => {
    if (!canLoadEarlier || typeof IntersectionObserver === "undefined") return;
    const sentinel = topSentinelRef.current;
    const scroller = scrollContainerRef.current;
    if (!sentinel || !scroller) return;

    const obs = new IntersectionObserver(
      (entries) => {
        const hit = entries[0]?.isIntersecting;
        if (hit && userScrolledUpRef.current && scroller.scrollTop < 120 && !loadingOlder) {
          userScrolledUpRef.current = false;
          void handleLoadEarlier();
        }
      },
      { root: scroller, rootMargin: "40px 0px 0px 0px", threshold: 0.01 }
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [canLoadEarlier, loadingOlder, handleLoadEarlier, scrollContainerRef]);

  // Group by calendar date for subtle Studio Chat date dividers
  let lastDateLabel = "";

  return (
    <div ref={contentRef} className="ws-content" role="log" aria-label="Conversation messages" aria-relevant="additions">
      <div className="ws-sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {canLoadEarlier ? (
        <div ref={topSentinelRef} className="ws-window-bar">
          <button
            type="button"
            className="ws-chip"
            disabled={loadingOlder}
            onClick={() => void handleLoadEarlier()}
          >
            {loadingOlder
              ? "Loading earlier messages…"
              : `${loadEarlierLabel}${hasOlderLocal ? ` (${effectiveStart} older)` : ""}`}
          </button>
        </div>
      ) : null}

      {topSlot}

      {visibleMessages.map((msg, idx) => {
        const dateLabel = formatShortDate(msg.created_at, locale);
        const showDate = dateLabel && dateLabel !== lastDateLabel;
        if (showDate) lastDateLabel = dateLabel;
        const isLatest = effectiveStart + idx === total - 1;

        return (
          <React.Fragment key={msg.id}>
            {showDate ? <div className="ws-date-divider">{dateLabel}</div> : null}
            <div data-ws-msg-id={msg.id} data-ws-seq={msg.seq}>
              {renderMessage(msg, idx, isLatest)}
            </div>
          </React.Fragment>
        );
      })}

      {hasNewerLocal ? (
        <div className="ws-window-bar">
          <button type="button" className="ws-chip" onClick={handleShowNewer}>
            {showNewerLabel} ({total - effectiveEnd} newer)
          </button>
        </div>
      ) : null}

      {bottomSlot}

      {unseenNewCount > 0 ? (
        <button
          type="button"
          className="ws-new-update-pill"
          onClick={handleJumpToLatest}
          aria-label={`${newUpdatePillLabel} (${unseenNewCount}) — jump to latest`}
        >
          {newUpdatePillLabel}
        </button>
      ) : null}
    </div>
  );
};
