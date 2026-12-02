"use client";

import gsap from "gsap";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { BRAND } from "@/config/brand";

export type EntryAnimationMode = "enter" | "signin" | "signup";

interface EntryAnimationContextValue {
  triggerEntryAnimation: (mode: EntryAnimationMode) => void;
  isPlaying: boolean;
}

const EntryAnimationContext = createContext<EntryAnimationContextValue>({
  triggerEntryAnimation: () => {
    // Default no-op when accessed outside EntryAnimationProvider
  },
  isPlaying: false,
});

export function useEntryAnimation() {
  return useContext(EntryAnimationContext);
}

const SESSION_SEEN_KEY = "monolith:entry_intro_seen";

interface OrbitCardSpec {
  id: string;
  src: string;
  alt: string;
  /** Aspect modifier relative to base card unit */
  widthFactor: number;
  heightFactor: number;
  /** Slight radial stagger so cards form an organic editorial ring */
  radiusFactor: number;
  zIndex: number;
}

/**
 * 10 cohesive MONOLITH project visuals arranged in the orbital ring (Stage 2).
 */
const ORBIT_CARDS: OrbitCardSpec[] = [
  {
    id: "case-01",
    src: "/images/monolith/case-01.jpg",
    alt: "Deep Research Topographic Synthesis",
    widthFactor: 1.0,
    heightFactor: 1.12,
    radiusFactor: 1.02,
    zIndex: 4,
  },
  {
    id: "hero-monolith",
    src: "/images/monolith/hero-monolith.jpg",
    alt: `${BRAND.name} Autonomous Core`,
    widthFactor: 1.04,
    heightFactor: 1.04,
    radiusFactor: 0.98,
    zIndex: 9,
  },
  {
    id: "case-03",
    src: "/images/monolith/case-03.jpg",
    alt: "Mixture-of-Experts Neural Routing",
    widthFactor: 1.14,
    heightFactor: 0.92,
    radiusFactor: 1.05,
    zIndex: 5,
  },
  {
    id: "orbit-08",
    src: "/images/monolith/orbit-08.jpg",
    alt: "Multi-Agent Orbital Graph",
    widthFactor: 0.96,
    heightFactor: 1.06,
    radiusFactor: 0.95,
    zIndex: 6,
  },
  {
    id: "case-05",
    src: "/images/monolith/case-05.jpg",
    alt: "Strategic Execution Portal",
    widthFactor: 1.08,
    heightFactor: 1.12,
    radiusFactor: 1.02,
    zIndex: 7,
  },
  {
    id: "orbit-07",
    src: "/images/monolith/orbit-07.jpg",
    alt: "Sandboxed Autonomous Columns",
    widthFactor: 1.0,
    heightFactor: 1.16,
    radiusFactor: 0.97,
    zIndex: 8,
  },
  {
    id: "case-02",
    src: "/images/monolith/case-02.jpg",
    alt: "Architectural Light Synthesis",
    widthFactor: 1.1,
    heightFactor: 0.92,
    radiusFactor: 1.04,
    zIndex: 3,
  },
  {
    id: "case-04",
    src: "/images/monolith/case-04.jpg",
    alt: "Structured Analytics Geometry",
    widthFactor: 0.98,
    heightFactor: 1.14,
    radiusFactor: 1.0,
    zIndex: 5,
  },
  {
    id: "case-06",
    src: "/images/monolith/case-06.jpg",
    alt: "Optical Prism Signal Refraction",
    widthFactor: 1.14,
    heightFactor: 0.94,
    radiusFactor: 0.96,
    zIndex: 4,
  },
  {
    id: "orbit-09",
    src: "/images/monolith/orbit-09.jpg",
    alt: "Persistent Memory Oculus",
    widthFactor: 1.0,
    heightFactor: 1.02,
    radiusFactor: 1.03,
    zIndex: 6,
  },
];

interface TunnelStatement {
  primary: string;
  secondary: string;
  start: number;
  end: number;
}

interface ModeCopy {
  statements: [
    TunnelStatement,
    TunnelStatement,
    TunnelStatement,
    TunnelStatement,
  ];
  line1: string;
  line2: string;
  line3: string;
  line4: string;
  status: string;
}

