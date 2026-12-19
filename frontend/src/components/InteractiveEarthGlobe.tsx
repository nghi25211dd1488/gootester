import React, { useEffect, useRef, useState } from "react";
import { isLandCoordinate } from "./worldLandMask";
import type { ThreeEarthController } from "./three/ThreeEarthScene";

export interface InteractiveEarthGlobeProps {
  paused?: boolean;
  className?: string;
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const FALLBACK_SAMPLES = 2800;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const AXIAL_TILT_RAD = (14 * Math.PI) / 180;
const COS_TILT = Math.cos(AXIAL_TILT_RAD);
const SIN_TILT = Math.sin(AXIAL_TILT_RAD);
const ROTATION_RAD_PER_SEC = 0.14;
const DEFAULT_STATIC_ROT_Y = -0.45;
const FALLBACK_CSS_SIZE = 440;

let cachedFallbackLattice: readonly Vec3[] | null = null;

function getFallbackLattice(): readonly Vec3[] {
  if (cachedFallbackLattice) return cachedFallbackLattice;
  const pts: Vec3[] = [];
  for (let i = 0; i < FALLBACK_SAMPLES; i++) {
    const y = 1 - ((i + 0.5) / FALLBACK_SAMPLES) * 2;
    const latDeg = (Math.asin(y) * 180) / Math.PI;
    const rawLon = (GOLDEN_ANGLE * i * 180) / Math.PI;
    const lonDeg = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    if (isLandCoordinate(latDeg, lonDeg)) {
      const latRad = (latDeg * Math.PI) / 180;
      const lonRad = (lonDeg * Math.PI) / 180;
      const cosLat = Math.cos(latRad);
      pts.push({
        x: cosLat * Math.sin(lonRad),
        y: -Math.sin(latRad),
        z: cosLat * Math.cos(lonRad)
      });
    }
  }
  cachedFallbackLattice = pts;
  return pts;
}

function drawCanvas2dFallbackFrame(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  rotY: number
): void {
  const rect = canvas.getBoundingClientRect();
  const cssSize = rect.width > 0 ? Math.min(rect.width, rect.height || rect.width) : FALLBACK_CSS_SIZE;
  const dpr = typeof window !== "undefined" ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;
  const targetPx = Math.round(cssSize * dpr);
  if (canvas.width !== targetPx || canvas.height !== targetPx) {
    canvas.width = targetPx;
    canvas.height = targetPx;
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const cx = cssSize * 0.5;
  const cy = cssSize * 0.5;
  const radius = cssSize * 0.4;

  // Botanical emerald atmospheric halo
  const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, radius * 1.18);
  haloGrad.addColorStop(0, "rgba(29, 154, 85, 0.28)");
  haloGrad.addColorStop(0.55, "rgba(190, 249, 70, 0.16)");
  haloGrad.addColorStop(1, "rgba(190, 249, 70, 0)");
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  // Deep emerald obsidian planet core
  const baseGrad = ctx.createRadialGradient(
    cx - radius * 0.34,
    cy - radius * 0.34,
    radius * 0.08,
    cx,
    cy,
    radius * 1.05
  );
  baseGrad.addColorStop(0, "#19563B");
  baseGrad.addColorStop(0.45, "#0D3021");
  baseGrad.addColorStop(0.88, "#071B13");
  baseGrad.addColorStop(1, "#1D9A55");
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Landmass dots
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const lattice = getFallbackLattice();
  const dotR = Math.max(1.3, radius * 0.012);

  for (const pt of lattice) {
    const x1 = pt.x * cosY + pt.z * sinY;
    const z1 = -pt.x * sinY + pt.z * cosY;
    const y2 = pt.y * COS_TILT + z1 * SIN_TILT;
    const z2 = -pt.y * SIN_TILT + z1 * COS_TILT;
    if (z2 <= 0) continue;

    const alpha = 0.28 + 0.65 * z2;
    ctx.fillStyle = z2 > 0.65 ? `rgba(190, 249, 70, ${alpha.toFixed(2)})` : `rgba(110, 231, 183, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx + x1 * radius, cy + y2 * radius, dotR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rim highlight
  ctx.strokeStyle = "rgba(190, 249, 70, 0.55)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Interactive 3D Three.js WebGL Earth & Orbital Android Verification Network.
 * Lazily imports `vendor-three` so non-landing pages download 0 KB of Three.js
 * and `/` LCP paints immediately; falls back to 2D Canvas cleanly when WebGL is unavailable.
 */
export const InteractiveEarthGlobe: React.FC<InteractiveEarthGlobeProps> = ({
  paused = false,
  className = ""
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeCtrlRef = useRef<ThreeEarthController | null>(null);
  const fallbackRotYRef = useRef<number>(DEFAULT_STATIC_ROT_Y);
  const fallbackCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const dragStateRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0
  });
  const [isDragging, setIsDragging] = useState(false);
  const [engine, setEngine] = useState<"loading" | "threejs" | "canvas2d">("loading");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => {
      setPrefersReducedMotion(ev.matches);
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  const effectivePaused = paused || prefersReducedMotion;
  const effectivePausedRef = useRef(effectivePaused);
  effectivePausedRef.current = effectivePaused;

  useEffect(() => {
    threeCtrlRef.current?.setPaused(effectivePaused);
  }, [effectivePaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let cancelled = false;
    let fallbackRafId: number | null = null;
    let lastTs: number | null = null;

    const startCanvas2dFallback = () => {
      if (cancelled) return;
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext("2d");
      } catch {
        ctx = null;
      }
      fallbackCtxRef.current = ctx;
      setEngine("canvas2d");
      if (!ctx) return;

      drawCanvas2dFallbackFrame(canvas, ctx, fallbackRotYRef.current);

      const step = (ts: number) => {
        if (cancelled) return;
        if (lastTs !== null && !effectivePausedRef.current && !dragStateRef.current.active) {
          const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
          fallbackRotYRef.current += ROTATION_RAD_PER_SEC * dt;
          drawCanvas2dFallbackFrame(canvas, ctx, fallbackRotYRef.current);
        }
        lastTs = ts;
        fallbackRafId = window.requestAnimationFrame(step);
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        fallbackRafId = window.requestAnimationFrame(step);
      }
    };

    // IMPORTANT: Check WebGL runtime capability BEFORE downloading vendor-three (556 KB),
    // and never call getContext("2d") on this canvas before attempting WebGL.
    const hasWebGlRuntime =
      typeof window !== "undefined" &&
      (typeof window.WebGL2RenderingContext !== "undefined" ||
        typeof window.WebGLRenderingContext !== "undefined");

    if (!hasWebGlRuntime) {
      startCanvas2dFallback();
      return () => {
        cancelled = true;
        if (fallbackRafId !== null && typeof window !== "undefined") {
          window.cancelAnimationFrame(fallbackRafId);
        }
      };
    }

    void import("./three/ThreeEarthScene")
      .then(({ mountThreeEarthScene }) => {
        if (cancelled) return;
        const controller = mountThreeEarthScene(canvas, effectivePausedRef.current);
        if (controller) {
          threeCtrlRef.current = controller;
          setEngine("threejs");
        } else {
          startCanvas2dFallback();
        }
      })
      .catch(() => {
        startCanvas2dFallback();
      });

    return () => {
      cancelled = true;
      if (fallbackRafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(fallbackRafId);
      }
      threeCtrlRef.current?.dispose();
      threeCtrlRef.current = null;
    };
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    dragStateRef.current = { active: true, lastX: event.clientX, lastY: event.clientY };
    setIsDragging(true);
    threeCtrlRef.current?.setDragging(true);
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures in non-browser tests
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      threeCtrlRef.current?.setHoverOffset(nx, ny);
    }

    if (!dragStateRef.current.active) return;
    const deltaX = event.clientX - dragStateRef.current.lastX;
    const deltaY = event.clientY - dragStateRef.current.lastY;
    dragStateRef.current.lastX = event.clientX;
    dragStateRef.current.lastY = event.clientY;

    if (threeCtrlRef.current) {
      threeCtrlRef.current.addDragDelta(deltaX, deltaY);
    } else if (fallbackCtxRef.current && canvasRef.current) {
      fallbackRotYRef.current += deltaX * 0.0085;
      drawCanvas2dFallbackFrame(canvasRef.current, fallbackCtxRef.current, fallbackRotYRef.current);
    }
  };

  const endPointerDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    threeCtrlRef.current?.setDragging(false);
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }
    } catch {
      // Ignore synthetic pointer release failures
    }
  };

  const handlePointerLeave = () => {
    threeCtrlRef.current?.setHoverOffset(0, 0);
  };

  const classes = ["gt-lp-globe-canvas", ...className.split(/\s+/).filter(Boolean)]
    .filter((token, idx, arr) => arr.indexOf(token) === idx)
    .join(" ");

  return (
    <canvas
      ref={canvasRef}
      width={840}
      height={840}
      className={classes}
      data-paused={paused ? "true" : "false"}
      data-dragging={isDragging ? "true" : "false"}
      data-engine={engine}
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointerDrag}
      onPointerCancel={endPointerDrag}
      onPointerLeave={handlePointerLeave}
    />
  );
};

export default InteractiveEarthGlobe;
