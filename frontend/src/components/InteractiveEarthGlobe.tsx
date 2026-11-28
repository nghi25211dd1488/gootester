import React, { useEffect, useRef, useState } from "react";
import { isLandCoordinate } from "./worldLandMask";

export interface InteractiveEarthGlobeProps {
  paused?: boolean;
  className?: string;
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface ArcSample extends Vec3 {
  readonly t: number;
  readonly altScale: number;
}

interface HubPoint {
  readonly name: string;
  readonly vec: Vec3;
  readonly phase: number;
}

const FIBONACCI_SAMPLES = 5200;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const AXIAL_TILT_RAD = (15 * Math.PI) / 180;
const COS_TILT = Math.cos(AXIAL_TILT_RAD);
const SIN_TILT = Math.sin(AXIAL_TILT_RAD);
const ROTATION_RAD_PER_SEC = 0.16;
const DEFAULT_STATIC_ROT_Y = -0.35;
const FALLBACK_CSS_SIZE = 420;
const ARC_STEPS = 40;

const LIGHT_LEN = Math.hypot(-0.42, -0.48, 0.77);
const LIGHT_X = -0.42 / LIGHT_LEN;
const LIGHT_Y = -0.48 / LIGHT_LEN;
const LIGHT_Z = 0.77 / LIGHT_LEN;

function latLonToVec3(latDeg: number, lonDeg: number): Vec3 {
  const latRad = (latDeg * Math.PI) / 180;
  const lonRad = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  return {
    x: cosLat * Math.sin(lonRad),
    y: -Math.sin(latRad),
    z: cosLat * Math.cos(lonRad)
  };
}

function buildFibonacciLandLattice(): readonly Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < FIBONACCI_SAMPLES; i++) {
    const y = 1 - ((i + 0.5) / FIBONACCI_SAMPLES) * 2;
    const latDeg = (Math.asin(y) * 180) / Math.PI;
    const rawLon = (GOLDEN_ANGLE * i * 180) / Math.PI;
    const lonDeg = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    if (isLandCoordinate(latDeg, lonDeg)) {
      points.push(latLonToVec3(latDeg, lonDeg));
    }
  }
  return points;
}

function buildGraticulePolylines(): readonly (readonly Vec3[])[] {
  const lines: Vec3[][] = [];
  for (const lat of [-60, -30, 0, 30, 60]) {
    const ring: Vec3[] = [];
    for (let lon = -180; lon <= 180; lon += 6) {
      ring.push(latLonToVec3(lat, lon));
    }
    lines.push(ring);
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const meridian: Vec3[] = [];
    for (let lat = -84; lat <= 84; lat += 6) {
      meridian.push(latLonToVec3(lat, lon));
    }
    lines.push(meridian);
  }
  return lines;
}

const HUB_DEFINITIONS = [
  { id: "sf", name: "San Francisco", lat: 37.7749, lon: -122.4194 },
  { id: "nyc", name: "New York", lat: 40.7128, lon: -74.006 },
  { id: "gru", name: "São Paulo", lat: -23.5505, lon: -46.6333 },
  { id: "lhr", name: "London", lat: 51.5074, lon: -0.1278 },
  { id: "ber", name: "Berlin", lat: 52.52, lon: 13.405 },
  { id: "blr", name: "Bengaluru", lat: 12.9716, lon: 77.5946 },
  { id: "sgn", name: "Ho Chi Minh City", lat: 10.8231, lon: 106.6297 },
  { id: "tyo", name: "Tokyo", lat: 35.6762, lon: 139.6503 },
  { id: "syd", name: "Sydney", lat: -33.8688, lon: 151.2093 }
] as const;

const DEVELOPER_HUBS: readonly HubPoint[] = HUB_DEFINITIONS.map((hub, idx) => ({
  name: hub.name,
  vec: latLonToVec3(hub.lat, hub.lon),
  phase: idx * 0.72
}));

const HUB_BY_ID = new Map<string, Vec3>(
  HUB_DEFINITIONS.map((hub) => [hub.id, latLonToVec3(hub.lat, hub.lon)])
);