const MODE_COPY: Record<EntryAnimationMode, ModeCopy> = {
  enter: {
    statements: [
      {
        primary: `We built ${BRAND.name} all-in on agents.`,
        secondary: "Today it runs autonomously.",
        start: 0.14,
        end: 0.27,
      },
      {
        primary: "What took hours now takes seconds.",
        secondary: "A working synthesis in moments.",
        start: 0.28,
        end: 0.41,
      },
      {
        primary: "Your research department",
        secondary: "and your autonomous sparring partner.",
        start: 0.42,
        end: 0.55,
      },
      {
        primary: "A modular intelligence core.",
        secondary: "A persistent network of agents.",
        start: 0.56,
        end: 0.69,
      },
    ],
    line1: BRAND.name,
    line2: "INTELLIGENCE",
    line3: `V—${BRAND.version}`,
    line4: "HARNESS",
    status: "INITIALIZING WORKSPACE",
  },
  signin: {
    statements: [
      {
        primary: `Signing in to ${BRAND.name}.`,
        secondary: "Verifying your session.",
        start: 0.14,
        end: 0.27,
      },
      {
        primary: "Restoring active sandboxes.",
        secondary: "Reconnecting your sub-agent threads.",
        start: 0.28,
        end: 0.41,
      },
      {
        primary: "Your persistent memory graph",
        secondary: "and custom skill library intact.",
        start: 0.42,
        end: 0.55,
      },
      {
        primary: "Session verified.",
        secondary: "Entering your command center.",
        start: 0.56,
        end: 0.69,
      },
    ],
    line1: BRAND.name,
    line2: "SESSION",
    line3: `V—${BRAND.version}`,
    line4: "VERIFIED",
    status: "AUTHENTICATION CONFIRMED",
  },
  signup: {
    statements: [
      {
        primary: `Welcome to ${BRAND.name}.`,
        secondary: "Creating your new workspace.",
        start: 0.14,
        end: 0.27,
      },
      {
        primary: "Dedicated sandbox runtime.",
        secondary: "Provisioned cleanly in seconds.",
        start: 0.28,
        end: 0.41,
      },
      {
        primary: "Multi-model routing",
        secondary: "and persistent memory ready to scale.",
        start: 0.42,
        end: 0.55,
      },
      {
        primary: "Account initialized.",
        secondary: "Launching your command center.",
        start: 0.56,
        end: 0.69,
      },
    ],
    line1: BRAND.name,
    line2: "ACCOUNT",
    line3: `V—${BRAND.version}`,
    line4: "CREATED",
    status: "PROVISIONING WORKSPACE",
  },
};

/**
 * Exact discrete beats matching the reference video one by one:
 *   0: Initial Amber Portal (00:00)
 *   1: Statement 1 (00:02-00:04)
 *   2: Statement 2 (00:05-00:06)
 *   3: Statement 3 (00:07-00:08)
 *   4: Statement 4 (00:09-00:11)
 *   5: Cyan Portal (00:12-00:13)
 *   6: Amber Exit Portal in Cyan Tunnel (00:14-00:15)
 *   7: Bright Cyan Dot-Matrix Corridor + White Orb -> launches Stage 2
 */
const TUNNEL_BEATS = [
  0.055, 0.205, 0.345, 0.485, 0.625, 0.765, 0.89, 1.0,
] as const;

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws a single isolated portal gate ONLY within its strict progress window so
 * portals never overlap each other or sit behind active text.
 */
