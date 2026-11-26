/**
 * GOOtester V13 — Strict-CSP WAAPI Motion Engine (M01..M15)
 * ---------------------------------------------------------
 * Implements ADR-002 with ZERO inline style= attributes and ZERO element.style.* mutations:
 * - Pure Web Animations API (`element.animate(...)`) animating compositor properties only.
 * - Pre-sampled spring curve matching `design/tokens.json` (stiffness: 360, damping: 34, mass: 0.8).
 * - Central `MotionProvider` tracking all active `Animation` handles; immediate `.cancel()`
 *   on reduced-motion toggle, visibility hidden, offline, logout, route switch, or unmount.
 * - `Intl.Segmenter` grapheme streaming (`M01`) with `.ws-sr-only` single complete announcement,
 *   visual `aria-hidden` span, instant Skip button, and zero replay re-typing.
 * - Bounded LRU Set (`max 500`) preventing virtual-scroll remount re-animation (`V13-200`).
 * - Strictly once-per-grant celebration (`M06`) <= 500ms, never on pending/hold/replay.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { registerWorkspacePurgeHandler } from "./security";

export const MOTION_TOKENS = Object.freeze({
  micro: 120,
  message: 220,
  tool: 200,
  inspector: 300,
  morph: 380,
  typingPerGraphemeMs: 18,
  typingSingleCapMs: 900,
  typingMax: 1500,
  successCheckMs: 240,
  successBurstMs: 480,
  success: 740,
  progressMs: 180,
  qaProgressMs: 300,
  canvasSwitchMs: 180,
  statusPillMs: 180,
  spring: Object.freeze({
    stiffness: 360,
    damping: 34,
    mass: 0.8
  })
});

const EASE_OUT_STANDARD = "cubic-bezier(0.22, 1, 0.36, 1)";
const MAX_ANIMATED_LRU = 500;

/**
 * Analytically samples a damped harmonic spring (stiffness=360, damping=34, mass=0.8)
 * into discrete WAAPI keyframes for pure-compositor FLIP and reorder transitions.
 */
export function sampleSpringProgress(steps = 12): number[] {
  const { stiffness: k, damping: c, mass: m } = MOTION_TOKENS.spring;
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const durationSec = MOTION_TOKENS.morph / 1000;
  const values: number[] = [];

  for (let i = 0; i <= steps; i += 1) {
    if (i === 0) {
      values.push(0);
      continue;
    }
    if (i === steps) {
      values.push(1);
      continue;
    }
    const t = (i / steps) * durationSec;
    let disp: number;
    if (zeta < 1) {
      const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
      disp = Math.exp(-zeta * omega0 * t) * (Math.cos(omegaD * t) + ((zeta * omega0) / omegaD) * Math.sin(omegaD * t));
    } else {
      disp = Math.exp(-omega0 * t) * (1 + omega0 * t);
    }
    values.push(Number((1 - disp).toFixed(4)));
  }
  return values;
}

const SPRING_SAMPLES = sampleSpringProgress(10);

function canAnimate(el: Element | null | undefined): el is HTMLElement {
  return Boolean(el && typeof (el as HTMLElement).animate === "function");
}

function splitGraphemes(text: string, locale = "en"): string[] {
  if (!text) return [];
  try {
    const IntlAny = Intl as unknown as {
      Segmenter?: new (
        locales?: string | string[],
        options?: { granularity: "grapheme" | "word" | "sentence" }
      ) => { segment: (input: string) => Iterable<{ segment: string }> };
    };
    if (typeof IntlAny.Segmenter === "function") {
      const segmenter = new IntlAny.Segmenter(locale, { granularity: "grapheme" });
      const out: string[] = [];
      for (const seg of segmenter.segment(text)) {
        out.push(seg.segment);
      }
      return out;
    }
  } catch {
    // Fallback below
  }
  return Array.from(text);
}

export interface MotionContextValue {
  reducedMotion: boolean;
  settleMode: boolean;
  activeAnimationCount: () => number;
  cancelAllAnimations: () => void;
  hasAnimatedMessage: (messageId: string) => boolean;
  markMessageAnimated: (messageId: string) => void;
  hasCelebratedGrant: (eventId: string) => boolean;
  animateMessageEnter: (el: HTMLElement | null, messageId: string) => void;
  animateDialogEnter: (el: HTMLElement | null) => void;
  animateInspectorEnter: (el: HTMLElement | null, isMobile: boolean) => void;
  animateCanvasSwitch: (el: HTMLElement | null) => void;
  animateStatusPill: (el: HTMLElement | null) => void;
  playFlipMorph: (el: HTMLElement | null, fromRect: DOMRect | null) => void;
  animateProgressScale: (el: HTMLElement | null, fromRatio: number, toRatio: number, durationMs?: number) => void;
  animateSuccessCelebration: (
    checkPathEl: SVGPathElement | null,
    burstEl: HTMLElement | null,
    grantEventId: string
  ) => void;
}

