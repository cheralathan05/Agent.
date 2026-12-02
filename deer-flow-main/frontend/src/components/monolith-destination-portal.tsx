"use client";

import gsap from "gsap";
import { ArrowLeft, ArrowRight, Rocket } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { BRAND } from "@/config/brand";

export type PortalStage = "visor" | "select" | "login" | "signup";

interface MonolithDestinationPortalProps {
  /** Initial visual stage */
  initialStage?: PortalStage;
  /** Skip intro animations (useful for tests, reduced motion, or SSR error landings) */
  skipAnimation?: boolean;
  /** Optional handler to exit portal back to landing page (used when chained on `/`) */
  onExitToSite?: () => void;
  /** Render the interactive Login or Sign Up form inside the portal */
  renderForm: (
    mode: "login" | "signup",
    switchMode: (target: "login" | "signup") => void,
  ) => ReactNode;
}

/**
 * Compact 5x7 bitmap pixel-font glyphs matching Video 2 ("SELECT A DESTINATION" / "LOGIN" / "SIGN UP") typography.
 */
const PIXEL_GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
};

interface SurfaceMarkerSpec {
  id: string;
  lon: number;
  lat: number;
  code: string;
  tag: string;
}

const SURFACE_MARKERS_LOGIN: SurfaceMarkerSpec[] = [
  { id: "m1", lon: -0.7, lat: -0.35, code: "01", tag: "SESSION VAULT" },
  { id: "m2", lon: 0.25, lat: -0.1, code: "02", tag: "JWT KEYRING" },
  { id: "m3", lon: -0.18, lat: 0.42, code: "03", tag: "MEMORY CORE" },
  { id: "m4", lon: 0.72, lat: 0.25, code: "04", tag: "LOCAL NODES" },
  { id: "m5", lon: -1.35, lat: 0.12, code: "05", tag: "SANDBOX SYNC" },
  { id: "m6", lon: 1.4, lat: -0.28, code: "06", tag: "RUNTIME AUTH" },
];

const SURFACE_MARKERS_SIGNUP: SurfaceMarkerSpec[] = [
  { id: "s1", lon: -0.55, lat: -0.32, code: "01", tag: "NEW WORKSPACE" },
  { id: "s2", lon: 0.3, lat: -0.15, code: "02", tag: "AGENT POOL" },
  { id: "s3", lon: -0.12, lat: 0.38, code: "03", tag: "ENCRYPTION" },
  { id: "s4", lon: 0.68, lat: 0.28, code: "04", tag: "SANDBOX PRO" },
  { id: "s5", lon: -1.25, lat: 0.18, code: "05", tag: "SKILL LOADER" },
  { id: "s6", lon: 1.32, lat: -0.22, code: "06", tag: "ORCHESTRATOR" },
];

function PixelText({
  text,
  pixelSize = 4,
  className = "",
}: {
  text: string;
  pixelSize?: number;
  className?: string;
}) {
  const chars = text.toUpperCase().split("");
  const charCols = 5;
  const charRows = 7;
  const gapCols = 2;
  const totalCols = chars.length * charCols + Math.max(0, chars.length - 1) * gapCols;
  const width = totalCols * pixelSize;
  const height = charRows * pixelSize;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      role="img"
      aria-label={text}
    >
      {chars.map((ch, ci) => {
        const glyph = PIXEL_GLYPHS[ch] ?? PIXEL_GLYPHS[" "]!;
        const xOff = ci * (charCols + gapCols) * pixelSize;
        return glyph.map((row, r) =>
          row.split("").map((cell, c) =>
            cell === "1" ? (
              <rect
                key={`${ci}-${r}-${c}`}
                x={xOff + c * pixelSize}
                y={r * pixelSize}
                width={pixelSize}
                height={pixelSize}
                fill="currentColor"
              />
            ) : null,
          ),
        );
      })}
    </svg>
  );
}

function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fbm3(x: number, y: number, z: number): number {
  let v = 0;
  let amp = 0.55;
  let freq = 2.2;
  for (let oct = 0; oct < 3; oct++) {
    const ix = Math.floor(x * freq);
    const iy = Math.floor(y * freq);
    const iz = Math.floor(z * freq);
    const fx = x * freq - ix;
    const fy = y * freq - iy;
    const fz = z * freq - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);

    const n000 = hash3(ix, iy, iz);
    const n100 = hash3(ix + 1, iy, iz);
    const n010 = hash3(ix, iy + 1, iz);
    const n110 = hash3(ix + 1, iy + 1, iz);
    const n001 = hash3(ix, iy, iz + 1);
    const n101 = hash3(ix + 1, iy, iz + 1);
    const n011 = hash3(ix, iy + 1, iz + 1);
    const n111 = hash3(ix + 1, iy + 1, iz + 1);

    const nx00 = n000 + (n100 - n000) * ux;
    const nx10 = n010 + (n110 - n010) * ux;
    const nx01 = n001 + (n101 - n001) * ux;
    const nx11 = n011 + (n111 - n011) * ux;
    const nxy0 = nx00 + (nx10 - nx00) * uy;
    const nxy1 = nx01 + (nx11 - nx01) * uy;
    v += (nxy0 + (nxy1 - nxy0) * uz) * amp;
    freq *= 2.15;
    amp *= 0.48;
  }
  return v;
}

interface StarSpec {
  x: number;
  y: number;
  r: number;
  alpha: number;
  phase: number;
  warm: boolean;
  depth: number;
}

interface MosaicTileParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  color: string;
  shade: string;
}

interface PlanetBurstParticle {
  angle: number;
  radialBias: number;
  driftX: number;
  driftY: number;
  color: string;
  size: number;
  swirl: number;
}

interface ProjectedMarker {
  id: string;
  code: string;
  tag: string;
  x: number;
  y: number;
  z: number;
  hovered: boolean;
}