function buildGreatCircleArc(fromId: string, toId: string): readonly ArcSample[] {
  const a = HUB_BY_ID.get(fromId);
  const b = HUB_BY_ID.get(toId);
  if (!a || !b) return [];
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const samples: ArcSample[] = [];
  for (let i = 0; i <= ARC_STEPS; i++) {
    const t = i / ARC_STEPS;
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-4) {
      x = a.x + (b.x - a.x) * t;
      y = a.y + (b.y - a.y) * t;
      z = a.z + (b.z - a.z) * t;
      const len = Math.hypot(x, y, z) || 1;
      x /= len;
      y /= len;
      z /= len;
    } else {
      const k0 = Math.sin((1 - t) * omega) / sinOmega;
      const k1 = Math.sin(t * omega) / sinOmega;
      x = a.x * k0 + b.x * k1;
      y = a.y * k0 + b.y * k1;
      z = a.z * k0 + b.z * k1;
    }
    samples.push({
      x,
      y,
      z,
      t,
      altScale: 1 + 0.07 * Math.sin(Math.PI * t)
    });
  }
  return samples;
}

const LAND_LATTICE = buildFibonacciLandLattice();
const GRATICULE_LINES = buildGraticulePolylines();
const GREAT_CIRCLE_ARCS: readonly (readonly ArcSample[])[] = [
  buildGreatCircleArc("sf", "lhr"),
  buildGreatCircleArc("gru", "ber"),
  buildGreatCircleArc("blr", "tyo")
];