function drawIsolatedGate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  unit: number,
  progress: number,
  windowStart: number,
  windowEnd: number,
  variant: "amber" | "cyan",
) {
  if (progress < windowStart || progress > windowEnd) return;

  const local = (progress - windowStart) / (windowEnd - windowStart);
  // 0.0 -> 0.5 rests prominently in center; 0.5 -> 1.0 rushes past viewport edges
  const approach =
    local < 0.5
      ? (local / 0.5) * 0.22
      : 0.22 + Math.pow((local - 0.5) / 0.5, 1.7) * 1.35;
  const portalHalf = unit * (0.17 + approach);
  if (portalHalf > width * 1.45) return;

  const fadeIn = windowStart === 0 ? 1 : Math.min(1, local / 0.2);
  const fadeOut = local > 0.78 ? Math.max(0, 1 - (local - 0.78) / 0.22) : 1;
  const alpha = fadeIn * fadeOut;

  const portalSize = portalHalf * 2;
  const portalX = cx - portalHalf;
  const portalY = cy - portalHalf;
  const portalRadius = Math.max(10, portalSize * 0.095);

  const isAmber = variant === "amber";
  const glowColor = isAmber
    ? "rgba(255, 128, 48, 0.95)"
    : "rgba(34, 211, 238, 0.95)";
  const outerStroke = isAmber ? "#FF7B2E" : "#38BDF8";
  const coreStroke = isAmber ? "#FFE4C4" : "#E0F9FF";

  // Specular floor glow beneath the portal
  const reflGrad = ctx.createRadialGradient(
    cx,
    cy + portalHalf * 1.28,
    portalHalf * 0.08,
    cx,
    cy + portalHalf * 1.28,
    portalHalf * 1.5,
  );
  reflGrad.addColorStop(
    0,
    isAmber
      ? `rgba(255, 122, 47, ${(0.3 * alpha).toFixed(3)})`
      : `rgba(45, 212, 232, ${(0.36 * alpha).toFixed(3)})`,
  );
  reflGrad.addColorStop(1, "rgba(3, 4, 6, 0)");
  ctx.fillStyle = reflGrad;
  ctx.fillRect(
    cx - portalHalf * 1.7,
    cy + portalHalf * 0.65,
    portalHalf * 3.4,
    portalHalf * 1.9,
  );

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 26 + approach * 16;
  ctx.strokeStyle = outerStroke;
  ctx.lineWidth = 3 + approach * 4.5;
  traceRoundedRect(ctx, portalX, portalY, portalSize, portalSize, portalRadius);
  ctx.stroke();

  ctx.shadowBlur = 10;
  ctx.strokeStyle = coreStroke;
  ctx.lineWidth = 1.4 + approach * 1.8;
  traceRoundedRect(ctx, portalX, portalY, portalSize, portalSize, portalRadius);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws the luminous cyan circular dot-matrix ring right after the first amber
 * portal clears (00:01 in the reference video).
 */
function drawCyanDotRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  unit: number,
  progress: number,
) {
  if (progress < 0.08 || progress > 0.17) return;
  const local = (progress - 0.08) / 0.09;
  const alpha = Math.sin(local * Math.PI) * 0.92;
  const radius = unit * (0.14 + local * 0.16);

  ctx.save();
  for (let ring = 0; ring < 5; ring++) {
    const r = radius + ring * 7;
    const count = 48 + ring * 10;
    ctx.fillStyle = `rgba(148, 226, 255, ${(alpha * (1 - ring * 0.18)).toFixed(3)})`;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
    }
  }
  ctx.restore();
}

/**
 * Renders Stage 1: a bold, high-contrast 3D perspective dot-matrix tunnel matching
 * the attached video, with cursor-tilted vanishing point and strictly isolated beats.
 */
function renderTunnelFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  cursorNormX: number,
  cursorNormY: number,
) {
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#030406";
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5 + cursorNormX * width * 0.075;
  const cy = height * 0.5 + cursorNormY * height * 0.065;
  const unit = Math.min(width, height);
  const focal = 1.15;

  const camZ = progress * 5.6;

  // Color theme: warm amber (00:00) -> neutral warm-charcoal (00:02-00:10) -> luminous cyan (00:12-00:17)
  const initialAmber = Math.max(0, 1 - progress / 0.18);
  const midCyanExit = Math.min(1, Math.max(0, (progress - 0.68) / 0.22));
  const brightExit = Math.max(0, (progress - 0.9) / 0.1);

  // Dense 3D dot-matrix walls (42 depth slices x 28 cols x 18 rows)
  const cols = 28;
  const vSteps = 18;
  const zSteps = 42;
  const spacing = 0.135;
  const wallHalfW = unit * 0.82;
  const wallHalfH = unit * 0.56;

  for (let zi = 0; zi < zSteps; zi++) {
    const rawZ = 0.16 + zi * spacing - (camZ % spacing);
    const z = Math.max(0.08, rawZ);
    const scale = focal / z;
    const hw = wallHalfW * scale;
    const hh = wallHalfH * scale;

    if (hw < 14 || hw > width * 2.6) continue;

    // Far dots fade cleanly into center depth; near dots glow crisply
    const depthFade = Math.min(1, Math.max(0, (5.5 - z) / 4.8));
    const nearBoost = Math.min(1, Math.max(0, 1.5 - z * 0.45));
    const dotSize = Math.max(1.2, Math.min(3.8, 2.35 * scale));

    const rCol = Math.round(
      95 + initialAmber * 155 - midCyanExit * 35 + brightExit * 75,
    );
    const gCol = Math.round(
      84 + initialAmber * 62 + midCyanExit * 126 + brightExit * 40,
    );
    const bCol = Math.round(
      76 + initialAmber * 8 + midCyanExit * 164 + brightExit * 20,
    );
    const alpha = Math.min(
      0.95,
      depthFade *
        (0.28 + nearBoost * 0.22 + initialAmber * 0.34 + midCyanExit * 0.38),
    );

    ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, rCol))}, ${Math.min(255, Math.max(0, gCol))}, ${Math.min(255, Math.max(0, bCol))}, ${alpha.toFixed(3)})`;

    for (let vi = 0; vi <= vSteps; vi++) {
      const py = cy - hh + (vi / vSteps) * (hh * 2);
      ctx.fillRect(
        cx - hw - dotSize * 0.5,
        py - dotSize * 0.5,
        dotSize,
        dotSize,
      );
      ctx.fillRect(
        cx + hw - dotSize * 0.5,
        py - dotSize * 0.5,
        dotSize,
        dotSize,
      );
    }

    for (let ci = 1; ci < cols; ci++) {
      const px = cx - hw + (ci / cols) * (hw * 2);
      ctx.fillRect(
        px - dotSize * 0.5,
        cy - hh - dotSize * 0.5,
        dotSize,
        dotSize,
      );
      ctx.fillRect(
        px - dotSize * 0.5,
        cy + hh - dotSize * 0.5,
        dotSize,
        dotSize,
      );
    }
  }

  // Soft ambient center glow inside the corridor
  const ambientRadius = unit * (0.34 + brightExit * 0.35);
  const ambient = ctx.createRadialGradient(cx, cy, 0, cx, cy, ambientRadius);
  ambient.addColorStop(
    0,
    initialAmber > 0.3
      ? `rgba(255, 130, 56, ${(0.18 * initialAmber).toFixed(3)})`
      : `rgba(56, 189, 248, ${(0.14 + midCyanExit * 0.22).toFixed(3)})`,
  );
  ambient.addColorStop(1, "rgba(3, 4, 6, 0)");
  ctx.fillStyle = ambient;
  ctx.beginPath();
  ctx.arc(cx, cy, ambientRadius, 0, Math.PI * 2);
  ctx.fill();

  // Strictly isolated one-by-one gates
  drawIsolatedGate(ctx, cx, cy, width, unit, progress, 0.0, 0.13, "amber");
  drawCyanDotRing(ctx, cx, cy, unit, progress);
  drawIsolatedGate(ctx, cx, cy, width, unit, progress, 0.7, 0.83, "cyan");
  drawIsolatedGate(ctx, cx, cy, width, unit, progress, 0.83, 0.95, "amber");

  // Vanishing point white-cyan core orb (expands brightly at exit 0.92 -> 1.0)
  const beaconRadius = Math.max(14, unit * (0.045 + brightExit * 0.55));
  const beacon = ctx.createRadialGradient(cx, cy, 0, cx, cy, beaconRadius);
  beacon.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  beacon.addColorStop(
    0.25,
    `rgba(186, 244, 255, ${(0.45 + brightExit * 0.45).toFixed(3)})`,
  );
  beacon.addColorStop(1, "rgba(34, 211, 238, 0)");
  ctx.fillStyle = beacon;
  ctx.beginPath();
  ctx.arc(cx, cy, beaconRadius, 0, Math.PI * 2);
  ctx.fill();
}

function shouldAutoPlayOnPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname.startsWith("/workspace");
}

function isAutomatedOrReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  if (window.self !== window.top) return true;
  const params = new URLSearchParams(window.location.search);
  if (params.get("intro") === "1") return false;
  if (navigator.webdriver) return true;
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function EntryAnimationProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [activeRun, setActiveRun] = useState<{
    id: number;
    mode: EntryAnimationMode;
  } | null>(null);
  const runIdRef = useRef(0);
  const initialCheckedRef = useRef(false);

  const triggerEntryAnimation = useCallback((mode: EntryAnimationMode) => {
    if (isAutomatedOrReducedMotion()) return;
    try {
      sessionStorage.setItem(SESSION_SEEN_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    runIdRef.current += 1;
    setActiveRun({ id: runIdRef.current, mode });
  }, []);

  useEffect(() => {
    if (initialCheckedRef.current) return;
    if (!shouldAutoPlayOnPath(pathname)) return;
    initialCheckedRef.current = true;

    if (runIdRef.current > 0) return;

    // Only play unprompted workspace entry animation when explicitly requested
    // via `?intro=1`; normal flows trigger the sequence right after login/signup.
    const forceIntro =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("intro") === "1";
    if (!forceIntro) return;
    if (isAutomatedOrReducedMotion()) return;

    runIdRef.current += 1;
    setActiveRun({ id: runIdRef.current, mode: "enter" });
  }, [pathname]);

  const handleComplete = useCallback((completedRunId: number) => {
    setActiveRun((prev) => (prev?.id === completedRunId ? null : prev));
  }, []);

  return (
    <EntryAnimationContext.Provider
      value={{
        triggerEntryAnimation,
        isPlaying: activeRun !== null,
      }}
    >
      {children}
      {activeRun && (
        <MonolithEntryOverlay
          key={activeRun.id}
          runId={activeRun.id}
          mode={activeRun.mode}
          onComplete={handleComplete}
        />
      )}
    </EntryAnimationContext.Provider>
  );
}

interface MonolithEntryOverlayProps {
  runId: number;
  mode: EntryAnimationMode;
  onComplete: (runId: number) => void;
}

function MonolithEntryOverlay({
  runId,
  mode,
  onComplete,
}: MonolithEntryOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tunnelCanvasRef = useRef<HTMLCanvasElement>(null);
  const tunnelLayerRef = useRef<HTMLDivElement>(null);
  const statementRefs = useRef<(HTMLDivElement | null)[]>([]);
  const orbitStageRef = useRef<HTMLDivElement>(null);
  const orbitRingRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const centerBlockRef = useRef<HTMLDivElement>(null);
  const topLabelRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const portalFrameRef = useRef<HTMLDivElement>(null);
  const portalCaptionRef = useRef<HTMLDivElement>(null);
  const finishedRef = useRef(false);

  const copy = MODE_COPY[mode];

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete(runId);
  }, [onComplete, runId]);

  const handleSkip = useCallback(() => {
    const root = rootRef.current;
    if (!root || finishedRef.current) return;
    gsap.killTweensOf(root);
    gsap.to(root, {
      opacity: 0,
      duration: 0.25,
      ease: "power2.out",
      onComplete: finish,
    });
  }, [finish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleSkip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSkip]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const tunnelCanvas = tunnelCanvasRef.current;
    const tunnelLayer = tunnelLayerRef.current;
    const orbitStage = orbitStageRef.current;
    const orbitRing = orbitRingRef.current;
    const backdrop = backdropRef.current;
    const centerBlock = centerBlockRef.current;
    const topLabel = topLabelRef.current;
    const portalFrame = portalFrameRef.current;
    const portalCaption = portalCaptionRef.current;

    if (
      !root ||
      !tunnelCanvas ||
      !tunnelLayer ||
      !orbitStage ||
      !orbitRing ||
      !backdrop ||
      !centerBlock ||
      !topLabel ||
      !portalFrame ||
      !portalCaption
    ) {
      return;
    }

    const cards = cardRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    const statementEls = statementRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    if (
      cards.length !== ORBIT_CARDS.length ||
      statementEls.length !== copy.statements.length
    ) {
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minDim = Math.min(vw, vh);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    tunnelCanvas.width = Math.max(1, Math.round(vw * dpr));
    tunnelCanvas.height = Math.max(1, Math.round(vh * dpr));
    let tunnelCtx: CanvasRenderingContext2D | null = null;
    try {
      tunnelCtx = tunnelCanvas.getContext("2d");
      if (tunnelCtx) {
        tunnelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    } catch {
      tunnelCtx = null;
    }

    const baseRadius = Math.max(132, Math.min(minDim * 0.285, 270));
    const cardUnit = Math.max(66, Math.min(minDim * 0.145, 140));

    const startOffsetDeg = -90;
    const totalOrbitDeg = 168;
    const state = {
      orbitDeg: 0,
      burstProgress: 0,
    };

    const portal = {
      halfW: 0,
      halfH: 0,
    };

    // Discrete beat-stepping state for Stage 1
    const tunnelDrive = {
      beatIndex: 0,
      progress: TUNNEL_BEATS[0],
      lastStepTime: 0,
      travelAccum: 0,
      stage2Triggered: false,
    };

    const cursor = {
      targetNormX: 0,
      targetNormY: 0,
      smoothNormX: 0,
      smoothNormY: 0,
      lastPxX: 0,
      lastPxY: 0,
      hasSample: false,
    };

    let beatTween: gsap.core.Tween | null = null;
    let stage2Timeline: gsap.core.Timeline | null = null;

    const drawTunnel = () => {
      if (!tunnelCtx) return;
      renderTunnelFrame(
        tunnelCtx,
        vw,
        vh,
        tunnelDrive.progress,
        cursor.smoothNormX,
        cursor.smoothNormY,
      );
    };

    const updateTunnelStatements = (progress: number) => {
      for (let i = 0; i < copy.statements.length; i++) {
        const spec = copy.statements[i]!;
        const el = statementEls[i]!;
        if (progress < spec.start || progress > spec.end) {
          gsap.set(el, { opacity: 0, scale: 0.45 });
          continue;
        }
        const local = (progress - spec.start) / (spec.end - spec.start);
        const opacity =
          local < 0.28
            ? local / 0.28
            : local > 0.72
              ? Math.max(0, 1 - (local - 0.72) / 0.28)
              : 1;
        const scale = 0.48 + local * 1.04;
        const blur =
          local < 0.2
            ? (1 - local / 0.2) * 3.5
            : local > 0.8
              ? ((local - 0.8) / 0.2) * 4
              : 0;
        gsap.set(el, {
          opacity,
          scale,
          filter: blur > 0.1 ? `blur(${blur.toFixed(1)}px)` : "none",
          x: cursor.smoothNormX * -14,
          y: cursor.smoothNormY * -10,
        });
      }
    };

    const applyPortalClip = () => {
      if (portal.halfW <= 0.05 || portal.halfH <= 0.05) {
        backdrop.style.clipPath = "none";
        return;
      }
      const left = Math.max(0, 50 - portal.halfW);
      const right = Math.min(100, 50 + portal.halfW);
      const top = Math.max(0, 50 - portal.halfH);
      const bottom = Math.min(100, 50 + portal.halfH);

      backdrop.style.clipPath = `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${left}% ${top}%, ${left}% ${bottom}%, ${right}% ${bottom}%, ${right}% ${top}%, ${left}% ${top}%)`;
      gsap.set(portalFrame, {
        width: `${(right - left).toFixed(3)}vw`,
        height: `${(bottom - top).toFixed(3)}vh`,
      });
    };

    const positionCards = () => {
      const stepDeg = 360 / ORBIT_CARDS.length;
      for (let i = 0; i < ORBIT_CARDS.length; i++) {
        const spec = ORBIT_CARDS[i]!;
        const el = cards[i]!;
        const angleRad =
          ((startOffsetDeg + i * stepDeg + state.orbitDeg) * Math.PI) / 180;
        const r = baseRadius * spec.radiusFactor * state.burstProgress;
        const x = Math.cos(angleRad) * r;
        const y = Math.sin(angleRad) * r;
        gsap.set(el, { x, y, rotation: 0 });
      }
    };

    const launchStage2 = () => {
      if (tunnelDrive.stage2Triggered) return;
      tunnelDrive.stage2Triggered = true;

      const tl = gsap.timeline({
        onComplete: finish,
      });
      stage2Timeline = tl;

      tl.to(
        tunnelLayer,
        {
          opacity: 0,
          duration: 0.45,
          ease: "power2.inOut",
        },
        0,
      )
        .to(
          orbitStage,
          {
            opacity: 1,
            duration: 0.45,
            ease: "power2.out",
          },
          0.04,
        )
        .to(
          centerBlock,
          {
            opacity: 1,
            scale: 1,
            duration: 0.42,
            ease: "power3.out",
          },
          0.16,
        )
        .to(
          topLabel,
          {
            opacity: 1,
            duration: 0.4,
            ease: "power2.out",
          },
          0.24,
        )
        .to(
          state,
          {
            burstProgress: 1,
            duration: 0.92,
            ease: "expo.out",
            onUpdate: positionCards,
          },
          0.28,
        )
        .to(
          cards,
          {
            opacity: 1,
            scale: 1,
            duration: 0.72,
            stagger: {
              each: 0.045,
              from: "start",
            },
            ease: "back.out(1.25)",
          },
          0.3,
        )
        .to(
          state,
          {
            orbitDeg: totalOrbitDeg,
            duration: 3.85,
            ease: "power1.inOut",
            onUpdate: positionCards,
          },
          0.6,
        )
        .to(
          backdrop,
          {
            backgroundColor: "#7F7A8A",
            duration: 1.15,
            ease: "sine.inOut",
          },
          1.1,
        )
        .to(
          backdrop,
          {
            backgroundColor: "#927A8D",
            duration: 1.1,
            ease: "sine.inOut",
          },
          2.25,
        )
        .to(
          backdrop,
          {
            backgroundColor: "#463F49",
            duration: 0.85,
            ease: "sine.inOut",
          },
          3.35,
        )
        .to(
          backdrop,
          {
            backgroundColor: "#202127",
            duration: 0.65,
            ease: "power2.inOut",
          },
          4.2,
        )
        // Orbital ring & center title recede while framed portal opens onto LIVE workspace/website
        .to(
          cards,
          {
            opacity: 0,
            scale: 0.76,
            duration: 0.42,
            stagger: 0.018,
            ease: "power2.in",
          },
          4.38,
        )
        .to(
          centerBlock,
          {
            opacity: 0,
            scale: 0.9,
            duration: 0.36,
            ease: "power2.in",
          },
          4.38,
        )
        .set(portalFrame, { opacity: 1 }, 4.46)
        .to(
          portal,
          {
            halfW: 38,
            halfH: 36,
            duration: 0.72,
            ease: "expo.inOut",
            onUpdate: applyPortalClip,
          },
          4.46,
        )
        .to(
          portalCaption,
          {
            opacity: 1,
            y: 0,
            duration: 0.3,
            ease: "power2.out",
          },
          4.88,
        )
        // Live website/workspace framed window expands to FULL SIZE (100vw x 100vh)
        .to(
          portalCaption,
          {
            opacity: 0,
            duration: 0.18,
            ease: "power1.in",
          },
          5.24,
        )
        .to(
          portal,
          {
            halfW: 50,
            halfH: 50,
            duration: 0.62,
            ease: "expo.inOut",
            onUpdate: applyPortalClip,
          },
          5.28,
        )
        .to(
          [topLabel, portalFrame],
          {
            opacity: 0,
            duration: 0.28,
            ease: "power2.in",
          },
          5.64,
        );
    };

    const stepBeat = (direction: 1 | -1) => {
      if (tunnelDrive.stage2Triggered) return;
      const now = performance.now();
      if (now - tunnelDrive.lastStepTime < 520) return;

      const nextIdx = Math.max(
        0,
        Math.min(TUNNEL_BEATS.length - 1, tunnelDrive.beatIndex + direction),
      );
      if (nextIdx === tunnelDrive.beatIndex) return;

      tunnelDrive.beatIndex = nextIdx;
      tunnelDrive.lastStepTime = now;
      tunnelDrive.travelAccum = 0;

      const targetProgress = TUNNEL_BEATS[nextIdx]!;
      beatTween?.kill();
      beatTween = gsap.to(tunnelDrive, {
        progress: targetProgress,
        duration: 0.62,
        ease: "power2.inOut",
        onUpdate: () => {
          drawTunnel();
          updateTunnelStatements(tunnelDrive.progress);
        },
        onComplete: () => {
          if (nextIdx === TUNNEL_BEATS.length - 1) {
            launchStage2();
          }
        },
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      cursor.targetNormX = (e.clientX / Math.max(1, vw) - 0.5) * 2;
      cursor.targetNormY = (e.clientY / Math.max(1, vh) - 0.5) * 2;

      if (tunnelDrive.stage2Triggered) return;

      if (cursor.hasSample) {
        const dist = Math.hypot(
          e.clientX - cursor.lastPxX,
          e.clientY - cursor.lastPxY,
        );
        tunnelDrive.travelAccum += dist;
        if (tunnelDrive.travelAccum >= 48) {
          stepBeat(1);
        }
      }
      cursor.lastPxX = e.clientX;
      cursor.lastPxY = e.clientY;
      cursor.hasSample = true;
    };

    const onWheel = (e: WheelEvent) => {
      if (tunnelDrive.stage2Triggered) return;
      if (Math.abs(e.deltaY) < 8) return;
      stepBeat(e.deltaY > 0 ? 1 : -1);
    };

    const onStageAdvanceClick = () => {
      stepBeat(1);
    };

    const onStageKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === " ") {
        stepBeat(1);
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        stepBeat(-1);
      }
    };

    let touchStartY = 0;
    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (tunnelDrive.stage2Triggered) return;
      const y = e.touches[0]?.clientY ?? touchStartY;
      const dy = touchStartY - y;
      if (Math.abs(dy) >= 24) {
        touchStartY = y;
        stepBeat(dy > 0 ? 1 : -1);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("keydown", onStageKeyDown);
    root.addEventListener("click", onStageAdvanceClick);

    // Advance Stage 1 automatically so post-login/signup transitions never
    // stall on the initial portal gate when the user does not scroll or click.
    const autoAdvanceTimer = window.setInterval(() => {
      if (tunnelDrive.stage2Triggered) {
        window.clearInterval(autoAdvanceTimer);
        return;
      }
      stepBeat(1);
    }, 720);

    const onTicker = () => {
      cursor.smoothNormX += (cursor.targetNormX - cursor.smoothNormX) * 0.09;
      cursor.smoothNormY += (cursor.targetNormY - cursor.smoothNormY) * 0.09;

      if (!tunnelDrive.stage2Triggered) {
        drawTunnel();
        updateTunnelStatements(tunnelDrive.progress);
      } else {
        gsap.set(orbitRing, {
          x: cursor.smoothNormX * 16,
          y: cursor.smoothNormY * 12,
        });
        gsap.set(centerBlock, {
          x: cursor.smoothNormX * -8,
          y: cursor.smoothNormY * -6,
        });
      }
    };

    gsap.ticker.add(onTicker);

    const ctx = gsap.context(() => {
      cards.forEach((el, i) => {
        const spec = ORBIT_CARDS[i]!;
        gsap.set(el, {
          width: Math.round(cardUnit * spec.widthFactor),
          height: Math.round(cardUnit * spec.heightFactor),
          zIndex: spec.zIndex,
          scale: 0.25,
          opacity: 0,
          x: 0,
          y: 0,
        });
      });

      gsap.set(root, { opacity: 1 });
      gsap.set(tunnelLayer, { opacity: 1 });
      statementEls.forEach((el) => {
        gsap.set(el, { opacity: 0, scale: 0.48 });
      });
      gsap.set(orbitStage, { opacity: 0 });
      gsap.set(backdrop, { backgroundColor: "#6B6E77" });
      backdrop.style.clipPath = "none";
      gsap.set(centerBlock, { opacity: 0, scale: 0.94 });
      gsap.set(topLabel, { opacity: 0 });
      gsap.set(portalFrame, {
        opacity: 0,
        width: 0,
        height: 0,
        xPercent: -50,
        yPercent: -50,
      });
      gsap.set(portalCaption, { opacity: 0, y: 8 });

      drawTunnel();
    }, root);

    return () => {
      window.clearInterval(autoAdvanceTimer);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onStageKeyDown);
      root.removeEventListener("click", onStageAdvanceClick);
      gsap.ticker.remove(onTicker);
      beatTween?.kill();
      stage2Timeline?.kill();
      ctx.revert();
    };
  }, [copy.statements, finish]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${BRAND.name} entry sequence`}
      className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden select-none"
    >
      {/* Stage 2 container: MONOLITH Orbital Ring -> Live Workspace Full-Size Reveal */}
      <div
        ref={orbitStageRef}
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div
          ref={backdropRef}
          className="pointer-events-none absolute inset-0"
          style={{ backgroundColor: "#6B6E77" }}
        >
          <div className="monolith-grid pointer-events-none absolute inset-0 opacity-20" />
        </div>

        <div
          ref={topLabelRef}
          className="pointer-events-none absolute top-6 right-0 left-0 z-20 flex items-center justify-center px-6"
        >
          <span className="font-mono text-[10px] tracking-[0.28em] text-white/80 uppercase">
            {BRAND.name} {"//"} {BRAND.tagline}
          </span>
        </div>

        <div
          ref={centerBlockRef}
          className="pointer-events-none relative z-10 flex flex-col items-center justify-center text-center text-white"
        >
          <div className="font-display text-2xl leading-[0.92] font-extrabold tracking-[0.04em] uppercase drop-shadow-[0_2px_18px_rgba(0,0,0,0.35)] sm:text-4xl">
            <div>{copy.line1}</div>
            <div className="mt-0.5 text-xl font-bold tracking-[0.08em] text-white/95 sm:text-3xl">
              {copy.line2}
            </div>
            <div className="mt-0.5 font-mono text-lg font-semibold tracking-[0.14em] text-white/90 sm:text-2xl">
              {copy.line3}
            </div>
            <div className="mt-0.5 text-xl font-bold tracking-[0.12em] sm:text-3xl">
              {copy.line4}
            </div>
          </div>
        </div>

        <div
          ref={orbitRingRef}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          {ORBIT_CARDS.map((card, index) => (
            <div
              key={card.id}
              ref={(el) => {
                cardRefs.current[index] = el;
              }}
              className="absolute overflow-hidden border border-white/15 bg-black shadow-[0_18px_45px_rgba(0,0,0,0.45)] will-change-transform"
            >
              <img
                src={card.src}
                alt={card.alt}
                loading="eager"
                decoding="sync"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>
          ))}
        </div>

        <div
          ref={portalFrameRef}
          className="pointer-events-none absolute top-1/2 left-1/2 z-30 border border-white/25 shadow-[0_28px_80px_rgba(0,0,0,0.55)] will-change-transform"
        >
          <div
            ref={portalCaptionRef}
            className="pointer-events-none absolute right-5 bottom-4 left-5 flex items-center justify-between font-mono text-[10px] tracking-[0.24em] text-white/85 uppercase drop-shadow"
          >
            <span>{copy.status}</span>
            <span>
              {BRAND.name} {"//"} V{BRAND.version}
            </span>
          </div>
        </div>
      </div>

      {/* Stage 1 container (plays first): Cursor-Driven One-by-One 3D Tunnel + MONOLITH Copy */}
      <div
        ref={tunnelLayerRef}
        data-testid="monolith-tunnel-stage"
        className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-[#030406]"
      >
        <canvas ref={tunnelCanvasRef} className="block h-full w-full" />

        {copy.statements.map((stmt, idx) => (
          <div
            key={stmt.primary}
            ref={(el) => {
              statementRefs.current[idx] = el;
            }}
            className="pointer-events-none absolute inset-x-6 flex flex-col items-center justify-center text-center text-white will-change-transform"
          >
            <p className="font-display max-w-2xl text-xl leading-tight font-bold tracking-tight drop-shadow-[0_2px_20px_rgba(0,0,0,0.85)] sm:text-3xl md:text-4xl">
              {stmt.primary}
            </p>
            <p className="mt-2 font-sans text-sm font-medium tracking-wide text-zinc-300 sm:text-lg">
              {stmt.secondary}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