const MotionContext = createContext<MotionContextValue | null>(null);

export interface MotionProviderProps {
  userReducedMotion: boolean;
  settleOverride?: boolean;
  children: React.ReactNode;
}

export const MotionProvider: React.FC<MotionProviderProps> = ({
  userReducedMotion,
  settleOverride = false,
  children
}) => {
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  const activeAnimsRef = useRef<Set<Animation>>(new Set());
  const animatedIdsRef = useRef<Set<string>>(new Set());
  const celebratedGrantsRef = useRef<Set<string>>(new Set());

  const reducedMotion = Boolean(osReducedMotion || userReducedMotion || settleOverride);

  const cancelAllAnimations = useCallback(() => {
    for (const anim of Array.from(activeAnimsRef.current)) {
      try {
        anim.cancel();
      } catch {
        // ignore already finished/cancelled animations
      }
      activeAnimsRef.current.delete(anim);
    }
  }, []);

  const trackAnimation = useCallback((anim: Animation | null | undefined) => {
    if (!anim) return;
    activeAnimsRef.current.add(anim);
    const cleanup = () => {
      activeAnimsRef.current.delete(anim);
    };
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
  }, []);

  // Listen to OS prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (ev: MediaQueryListEvent) => setOsReducedMotion(ev.matches);
    setOsReducedMotion(mq.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  // Apply html.ws-reduce-motion class & immediately cancel active WAAPI animations when reduced turns on
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("ws-reduce-motion", reducedMotion);
    }
    if (reducedMotion) {
      cancelAllAnimations();
    }
  }, [reducedMotion, cancelAllAnimations]);

  // Cancel active WAAPI animations on tab hide, offline, logout purge, or provider unmount
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") cancelAllAnimations();
    };
    const onOffline = () => cancelAllAnimations();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("offline", onOffline);
    const unregisterPurge = registerWorkspacePurgeHandler(() => {
      cancelAllAnimations();
      animatedIdsRef.current.clear();
      celebratedGrantsRef.current.clear();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("offline", onOffline);
      unregisterPurge();
      cancelAllAnimations();
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("ws-reduce-motion");
      }
    };
  }, [cancelAllAnimations]);

  const markMessageAnimated = useCallback((messageId: string) => {
    const set = animatedIdsRef.current;
    if (set.has(messageId)) return;
    set.add(messageId);
    if (set.size > MAX_ANIMATED_LRU) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
  }, []);

  const hasAnimatedMessage = useCallback((messageId: string) => animatedIdsRef.current.has(messageId), []);
  const hasCelebratedGrant = useCallback((eventId: string) => celebratedGrantsRef.current.has(eventId), []);

  const animateMessageEnter = useCallback(
    (el: HTMLElement | null, messageId: string) => {
      if (animatedIdsRef.current.has(messageId)) return;
      markMessageAnimated(messageId);
      if (reducedMotion || !canAnimate(el)) return;
      const anim = el.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: MOTION_TOKENS.message, easing: EASE_OUT_STANDARD }
      );
      trackAnimation(anim);
    },
    [reducedMotion, markMessageAnimated, trackAnimation]
  );

  const animateDialogEnter = useCallback(
    (el: HTMLElement | null) => {
      if (reducedMotion || !canAnimate(el)) return;
      const anim = el.animate(
        [
          { opacity: 0, transform: "scale(0.97)" },
          { opacity: 1, transform: "scale(1)" }
        ],
        { duration: MOTION_TOKENS.tool, easing: EASE_OUT_STANDARD }
      );
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const animateInspectorEnter = useCallback(
    (el: HTMLElement | null, isMobile: boolean) => {
      if (reducedMotion || !canAnimate(el)) return;
      const fromTransform = isMobile ? "translateY(100%)" : "translateX(16px)";
      const anim = el.animate(
        [
          { opacity: 0, transform: fromTransform },
          { opacity: 1, transform: "translate(0, 0)" }
        ],
        { duration: MOTION_TOKENS.inspector, easing: EASE_OUT_STANDARD }
      );
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const animateCanvasSwitch = useCallback(
    (el: HTMLElement | null) => {
      if (reducedMotion || !canAnimate(el)) return;
      const anim = el.animate([{ opacity: 0.25 }, { opacity: 1 }], {
        duration: MOTION_TOKENS.canvasSwitchMs,
        easing: "ease-out"
      });
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const animateStatusPill = useCallback(
    (el: HTMLElement | null) => {
      if (reducedMotion || !canAnimate(el)) return;
      const anim = el.animate(
        [
          { opacity: 0, transform: "translateY(-4px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: MOTION_TOKENS.statusPillMs, easing: "ease-out" }
      );
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const playFlipMorph = useCallback(
    (el: HTMLElement | null, fromRect: DOMRect | null) => {
      if (reducedMotion || !fromRect || !canAnimate(el)) return;
      const toRect = el.getBoundingClientRect();
      if (!toRect.width || !toRect.height) return;
      const dx = fromRect.left - toRect.left;
      const dy = fromRect.top - toRect.top;
      const sx = fromRect.width / toRect.width;
      const sy = fromRect.height / toRect.height;
      const keyframes = SPRING_SAMPLES.map((p) => {
        const inv = 1 - p;
        const curX = dx * inv;
        const curY = dy * inv;
        const curSx = 1 + (sx - 1) * inv;
        const curSy = 1 + (sy - 1) * inv;
        return {
          transform: `translate(${curX.toFixed(2)}px, ${curY.toFixed(2)}px) scale(${curSx.toFixed(4)}, ${curSy.toFixed(4)})`
        };
      });
      const anim = el.animate(keyframes, { duration: MOTION_TOKENS.morph, easing: "linear" });
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const animateProgressScale = useCallback(
    (el: HTMLElement | null, fromRatio: number, toRatio: number, durationMs: number = MOTION_TOKENS.progressMs) => {
      if (!canAnimate(el)) return;
      const clampedFrom = Math.max(0, Math.min(1, Number.isFinite(fromRatio) ? fromRatio : 0));
      const clampedTo = Math.max(0, Math.min(1, Number.isFinite(toRatio) ? toRatio : 0));
      const anim = el.animate(
        [{ transform: `scaleX(${clampedFrom})` }, { transform: `scaleX(${clampedTo})` }],
        {
          duration: reducedMotion ? 0 : Math.min(durationMs, MOTION_TOKENS.qaProgressMs),
          easing: EASE_OUT_STANDARD,
          fill: "forwards"
        }
      );
      trackAnimation(anim);
    },
    [reducedMotion, trackAnimation]
  );

  const animateSuccessCelebration = useCallback(
    (checkPathEl: SVGPathElement | null, burstEl: HTMLElement | null, grantEventId: string) => {
      if (!grantEventId || celebratedGrantsRef.current.has(grantEventId)) return;
      celebratedGrantsRef.current.add(grantEventId);
      if (reducedMotion) return;

      if (checkPathEl && typeof checkPathEl.animate === "function") {
        const anim = checkPathEl.animate(
          [{ strokeDashoffset: 48, opacity: 0.4 }, { strokeDashoffset: 0, opacity: 1 }],
          { duration: MOTION_TOKENS.successCheckMs, easing: EASE_OUT_STANDARD }
        );
        trackAnimation(anim);
      }
      if (burstEl && canAnimate(burstEl)) {
        const anim = burstEl.animate(
          [
            { opacity: 0, transform: "scale(0.65)" },
            { opacity: 1, transform: "scale(1.06)", offset: 0.45 },
            { opacity: 0, transform: "scale(1.18)" }
          ],
          { duration: MOTION_TOKENS.successBurstMs, easing: EASE_OUT_STANDARD }
        );
        trackAnimation(anim);
      }
    },
    [reducedMotion, trackAnimation]
  );

  const activeAnimationCount = useCallback(() => activeAnimsRef.current.size, []);

  const value = useMemo<MotionContextValue>(
    () => ({
      reducedMotion,
      settleMode: settleOverride,
      activeAnimationCount,
      cancelAllAnimations,
      hasAnimatedMessage,
      markMessageAnimated,
      hasCelebratedGrant,
      animateMessageEnter,
      animateDialogEnter,
      animateInspectorEnter,
      animateCanvasSwitch,
      animateStatusPill,
      playFlipMorph,
      animateProgressScale,
      animateSuccessCelebration
    }),
    [
      reducedMotion,
      settleOverride,
      activeAnimationCount,
      cancelAllAnimations,
      hasAnimatedMessage,
      markMessageAnimated,
      hasCelebratedGrant,
      animateMessageEnter,
      animateDialogEnter,
      animateInspectorEnter,
      animateCanvasSwitch,
      animateStatusPill,
      playFlipMorph,
      animateProgressScale,
      animateSuccessCelebration
    ]
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
};

export function useMotion(): MotionContextValue {
  const ctx = useContext(MotionContext);
  if (!ctx) {
    throw new Error("useMotion must be used inside MotionProvider");
  }
  return ctx;
}

/**
 * CSP-safe progress track animated strictly via WAAPI `scaleX` (zero inline `style={{ width }}`).
 */
export const WaapiProgressBar: React.FC<{
  ratio: number;
  label: string;
  indeterminate?: boolean;
  durationMs?: number;
}> = ({ ratio, label, indeterminate = false, durationMs = MOTION_TOKENS.progressMs }) => {
  const { animateProgressScale, reducedMotion } = useMotion();
  const fillRef = useRef<HTMLDivElement | null>(null);
  const prevRatioRef = useRef<number>(0);

  useEffect(() => {
    if (indeterminate) return;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
    animateProgressScale(fillRef.current, prevRatioRef.current, clamped, durationMs);
    prevRatioRef.current = clamped;
  }, [ratio, indeterminate, animateProgressScale, durationMs]);

  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0)) * 100);

  return (
    <div
      className={`ws-progress-track${indeterminate && !reducedMotion ? " ws-progress-indeterminate" : ""}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : pct}
    >
      <div ref={fillRef} className="ws-progress-fill" />
    </div>
  );
};

/**
 * M01 Welcome grapheme-cluster reveal component:
 * - Uses Intl.Segmenter (Vietnamese/Japanese safe) capped <= 900ms per message.
 * - Full accessible text is rendered ONCE in `.ws-sr-only` (zero per-character live spam).
 * - Visual streaming span is `aria-hidden="true"`, immediately interruptible via Skip button.
 * - Never streams on history replay, settle mode, or reduced motion.
 */
export const GraphemeStreamText: React.FC<{
  messageId: string;
  text: string;
  streamOnFirstVisit: boolean;
  locale?: string;
  skipLabel?: string;
}> = ({ messageId, text, streamOnFirstVisit, locale = "en", skipLabel = "Skip" }) => {
  const { reducedMotion, hasAnimatedMessage, markMessageAnimated } = useMotion();
  const graphemes = useMemo(() => splitGraphemes(text, locale), [text, locale]);
  const shouldStream =
    streamOnFirstVisit && !reducedMotion && !hasAnimatedMessage(`stream:${messageId}`) && graphemes.length > 1;

  const [visibleCount, setVisibleCount] = useState<number>(() => (shouldStream ? 1 : graphemes.length));
  const [skipped, setSkipped] = useState<boolean>(() => !shouldStream);

  useEffect(() => {
    if (!shouldStream || skipped || reducedMotion) {
      setVisibleCount(graphemes.length);
      markMessageAnimated(`stream:${messageId}`);
      return;
    }

    const stepMs = Math.max(
      12,
      Math.min(MOTION_TOKENS.typingPerGraphemeMs, Math.floor(MOTION_TOKENS.typingSingleCapMs / Math.max(1, graphemes.length)))
    );
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= MOTION_TOKENS.typingSingleCapMs) {
        setVisibleCount(graphemes.length);
        setSkipped(true);
        markMessageAnimated(`stream:${messageId}`);
        window.clearInterval(timer);
        return;
      }
      setVisibleCount((prev) => {
        const next = Math.min(graphemes.length, prev + Math.max(1, Math.ceil(graphemes.length / 40)));
        if (next >= graphemes.length) {
          setSkipped(true);
          markMessageAnimated(`stream:${messageId}`);
          window.clearInterval(timer);
        }
        return next;
      });
    }, stepMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [shouldStream, skipped, reducedMotion, graphemes.length, messageId, markMessageAnimated]);

  const isStreaming = !skipped && visibleCount < graphemes.length;

  return (
    <span className="ws-stream-wrap">
      <span className="ws-sr-only">{text}</span>
      <span aria-hidden="true">{isStreaming ? graphemes.slice(0, visibleCount).join("") : text}</span>
      {isStreaming ? (
        <button
          type="button"
          className="ws-skip-reveal"
          onClick={() => {
            setVisibleCount(graphemes.length);
            setSkipped(true);
            markMessageAnimated(`stream:${messageId}`);
          }}
        >
          {skipLabel}
        </button>
      ) : null}
    </span>
  );
};