/**
 * Draws a 3D rotating pixel-mosaic planet with subtle cursor tile highlight & cratered depth.
 */
function drawMosaicPlanet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotY: number,
  tiltX: number,
  palette: "lunar" | "copper",
  opacity: number,
  hoverBoost: number,
  cursorX: number,
  cursorY: number,
  cursorActive: boolean,
) {
  if (opacity <= 0.01 || radius < 6) return;

  const tile = Math.max(4, Math.round(radius / 18));
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const cosT = Math.cos(tiltX);
  const sinT = Math.sin(tiltX);
  const lx = -0.52;
  const ly = -0.34;
  const lz = 0.78;

  const halo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.28);
  if (palette === "lunar") {
    halo.addColorStop(0, `rgba(216, 224, 236, ${(0.08 + hoverBoost * 0.14).toFixed(3)})`);
  } else {
    halo.addColorStop(0, `rgba(220, 120, 72, ${(0.1 + hoverBoost * 0.16).toFixed(3)})`);
  }
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.28, 0, Math.PI * 2);
  ctx.fill();

  for (let py = -radius; py < radius; py += tile) {
    for (let px = -radius; px < radius; px += tile) {
      const sampleX = px + tile * 0.5;
      const sampleY = py + tile * 0.5;
      const distSq = sampleX * sampleX + sampleY * sampleY;
      if (distSq > radius * radius) continue;

      const nx = sampleX / radius;
      const ny = sampleY / radius;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      // Rotate around X-tilt then Y-spin for authentic cursor-reactive 3D rotation
      const ty = ny * cosT - nz * sinT;
      const tz = ny * sinT + nz * cosT;
      const rx = nx * cosR + tz * sinR;
      const rz = -nx * sinR + tz * cosR;
      const ry = ty;

      const terrain = fbm3(rx + 2.3, ry + 1.7, rz + 3.1);
      const micro = hash3(Math.round(rx * 28), Math.round(ry * 28), Math.round(rz * 28));
      const shade = Math.max(0.14, nx * lx + ny * ly + nz * lz);
      const limb = Math.pow(nz, 0.34);

      // Subtle cursor surface spotlight ripple across mosaic tiles
      let cursorGlow = 0;
      if (cursorActive) {
        const md = Math.hypot(cx + sampleX - cursorX, cy + sampleY - cursorY);
        if (md < radius * 0.45) {
          cursorGlow = (1 - md / (radius * 0.45)) * 0.22;
        }
      }

      const lum = Math.min(
        1,
        (0.28 + terrain * 0.65 + micro * 0.12) *
          shade *
          (0.72 + 0.36 * limb) *
          (1 + hoverBoost * 0.2) +
          cursorGlow,
      );

      let r: number;
      let g: number;
      let b: number;
      if (palette === "lunar") {
        const base = 36 + lum * 178;
        r = Math.round(base * 0.99);
        g = Math.round(base * 1.0);
        b = Math.round(base * 1.04);
      } else {
        r = Math.round(42 + lum * 188);
        g = Math.round(18 + lum * 98);
        b = Math.round(12 + lum * 54);
      }

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(
        Math.round(cx + px),
        Math.round(cy + py),
        tile - 0.35,
        tile - 0.35,
      );
    }
  }

  // Rim sensor tabs on Copper Mars sphere matching reference video
  if (palette === "copper") {
    ctx.fillStyle = "rgba(218, 212, 206, 0.48)";
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.62 + hoverBoost * 0.15);
    ctx.fillRect(-10, -radius - 2, 20, 4);
    ctx.fillRect(-10, radius - 2, 20, 4);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the pixel-mosaic astronaut helmet + animated rocket exhaust smoke at the bottom of Visor Launch.
 */
function drawPixelAstronautHelmet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  bottomY: number,
  scale: number,
  opacity: number,
  elapsed: number,
  buttonHoverBoost: number,
) {
  if (opacity <= 0.01) return;
  const block = Math.max(5, Math.round(7 * scale));
  const w = Math.round(160 * scale);
  const h = Math.round(125 * scale);
  const rx = w * 0.5;
  const ry = h * 0.92;
  const centerY = bottomY + 12 * scale;

  ctx.save();
  ctx.globalAlpha = opacity;

  // Ascending pixel thruster smoke puffs beneath Launch button (matching Video 00:02-00:04)
  for (let i = 0; i < 14; i++) {
    const cycle = (elapsed * (0.55 + buttonHoverBoost * 0.45) + i * 0.18) % 1;
    const spreadX = (hash3(i, 3, 9) - 0.5) * 90 * scale * (0.6 + cycle * 0.8);
    const puffX = cx + spreadX;
    const puffY = centerY - h * 0.85 - cycle * 95 * scale;
    const puffAlpha = Math.sin(cycle * Math.PI) * (0.12 + buttonHoverBoost * 0.22);
    const puffSize = block * (0.9 + cycle * 1.1);
    ctx.fillStyle = `rgba(210, 218, 228, ${puffAlpha.toFixed(3)})`;
    ctx.fillRect(
      Math.round(puffX - puffSize * 0.5),
      Math.round(puffY - puffSize * 0.5),
      puffSize,
      puffSize,
    );
  }

  for (let py = -h; py < 0; py += block) {
    for (let px = -rx; px < rx; px += block) {
      const nx = px / rx;
      const ny = py / ry;
      const d = nx * nx + ny * ny;
      if (d > 1) continue;

      const vnx = px / (rx * 0.66);
      const vny = (py + h * 0.14) / (ry * 0.54);
      const inVisor = vnx * vnx + vny * vny < 1 && py > -h * 0.68;

      if (inVisor) {
        const refl =
          Math.max(0, 1 - Math.abs(vnx + 0.25) * 1.4) *
          (1 - Math.abs(vny + 0.3) * 1.2);
        const vShade = Math.round(18 + refl * 56);
        ctx.fillStyle = `rgb(${vShade},${vShade + 3},${vShade + 8})`;
      } else {
        const n = hash3(Math.round(px / block), Math.round(py / block), 7);
        const shade = Math.max(0.28, 0.96 - Math.abs(nx) * 0.55 - (py + h) / (h * 2.4));
        const val = Math.round((155 + n * 35) * shade);
        if (py > -h * 0.18 && Math.abs(nx) > 0.78) {
          ctx.fillStyle = `rgb(${Math.round(val * 1.1)},${Math.round(val * 0.52)},${Math.round(val * 0.25)})`;
        } else {
          ctx.fillStyle = `rgb(${val},${val + 2},${val + 5})`;
        }
      }

      ctx.fillRect(
        Math.round(cx + px),
        Math.round(centerY + py),
        block - 0.5,
        block - 0.5,
      );
    }
  }

  ctx.restore();
}