function rotateAndTilt(p: Vec3, cosY: number, sinY: number): Vec3 {
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;
  const y1 = p.y;
  return {
    x: x1,
    y: y1 * COS_TILT + z1 * SIN_TILT,
    z: -y1 * SIN_TILT + z1 * COS_TILT
  };
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  ctx.save();
  ctx.translate(cx, cy + radius * 0.94);
  ctx.scale(1, 0.21);
  const shadowGrad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 0.88);
  shadowGrad.addColorStop(0, "rgba(38, 74, 48, 0.2)");
  shadowGrad.addColorStop(0.55, "rgba(116, 148, 78, 0.09)");
  shadowGrad.addColorStop(1, "rgba(248, 250, 247, 0)");
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawClaySphereBase(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  const baseGrad = ctx.createRadialGradient(
    cx - radius * 0.34,
    cy - radius * 0.36,
    radius * 0.06,
    cx + radius * 0.06,
    cy + radius * 0.08,
    radius * 1.15
  );
  baseGrad.addColorStop(0, "#F7FBF1");
  baseGrad.addColorStop(0.28, "#E4F0CD");
  baseGrad.addColorStop(0.6, "#CDE1A9");
  baseGrad.addColorStop(0.87, "#ACC782");
  baseGrad.addColorStop(1, "#C3D99D");

  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Inner limb vignette for clay volumetric falloff
  const limbGrad = ctx.createRadialGradient(
    cx - radius * 0.14,
    cy - radius * 0.14,
    radius * 0.58,
    cx,
    cy,
    radius
  );
  limbGrad.addColorStop(0, "rgba(22, 51, 39, 0)");
  limbGrad.addColorStop(0.84, "rgba(22, 51, 39, 0.035)");
  limbGrad.addColorStop(1, "rgba(22, 51, 39, 0.1)");
  ctx.fillStyle = limbGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Soft top-left crescent studio softbox sheen
  const specularGrad = ctx.createRadialGradient(
    cx - radius * 0.44,
    cy - radius * 0.46,
    0,
    cx - radius * 0.44,
    cy - radius * 0.46,
    radius * 0.52
  );
  specularGrad.addColorStop(0, "rgba(255, 255, 255, 0.36)");
  specularGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.12)");
  specularGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = specularGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawGraticule(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cosY: number,
  sinY: number
): void {
  ctx.strokeStyle = "rgba(22, 51, 39, 0.045)";
  ctx.lineWidth = 0.9;
  for (const line of GRATICULE_LINES) {
    let drawing = false;
    ctx.beginPath();
    for (const pt of line) {
      const p = rotateAndTilt(pt, cosY, sinY);
      if (p.z > 0.01) {
        const sx = cx + p.x * radius;
        const sy = cy + p.y * radius;
        if (!drawing) {
          ctx.moveTo(sx, sy);
          drawing = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  }
}

function drawLandmassDots(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cosY: number,
  sinY: number
): void {
  const baseDotRadius = Math.max(1.35, radius * 0.0118);
  for (const pt of LAND_LATTICE) {
    const p = rotateAndTilt(pt, cosY, sinY);
    if (p.z <= -0.02) continue;

    const dx = p.x * radius;
    const dy = p.y * radius;
    const sx = cx + dx;
    const sy = cy + dy;

    const zClamped = Math.max(0, p.z);
    const ndotl = Math.max(0, p.x * LIGHT_X + p.y * LIGHT_Y + p.z * LIGHT_Z);
    const r = baseDotRadius * (0.76 + 0.24 * zClamped);
    const foreshorten = Math.max(0.36, zClamped);
    const alpha = Math.min(
      0.78,
      Math.max(0.14, 0.14 + 0.64 * Math.pow(zClamped, 0.72) * (0.64 + 0.36 * ndotl))
    );

    const red = Math.round(38 - 11 * ndotl);
    const green = Math.round(84 - 17 * ndotl);
    const blue = Math.round(56 - 12 * ndotl);
    ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;

    ctx.beginPath();
    // Orient major axis tangentially and foreshorten radially toward the spherical horizon
    ctx.ellipse(sx, sy, r, r * foreshorten, Math.atan2(dy, dx) + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGreatCircleArcsAndHubs(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cosY: number,
  sinY: number,
  elapsedSec: number,
  isStatic: boolean
): void {
  for (let arcIdx = 0; arcIdx < GREAT_CIRCLE_ARCS.length; arcIdx++) {
    const arc = GREAT_CIRCLE_ARCS[arcIdx];
    if (!arc || arc.length === 0) continue;

    let prevVisible: { sx: number; sy: number; z: number } | null = null;
    for (const sample of arc) {
      const p = rotateAndTilt(sample, cosY, sinY);
      if (p.z > 0.02) {
        const sx = cx + p.x * radius * sample.altScale;
        const sy = cy + p.y * radius * sample.altScale;
        if (prevVisible) {
          const avgZ = (prevVisible.z + p.z) * 0.5;
          const horizonFade = Math.min(1, Math.max(0, (avgZ - 0.02) / 0.28));
          ctx.strokeStyle = `rgba(27, 67, 44, ${(0.24 * horizonFade).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(prevVisible.sx, prevVisible.sy);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
        prevVisible = { sx, sy, z: p.z };
      } else {
        prevVisible = null;
      }
    }

    const pulseT = isStatic
      ? 0.32 + arcIdx * 0.18
      : (elapsedSec * 0.24 + arcIdx * 0.34) % 1;
    const pulseIdx = Math.min(arc.length - 1, Math.max(0, Math.round(pulseT * (arc.length - 1))));
    const pulseSample = arc[pulseIdx];
    if (pulseSample) {
      const p = rotateAndTilt(pulseSample, cosY, sinY);
      if (p.z > 0.06) {
        const sx = cx + p.x * radius * pulseSample.altScale;
        const sy = cy + p.y * radius * pulseSample.altScale;
        const fade = Math.min(1, p.z / 0.3);

        ctx.fillStyle = `rgba(193, 250, 69, ${(0.42 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(22, 51, 39, ${(0.9 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(193, 250, 69, ${(0.95 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (const hub of DEVELOPER_HUBS) {
    const p = rotateAndTilt(hub.vec, cosY, sinY);
    if (p.z <= 0.08) continue;
    const sx = cx + p.x * radius;
    const sy = cy + p.y * radius;
    const fade = Math.min(1, (p.z - 0.08) / 0.28);

    if (!isStatic) {
      const wave = (elapsedSec * 0.8 + hub.phase) % 1;
      const pulseR = 2.5 + wave * 6.5;
      const pulseAlpha = (1 - wave) * 0.38 * fade;
      ctx.strokeStyle = `rgba(193, 250, 69, ${pulseAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = `rgba(22, 51, 39, ${(0.88 * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(193, 250, 69, ${(0.95 * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFresnelRim(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
): void {
  const rimGrad = ctx.createLinearGradient(
    cx - radius,
    cy - radius,
    cx + radius,
    cy + radius
  );
  rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
  rimGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.22)");
  rimGrad.addColorStop(1, "rgba(22, 51, 39, 0.16)");

  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 0.7, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Blender-grade 3D rotating dotted Earth canvas built with Natural Earth 110m
 * landmasses, studio clay shading, great-circle arcs, and strict CSP compliance.
 */
export const InteractiveEarthGlobe: React.FC<InteractiveEarthGlobeProps> = ({
  paused = false,
  className = ""
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null | undefined>(undefined);
  const rotYRef = useRef<number>(DEFAULT_STATIC_ROT_Y);
  const elapsedRef = useRef<number>(0);
  const dragStateRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const [isDragging, setIsDragging] = useState(false);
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

  const getCanvasContext = (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null => {
    if (ctxRef.current !== undefined) {
      return ctxRef.current;
    }
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    ctxRef.current = ctx;
    return ctx;
  };

  const renderFrame = (isStatic: boolean): boolean => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = getCanvasContext(canvas);
    if (!ctx) return false;

    const rect = canvas.getBoundingClientRect();
    const cssSize = rect.width > 0 ? Math.min(rect.width, rect.height || rect.width) : FALLBACK_CSS_SIZE;
    const dpr = typeof window !== "undefined" ? Math.min(2.5, Math.max(1, window.devicePixelRatio || 1)) : 1;
    const targetPx = Math.round(cssSize * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize * 0.5;
    const cy = cssSize * 0.478;
    const radius = cssSize * 0.448;
    const cosY = Math.cos(rotYRef.current);
    const sinY = Math.sin(rotYRef.current);

    drawGroundShadow(ctx, cx, cy, radius);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    drawClaySphereBase(ctx, cx, cy, radius);
    drawGraticule(ctx, cx, cy, radius, cosY, sinY);
    drawLandmassDots(ctx, cx, cy, radius, cosY, sinY);

    ctx.restore();

    drawGreatCircleArcsAndHubs(ctx, cx, cy, radius, cosY, sinY, elapsedRef.current, isStatic);
    drawFresnelRim(ctx, cx, cy, radius);
    return true;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const initialDrawn = renderFrame(effectivePaused);
    if (!initialDrawn) {
      return undefined;
    }

    let rafId: number | null = null;
    let lastTs: number | null = null;

    if (!effectivePaused) {
      const step = (ts: number) => {
        if (lastTs !== null) {
          const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
          if (!dragStateRef.current.active) {
            rotYRef.current += ROTATION_RAD_PER_SEC * dt;
          }
          elapsedRef.current += dt;
        }
        lastTs = ts;
        if (renderFrame(false)) {
          rafId = window.requestAnimationFrame(step);
        }
      };
      rafId = window.requestAnimationFrame(step);
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        renderFrame(effectivePaused);
      });
      resizeObserver.observe(canvas);
    }

    return () => {
      if (rafId !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
    };
  }, [effectivePaused]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    dragStateRef.current = { active: true, lastX: event.clientX };
    setIsDragging(true);
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures in non-browser tests
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    const deltaX = event.clientX - dragStateRef.current.lastX;
    dragStateRef.current.lastX = event.clientX;
    rotYRef.current += deltaX * 0.0085;
    if (effectivePaused) {
      renderFrame(true);
    }
  };

  const endPointerDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }
    } catch {
      // Ignore synthetic pointer release failures
    }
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
      aria-hidden="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointerDrag}
      onPointerCancel={endPointerDrag}
    />
  );
};

export default InteractiveEarthGlobe;