export function MonolithDestinationPortal({
  initialStage = "visor",
  skipAnimation = false,
  onExitToSite,
  renderForm,
}: MonolithDestinationPortalProps) {
  const effectiveInitial: PortalStage = skipAnimation
    ? initialStage === "signup"
      ? "signup"
      : "login"
    : initialStage;

  const [stage, setStage] = useState<PortalStage>(effectiveInitial);
  const [hoveredPlanet, setHoveredPlanet] = useState<"login" | "signup" | null>(
    null,
  );
  const [exploreHovered, setExploreHovered] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [projectedMarkers, setProjectedMarkers] = useState<ProjectedMarker[]>([]);
  const [activeMarkerTag, setActiveMarkerTag] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visorFrameRef = useRef<HTMLDivElement>(null);
  const visorContentRef = useRef<HTMLDivElement>(null);
  const selectHeaderRef = useRef<HTMLDivElement>(null);
  const formPanelRef = useRef<HTMLDivElement>(null);

  const stageRef = useRef<PortalStage>(effectiveInitial);
  stageRef.current = stage;
  const hoverRef = useRef<"login" | "signup" | null>(null);
  hoverRef.current = hoveredPlanet;
  const exploreHoverRef = useRef(false);
  exploreHoverRef.current = exploreHovered;

  // Pointer & drag orbit tracking for silky 60fps camera parallax and planet steering
  const pointerRef = useRef({
    x: 0,
    y: 0,
    normX: 0,
    normY: 0,
    smoothNormX: 0,
    smoothNormY: 0,
    active: false,
    dragging: false,
    dragYaw: 0,
    dragPitch: 0,
    lastDragX: 0,
    lastDragY: 0,
    orbitPhase: 0,
    smoothOrbit: 0,
    hasMoved: false,
  });

  // Live animated scene parameters driven by GSAP + rAF spin
  const sceneRef = useRef({
    visorOpacity: effectiveInitial === "visor" ? 1 : 0,
    helmetOffsetY: 0,
    helmetOpacity: effectiveInitial === "visor" ? 1 : 0,
    exploreBoost: 0,
    // Left sphere (LOGIN)
    leftXRatio:
      effectiveInitial === "visor"
        ? 0.36
        : effectiveInitial === "select"
          ? 0.31
          : 0.27,
    leftYRatio:
      effectiveInitial === "visor"
        ? 0.36
        : effectiveInitial === "select"
          ? 0.54
          : 0.53,
    leftRadiusFactor:
      effectiveInitial === "visor"
        ? 0.145
        : effectiveInitial === "select"
          ? 0.175
          : 0.24,
    leftOpacity:
      effectiveInitial === "visor"
        ? 0.72
        : effectiveInitial === "signup"
          ? 0
          : 1,
    leftHover: 0,
    // Right sphere (SIGN UP)
    rightXRatio:
      effectiveInitial === "visor"
        ? 0.64
        : effectiveInitial === "select"
          ? 0.69
          : 0.73,
    rightYRatio:
      effectiveInitial === "visor"
        ? 0.36
        : effectiveInitial === "select"
          ? 0.54
          : 0.53,
    rightRadiusFactor:
      effectiveInitial === "visor"
        ? 0.16
        : effectiveInitial === "select"
          ? 0.19
          : 0.24,
    rightOpacity:
      effectiveInitial === "visor"
        ? 0.68
        : effectiveInitial === "login"
          ? 0
          : 1,
    rightHover: 0,
    // Departing opposite planet disintegration burst progress (0 = idle, 0..1 = burst outward)
    burstProgress: 0,
    departingPalette: "copper" as "lunar" | "copper",
    // Mosaic 3D cube curtain scatter progress (visor -> select)
    scatterProgress: 0,
  });

  const scatterTilesRef = useRef<MosaicTileParticle[]>([]);
  const burstParticlesRef = useRef<PlanetBurstParticle[]>([]);

  // Global pointer tracking for smooth parallax, tile spotlight & cursor-driven sphere orbit
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ptr = pointerRef.current;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      if (ptr.hasMoved) {
        const moveDist = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
        if (moveDist < 220) {
          ptr.orbitPhase += moveDist * 0.0024;
        }
      }
      ptr.hasMoved = true;

      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.normX = (e.clientX / vw - 0.5) * 2;
      ptr.normY = (e.clientY / vh - 0.5) * 2;
      ptr.active = true;

      if (ptr.dragging) {
        const dx = e.clientX - ptr.lastDragX;
        const dy = e.clientY - ptr.lastDragY;
        ptr.dragYaw += dx * 0.008;
        ptr.dragPitch = Math.max(-0.55, Math.min(0.55, ptr.dragPitch + dy * 0.006));
        ptr.lastDragX = e.clientX;
        ptr.lastDragY = e.clientY;
      }
    };

    const onPointerUp = () => {
      pointerRef.current.dragging = false;
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  // Main 60fps Starfield + Mosaic Planets + Particle Effects + 3D Marker projection loop
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let vw = window.innerWidth;
    let vh = window.innerHeight;

    const stars: StarSpec[] = Array.from({ length: 150 }, (_, i) => ({
      x: hash3(i, 1, 2),
      y: hash3(i, 3, 4),
      r: 0.6 + hash3(i, 5, 6) * 1.5,
      alpha: 0.18 + hash3(i, 7, 8) * 0.6,
      phase: hash3(i, 9, 10) * Math.PI * 2,
      warm: hash3(i, 11, 12) > 0.72,
      depth: 0.4 + hash3(i, 13, 14) * 0.9,
    }));

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    let frameTick = 0;
    const startTime = performance.now();

    const frame = (now: number) => {
      const elapsed = (now - startTime) * 0.001;
      const sc = sceneRef.current;
      const ptr = pointerRef.current;
      const minDim = Math.min(vw, vh);

      // Smooth pointer parallax & cursor-driven orbit easing (pauses cleanly when cursor stops)
      ptr.smoothNormX += ((ptr.active ? ptr.normX : 0) - ptr.smoothNormX) * 0.08;
      ptr.smoothNormY += ((ptr.active ? ptr.normY : 0) - ptr.smoothNormY) * 0.08;
      ptr.smoothOrbit += (ptr.orbitPhase - ptr.smoothOrbit) * 0.1;

      // Smooth hover interpolation
      const targetLeftHover = hoverRef.current === "login" ? 1 : 0;
      const targetRightHover = hoverRef.current === "signup" ? 1 : 0;
      sc.leftHover += (targetLeftHover - sc.leftHover) * 0.14;
      sc.rightHover += (targetRightHover - sc.rightHover) * 0.14;
      sc.exploreBoost += ((exploreHoverRef.current ? 1 : 0) - sc.exploreBoost) * 0.12;

      // Space backdrop
      ctx.fillStyle = "#040507";
      ctx.fillRect(0, 0, vw, vh);

      // Twinkling starfield with cursor parallax depth shift
      for (const s of stars) {
        const twinkle = 0.65 + 0.35 * Math.sin(elapsed * 1.4 + s.phase);
        const sx =
          ((s.x * vw - ptr.smoothNormX * 18 * s.depth + vw) % vw);
        const sy =
          ((s.y * vh - ptr.smoothNormY * 14 * s.depth + vh) % vh);
        ctx.fillStyle = s.warm
          ? `rgba(255, 218, 185, ${(s.alpha * twinkle).toFixed(3)})`
          : `rgba(225, 236, 255, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.fillRect(sx, sy, s.r, s.r);
      }

      const parX = ptr.smoothNormX * -14;
      const parY = ptr.smoothNormY * -10;
      const isCompact = vw < 768;

      const leftX =
        (isCompact && stageRef.current === "login" ? vw * 0.5 : vw * sc.leftXRatio) +
        parX * 0.9;
      const leftY =
        (isCompact && stageRef.current === "login" ? vh * 0.25 : vh * sc.leftYRatio) +
        parY * 0.9;
      const rightX =
        (isCompact && stageRef.current === "signup" ? vw * 0.5 : vw * sc.rightXRatio) +
        parX * 0.9;
      const rightY =
        (isCompact && stageRef.current === "signup" ? vh * 0.25 : vh * sc.rightYRatio) +
        parY * 0.9;

      const leftR = minDim * sc.leftRadiusFactor * (1 + sc.leftHover * 0.045);
      const rightR = minDim * sc.rightRadiusFactor * (1 + sc.rightHover * 0.045);

      const rotLeftY = ptr.smoothOrbit * 0.55 + ptr.dragYaw + ptr.smoothNormX * 0.38;
      const rotRightY = 1.4 + ptr.smoothOrbit * 0.48 + ptr.dragYaw + ptr.smoothNormX * 0.38;
      const tiltPitch = ptr.dragPitch + ptr.smoothNormY * 0.22;

      drawMosaicPlanet(
        ctx,
        leftX,
        leftY,
        leftR,
        rotLeftY,
        tiltPitch,
        "lunar",
        sc.leftOpacity,
        sc.leftHover,
        ptr.x,
        ptr.y,
        ptr.active,
      );
      drawMosaicPlanet(
        ctx,
        rightX,
        rightY,
        rightR,
        rotRightY,
        tiltPitch,
        "copper",
        sc.rightOpacity,
        sc.rightHover,
        ptr.x,
        ptr.y,
        ptr.active,
      );

      // Visor Astronaut Helmet + cursor-driven exhaust smoke trails
      if (sc.helmetOpacity > 0.01) {
        drawPixelAstronautHelmet(
          ctx,
          vw * 0.5 + parX * 0.6,
          vh * 0.93 + sc.helmetOffsetY + parY * 0.4,
          Math.max(0.7, Math.min(1.15, minDim / 780)),
          sc.helmetOpacity,
          ptr.smoothOrbit * 0.65 + elapsed * (sc.exploreBoost * 0.8),
          sc.exploreBoost,
        );
      }

      // Render departing opposite sphere particle disintegration swirl (matching 00:11 & 00:23 in video)
      if (sc.burstProgress > 0 && sc.burstProgress < 1) {
        const bp = sc.burstProgress;
        const originX = sc.departingPalette === "copper" ? rightX : leftX;
        const originY = sc.departingPalette === "copper" ? rightY : leftY;
        const originR = sc.departingPalette === "copper" ? rightR : leftR;
        const fade = bp < 0.18 ? 1 : Math.max(0, 1 - (bp - 0.18) / 0.82);

        ctx.save();
        for (const p of burstParticlesRef.current) {
          const rDist = originR * p.radialBias;
          const basePx = originX + Math.cos(p.angle) * rDist;
          const basePy = originY + Math.sin(p.angle) * rDist;
          // Particles fan outward with vortex curl toward lower quadrant just like Video 00:11 & 00:23
          const px =
            basePx + p.driftX * bp * vw * 0.42 + Math.cos(p.angle + bp * 3 * p.swirl) * bp * 65;
          const py =
            basePy + p.driftY * bp * vh * 0.48 + Math.sin(p.angle + bp * 3 * p.swirl) * bp * 65;

          ctx.globalAlpha = fade * 0.92;
          ctx.fillStyle = p.color;
          ctx.fillRect(px, py, p.size, p.size);
        }
        ctx.restore();
      }

      // Render 3D Isometric Cube Pixel-Mosaic Wipe (Visor -> Select 00:05)
      if (sc.scatterProgress > 0 && sc.scatterProgress < 1) {
        const sp = sc.scatterProgress;
        const fade = sp < 0.2 ? sp / 0.2 : Math.max(0, 1 - (sp - 0.2) / 0.8);
        ctx.save();
        for (const t of scatterTilesRef.current) {
          const px = t.x * vw + t.vx * sp * vw * 0.28;
          const py = t.y * vh + t.vy * sp * vh * 0.28;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(t.rot + t.vrot * sp * 3.4);
          ctx.globalAlpha = Math.max(0, fade * t.alpha);
          ctx.fillStyle = t.color;
          ctx.fillRect(-t.size * 0.5, -t.size * 0.5, t.size, t.size);
          // Beveled 3D cube highlight edge
          ctx.fillStyle = t.shade;
          ctx.fillRect(-t.size * 0.5, -t.size * 0.5, t.size, 3);
          ctx.restore();
        }
        ctx.restore();
      }

      // Update projected [?] 3D surface marker coordinates during Stage C (~20fps DOM update)
      frameTick++;
      if (
        frameTick % 3 === 0 &&
        !skipAnimation &&
        (stageRef.current === "login" || stageRef.current === "signup")
      ) {
        const isLogin = stageRef.current === "login";
        const activeX = isLogin ? leftX : rightX;
        const activeY = isLogin ? leftY : rightY;
        const activeR = isLogin ? leftR : rightR;
        const activeRot = isLogin ? rotLeftY : rotRightY;
        const markers = isLogin ? SURFACE_MARKERS_LOGIN : SURFACE_MARKERS_SIGNUP;

        const nextMarkers: ProjectedMarker[] = markers.map((m) => {
          const clat = Math.cos(m.lat);
          const x0 = clat * Math.sin(m.lon + activeRot);
          const y0 = Math.sin(m.lat);
          const z0 = clat * Math.cos(m.lon + activeRot);

          // Apply vertical tilt pitch
          const cosP = Math.cos(tiltPitch);
          const sinP = Math.sin(tiltPitch);
          const y1 = y0 * cosP - z0 * sinP;
          const z1 = y0 * sinP + z0 * cosP;

          const sx = activeX + x0 * activeR * 0.92;
          const sy = activeY + y1 * activeR * 0.92;
          const hovered = ptr.active && Math.hypot(sx - ptr.x, sy - ptr.y) < 34;

          return {
            id: m.id,
            code: m.code,
            tag: m.tag,
            x: sx,
            y: sy,
            z: z1,
            hovered,
          };
        });
        setProjectedMarkers(nextMarkers);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [skipAnimation]);

  const triggerLaunchFromVisor = useCallback(() => {
    if (isTransitioning || stageRef.current !== "visor") return;
    setIsTransitioning(true);

    // Dense 3D tumbling beveled cube mosaic dissolve matching Video 00:05
    scatterTilesRef.current = Array.from({ length: 440 }, (_, i) => {
      const x = hash3(i, 21, 3);
      const y = hash3(i, 22, 5);
      const dx = x - 0.5;
      const dy = y - 0.5;
      const bright = hash3(i, 29, 19);
      return {
        x,
        y,
        vx: dx * (1.1 + hash3(i, 23, 7) * 2.0),
        vy: dy * (1.1 + hash3(i, 24, 9) * 2.0),
        size: 14 + hash3(i, 25, 11) * 26,
        rot: hash3(i, 26, 13) * Math.PI,
        vrot: (hash3(i, 27, 15) - 0.5) * 2.8,
        alpha: 0.35 + hash3(i, 28, 17) * 0.58,
        color:
          bright > 0.78
            ? "rgba(218, 223, 232, 0.42)"
            : bright > 0.35
              ? "rgba(44, 49, 58, 0.92)"
              : "rgba(20, 23, 29, 0.95)",
        shade:
          bright > 0.78
            ? "rgba(255, 255, 255, 0.65)"
            : "rgba(130, 138, 152, 0.38)",
      };
    });

    const sc = sceneRef.current;
    sc.scatterProgress = 0.001;

    const tl = gsap.timeline({
      onComplete: () => {
        stageRef.current = "select";
        setStage("select");
        setIsTransitioning(false);
        sc.scatterProgress = 0;
      },
    });

    tl.to(
      visorContentRef.current,
      {
        opacity: 0,
        scale: 0.92,
        filter: "blur(6px)",
        duration: 0.34,
        ease: "power2.in",
      },
      0,
    )
      .to(
        visorFrameRef.current,
        {
          scale: 1.2,
          opacity: 0,
          duration: 0.68,
          ease: "power2.inOut",
        },
        0.06,
      )
      .to(
        sc,
        {
          visorOpacity: 0,
          helmetOffsetY: 165,
          helmetOpacity: 0,
          scatterProgress: 1,
          duration: 0.92,
          ease: "power2.out",
        },
        0.04,
      )
      .to(
        sc,
        {
          leftXRatio: 0.31,
          leftYRatio: 0.54,
          leftRadiusFactor: 0.175,
          leftOpacity: 1,
          rightXRatio: 0.69,
          rightYRatio: 0.54,
          rightRadiusFactor: 0.19,
          rightOpacity: 1,
          duration: 0.85,
          ease: "power3.inOut",
        },
        0.16,
      );
  }, [isTransitioning]);

  const selectDestination = useCallback(
    (target: "login" | "signup") => {
      if (skipAnimation) {
        stageRef.current = target;
        setStage(target);
        return;
      }
      if (isTransitioning || stageRef.current === target) return;
      setIsTransitioning(true);
      setHoveredPlanet(null);
      setActiveMarkerTag(null);

      const sc = sceneRef.current;
      // Departing sphere explodes into swirling pixel dust matching 00:11 & 00:23 in video!
      const departing: "lunar" | "copper" = target === "login" ? "copper" : "lunar";
      sc.departingPalette = departing;
      sc.burstProgress = 0.001;

      burstParticlesRef.current = Array.from({ length: 720 }, (_, i) => {
        const roll = hash3(i, 40, 2);
        const angle = hash3(i, 42, 5) * Math.PI * 2;
        const radialBias = Math.sqrt(hash3(i, 43, 7));
        const color =
          departing === "copper"
            ? roll > 0.7
              ? "#FDBA74"
              : roll > 0.32
                ? "#EA580C"
                : "#9A3412"
            : roll > 0.7
              ? "#F4F4F5"
              : roll > 0.32
                ? "#A1A1AA"
                : "#52525B";
        // Drift diagonally downward-left/right away from camera
        return {
          angle,
          radialBias,
          driftX: (departing === "copper" ? -0.65 : 0.65) + (hash3(i, 44, 9) - 0.5) * 0.9,
          driftY: 0.32 + (hash3(i, 45, 11) - 0.35) * 0.9,
          color,
          size: 3 + hash3(i, 46, 13) * 5.5,
          swirl: (hash3(i, 47, 15) > 0.5 ? 1 : -1) * (0.7 + hash3(i, 48, 17)),
        };
      });

      const tl = gsap.timeline({
        onComplete: () => {
          sc.burstProgress = 0;
          stageRef.current = target;
          setStage(target);
          setIsTransitioning(false);
        },
      });

      if (selectHeaderRef.current) {
        tl.to(
          selectHeaderRef.current,
          { opacity: 0, y: -12, duration: 0.28, ease: "power2.in" },
          0,
        );
      }
      if (formPanelRef.current) {
        tl.to(
          formPanelRef.current,
          { opacity: 0, duration: 0.2, ease: "power2.in" },
          0,
        );
      }

      tl.to(
        sc,
        {
          burstProgress: 1,
          duration: 0.98,
          ease: "power2.out",
        },
        0.02,
      ).to(
        sc,
        target === "login"
          ? {
              leftXRatio: 0.27,
              leftYRatio: 0.53,
              leftRadiusFactor: 0.24,
              leftOpacity: 1,
              rightOpacity: 0,
              duration: 0.88,
              ease: "power3.inOut",
            }
          : {
              rightXRatio: 0.73,
              rightYRatio: 0.53,
              rightRadiusFactor: 0.24,
              rightOpacity: 1,
              leftOpacity: 0,
              duration: 0.88,
              ease: "power3.inOut",
            },
        0.05,
      );
    },
    [isTransitioning, skipAnimation],
  );

  const returnToDestinations = useCallback(() => {
    if (skipAnimation) {
      stageRef.current = "select";
      setStage("select");
      return;
    }
    if (isTransitioning || stageRef.current === "select") return;
    setIsTransitioning(true);
    setHoveredPlanet(null);
    setActiveMarkerTag(null);
    const sc = sceneRef.current;

    const tl = gsap.timeline({
      onComplete: () => {
        stageRef.current = "select";
        setStage("select");
        setIsTransitioning(false);
      },
    });

    if (formPanelRef.current) {
      tl.to(
        formPanelRef.current,
        { opacity: 0, y: 8, duration: 0.22, ease: "power2.in" },
        0,
      );
    }

    tl.to(
      sc,
      {
        leftXRatio: 0.31,
        leftYRatio: 0.54,
        leftRadiusFactor: 0.175,
        leftOpacity: 1,
        rightXRatio: 0.69,
        rightYRatio: 0.54,
        rightRadiusFactor: 0.19,
        rightOpacity: 1,
        duration: 0.74,
        ease: "power3.inOut",
      },
      0.08,
    );
  }, [isTransitioning, skipAnimation]);

  // Sync immediately if skipAnimation flips true post-hydration (automated browser / reduced motion)
  useEffect(() => {
    if (skipAnimation && (stageRef.current === "visor" || stageRef.current === "select")) {
      const target: PortalStage = initialStage === "signup" ? "signup" : "login";
      const sc = sceneRef.current;
      sc.visorOpacity = 0;
      sc.helmetOpacity = 0;
      sc.leftOpacity = target === "login" ? 1 : 0;
      sc.rightOpacity = target === "signup" ? 1 : 0;
      sc.leftXRatio = 0.27;
      sc.rightXRatio = 0.73;
      sc.leftRadiusFactor = 0.24;
      sc.rightRadiusFactor = 0.24;
      stageRef.current = target;
      setStage(target);
    }
  }, [initialStage, skipAnimation]);

  // Animate visor entrance or form/select panel fade-in
  useEffect(() => {
    if (skipAnimation) return;
    if (stage === "visor" && visorFrameRef.current) {
      gsap.fromTo(
        visorFrameRef.current,
        { opacity: 0, scale: 1.03 },
        { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" },
      );
    }
    if ((stage === "login" || stage === "signup") && formPanelRef.current) {
      gsap.fromTo(
        formPanelRef.current,
        { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.44, ease: "power2.out" },
      );
    }
    if (stage === "select" && selectHeaderRef.current) {
      gsap.fromTo(
        selectHeaderRef.current,
        { opacity: 0, y: -10 },
        { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" },
      );
    }
  }, [skipAnimation, stage]);

  // Allow Enter/Space on Visor Launch screen and Escape to exit to site
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage === "visor" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        triggerLaunchFromVisor();
      } else if (e.key === "Escape" && onExitToSite) {
        e.preventDefault();
        onExitToSite();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onExitToSite, stage, triggerLaunchFromVisor]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#040507] text-white select-none">
      {/* Background 60fps Starfield + 3D Pixel-Mosaic Planets + Particles */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      />

      {/* ===============================================================
          STAGE A: METALLIC SPACECRAFT VISOR LAUNCH SCREEN
         =============================================================== */}
      {stage === "visor" && (
        <div
          ref={visorFrameRef}
          className="fixed inset-0 z-20 flex items-center justify-center p-2 sm:p-5"
        >
          {/* Outer brushed metallic bezel ring with corner rivets */}
          <div className="pointer-events-none relative flex h-full w-full items-center justify-center rounded-[28px] border-[14px] border-[#BFC3CB] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.55),inset_0_0_32px_rgba(0,0,0,0.85),0_25px_80px_rgba(0,0,0,0.95)] sm:rounded-[38px] sm:border-[24px]">
            <span className="absolute -top-3.5 left-4 hidden size-2.5 rounded-full bg-[#737882] shadow-inner sm:block" />
            <span className="absolute -top-3.5 right-4 hidden size-2.5 rounded-full bg-[#737882] shadow-inner sm:block" />
            <span className="absolute -bottom-3.5 left-4 hidden size-2.5 rounded-full bg-[#737882] shadow-inner sm:block" />
            <span className="absolute right-4 -bottom-3.5 hidden size-2.5 rounded-full bg-[#737882] shadow-inner sm:block" />

            {/* Inner metallic recessed rim */}
            <div className="pointer-events-none relative flex h-full w-full items-center justify-center rounded-[16px] border-[6px] border-[#4A4E57] shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.22),inset_0_0_48px_rgba(0,0,0,0.9)] sm:rounded-[20px] sm:border-[9px]">
              <div className="pointer-events-auto relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-[11px] border border-white/15 sm:rounded-[13px]">
                <div
                  ref={visorContentRef}
                  className="relative z-10 flex flex-col items-center px-6 text-center"
                >
                  <h1 className="font-sans text-4xl font-normal tracking-[-0.02em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.95)] sm:text-6xl">
                    {BRAND.name}
                  </h1>

                  <button
                    type="button"
                    onClick={triggerLaunchFromVisor}
                    onMouseEnter={() => setExploreHovered(true)}
                    onMouseLeave={() => setExploreHovered(false)}
                    aria-label="Explore destination selector"
                    className="group mt-7 flex h-12 w-40 cursor-pointer items-center justify-center gap-2.5 rounded-[3px] border border-white/65 shadow-[0_8px_28px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.9)] transition-all duration-200 hover:scale-[1.04] hover:brightness-110 active:scale-[0.98]"
                    style={{
                      background:
                        "linear-gradient(180deg, #F4F5F7 0%, #D3D6DC 55%, #B8BCC4 100%)",
                    }}
                  >
                    <Rocket className="size-4 text-[#18181B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-[#18181B] uppercase">
                      EXPLORE
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===============================================================
          STAGE B: "SELECT A DESTINATION" -> LOGIN (LEFT) & SIGN UP (RIGHT)
         =============================================================== */}
      {stage === "select" && (
        <div className="relative z-10 flex min-h-screen w-full flex-col items-center justify-between px-4 py-8 sm:py-12">
          <div
            ref={selectHeaderRef}
            className="flex flex-col items-center text-center"
          >
            <div className="text-white">
              <PixelText
                text="SELECT A DESTINATION"
                pixelSize={4}
                className="mx-auto max-w-full scale-[0.78] sm:scale-100"
              />
            </div>
            <p className="mt-3 font-mono text-xs tracking-[0.12em] text-zinc-300 sm:text-sm">
              Choose how you want to enter {BRAND.name}
            </p>
          </div>

          <div className="pointer-events-none fixed inset-0 z-10">
            {/* Left Sphere Hit Zone: LOGIN */}
            <button
              type="button"
              onClick={() => selectDestination("login")}
              onMouseEnter={() => setHoveredPlanet("login")}
              onMouseLeave={() => setHoveredPlanet(null)}
              onFocus={() => setHoveredPlanet("login")}
              onBlur={() => setHoveredPlanet(null)}
              style={{ left: "31%", top: "54%" }}
              className="pointer-events-auto absolute flex h-44 w-44 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full pt-10 focus:outline-none sm:h-72 sm:w-72 sm:pt-14"
            >
              <PixelText
                text="LOGIN"
                pixelSize={3}
                className="text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              />
              <span
                className={`mt-2 font-mono text-[11px] tracking-[0.14em] text-zinc-100 drop-shadow transition-opacity duration-200 ${
                  hoveredPlanet === "login" ? "opacity-95" : "opacity-0"
                }`}
              >
                Click to sign in
              </span>
            </button>

            {/* Right Sphere Hit Zone: SIGN UP */}
            <button
              type="button"
              onClick={() => selectDestination("signup")}
              onMouseEnter={() => setHoveredPlanet("signup")}
              onMouseLeave={() => setHoveredPlanet(null)}
              onFocus={() => setHoveredPlanet("signup")}
              onBlur={() => setHoveredPlanet(null)}
              style={{ left: "69%", top: "54%" }}
              className="pointer-events-auto absolute flex h-48 w-48 -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center rounded-full pt-10 focus:outline-none sm:h-76 sm:w-76 sm:pt-14"
            >
              <PixelText
                text="SIGN UP"
                pixelSize={3}
                className="text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              />
              <span
                className={`mt-2 font-mono text-[11px] tracking-[0.14em] text-zinc-100 drop-shadow transition-opacity duration-200 ${
                  hoveredPlanet === "signup" ? "opacity-95" : "opacity-0"
                }`}
              >
                Click to create account
              </span>
            </button>
          </div>

          <div className="flex flex-col items-center gap-2 text-center font-mono text-[10px] tracking-[0.26em] text-zinc-500 uppercase">
            <span>SELECT PORTAL</span>
            <span className="text-zinc-600">{BRAND.name} GATEWAY</span>
            {onExitToSite && (
              <button
                type="button"
                onClick={onExitToSite}
                className="mt-1 cursor-pointer text-[10px] tracking-[0.2em] text-zinc-400 underline-offset-4 transition-colors hover:text-white hover:underline"
              >
                Explore Overview →
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===============================================================
          STAGE C: INTERACTIVE 3D PIXEL SPHERE + LOGIN / SIGN UP FORM
         =============================================================== */}
      {(stage === "login" || stage === "signup") && (
        <div className="relative z-10 flex min-h-screen w-full flex-col px-5 py-7 sm:px-10 sm:py-9">
          {/* Interactive Sphere Drag-Orbit Region (strictly on the sphere half behind content) */}
          {!skipAnimation && (
            <div
              aria-hidden="true"
              onPointerDown={(e) => {
                pointerRef.current.dragging = true;
                pointerRef.current.lastDragX = e.clientX;
                pointerRef.current.lastDragY = e.clientY;
              }}
              className={`fixed inset-y-0 z-10 hidden w-1/2 cursor-grab active:cursor-grabbing md:block ${
                stage === "login" ? "left-0" : "right-0"
              }`}
            />
          )}

          {/* Orbiting [?] Pixel Nodes projected onto the 3D Planet Surface */}
          {!skipAnimation && (
            <div className="pointer-events-none fixed inset-0 z-10 hidden md:block">
              {projectedMarkers
                .filter((m) => m.z > 0.12)
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onMouseEnter={() => setActiveMarkerTag(`${m.code} // ${m.tag}`)}
                    onMouseLeave={() => setActiveMarkerTag(null)}
                    style={{
                      left: `${Math.round(m.x)}px`,
                      top: `${Math.round(m.y)}px`,
                      opacity: Math.min(1, 0.38 + m.z * 0.62),
                      transform: `translate(-50%, -50%) scale(${m.hovered ? 1.28 : 0.85 + m.z * 0.2})`,
                    }}
                    className={`pointer-events-auto absolute flex items-center justify-center border font-mono text-[10px] font-bold transition-transform duration-150 ${
                      m.hovered
                        ? "size-8 border-white bg-[#FAF9F6] text-[#141416] shadow-[0_0_24px_rgba(255,255,255,0.75)]"
                        : "size-6 border-white/40 bg-black/65 text-white hover:border-white"
                    }`}
                  >
                    ?
                    {m.hovered && (
                      <span className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 rounded-sm bg-black/90 px-2 py-0.5 font-mono text-[9px] tracking-[0.16em] whitespace-nowrap text-white uppercase ring-1 ring-white/25">
                        {m.tag}
                      </span>
                    )}
                  </button>
                ))}
            </div>
          )}

          {/* Top Bar */}
          <div
            className={`relative z-20 flex items-center justify-between ${
              stage === "signup" ? "flex-row-reverse" : ""
            }`}
          >
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={returnToDestinations}
                className="inline-flex w-fit cursor-pointer items-center gap-2 font-mono text-[11px] tracking-[0.22em] text-zinc-400 uppercase transition-colors hover:text-white"
              >
                {stage === "login" ? (
                  <>
                    <ArrowLeft className="size-3.5" />
                    <span>DESTINATIONS</span>
                  </>
                ) : (
                  <>
                    <span>DESTINATIONS</span>
                    <ArrowRight className="size-3.5" />
                  </>
                )}
              </button>
              <div className="flex items-center gap-4 text-white">
                <PixelText
                  text={stage === "login" ? "LOGIN" : "SIGN UP"}
                  pixelSize={4}
                />
                {activeMarkerTag && (
                  <span className="hidden rounded border border-white/20 bg-white/10 px-2.5 py-0.5 font-mono text-[10px] tracking-[0.16em] text-zinc-200 uppercase backdrop-blur-md sm:inline-block">
                    {activeMarkerTag}
                  </span>
                )}
              </div>
            </div>

            {onExitToSite && (
              <button
                type="button"
                onClick={onExitToSite}
                className="cursor-pointer font-mono text-[10px] tracking-[0.22em] text-zinc-500 uppercase transition-colors hover:text-white"
              >
                Explore Overview →
              </button>
            )}
          </div>

          {/* Form Placement Opposite the Active Mosaic Planet (unchanged Login / Sign Up form) */}
          <div
            className={`relative z-20 mt-44 flex flex-1 items-center sm:mt-0 ${
              stage === "login"
                ? "justify-center md:justify-end md:pr-[6%] lg:pr-[10%]"
                : "justify-center md:justify-start md:pl-[6%] lg:pl-[10%]"
            }`}
          >
            <div
              ref={formPanelRef}
              className="w-full max-w-md rounded-2xl border border-white/15 bg-black/70 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-8"
            >
              {renderForm(stage, (target) => selectDestination(target))}
            </div>
          </div>
        </div>
      )}

      {/* Optional top-right escape control when opened over landing page */}
      {onExitToSite && stage === "visor" && (
        <button
          type="button"
          onClick={onExitToSite}
          className="fixed top-6 right-7 z-30 cursor-pointer rounded-full border border-white/20 bg-black/60 px-3 py-1 font-mono text-[10px] tracking-[0.2em] text-white/80 uppercase backdrop-blur-md transition-colors hover:bg-black/85 hover:text-white"
        >
          Explore Site
        </button>
      )}
    </div>
  );
}
