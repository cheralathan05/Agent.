"use client";

import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef } from "react";

interface WireframeTerrainCanvasProps {
  lineColor: string;
  ridgeHighlightColor?: string;
  seed?: number;
  className?: string;
}

function ridgeNoise(x: number, z: number, seed: number, time: number): number {
  const w1 = Math.sin(x * 0.42 + seed) * Math.cos(z * 0.38 - seed * 0.7);
  const w2 = Math.sin(x * 0.85 - z * 0.55 + time * 0.45) * 0.45;
  const w3 = Math.cos(x * 1.45 + z * 1.15 - time * 0.3) * 0.22;
  const peakA = Math.exp(-Math.pow((x - 1.8) * 0.55, 2) - Math.pow((z - 1.5) * 0.5, 2)) * 1.35;
  const peakB = Math.exp(-Math.pow((x + 2.4) * 0.45, 2) - Math.pow((z - 2.2) * 0.55, 2)) * 1.15;
  const peakC = Math.exp(-Math.pow((x - 0.1) * 0.65, 2) - Math.pow((z - 3.0) * 0.6, 2)) * 0.9;
  return (w1 * 0.55 + w2 + w3 + peakA + peakB + peakC) * 0.55;
}

/**
 * Interactive 3D perspective wireframe mountain mesh matching Video 3's hero showcase cards.
 */
export function WireframeTerrainCanvas({
  lineColor,
  ridgeHighlightColor,
  seed = 1.2,
  className = "",
}: WireframeTerrainCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const visibleRef = useRef(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 },
    );
    io.observe(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let vw = canvas.clientWidth || 800;
    let vh = canvas.clientHeight || 420;

    const resize = () => {
      vw = canvas.clientWidth || 800;
      vh = canvas.clientHeight || 420;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const targetPointer = { x: 0, y: 0, active: false, phase: 0, smoothPhase: 0, lastPx: 0, lastPy: 0, hasPos: false };
    const smoothPointer = { x: 0, y: 0, strength: 0 };

    let rafId = 0;
    const cols = 76;
    const rows = 42;
    const pts: { x: number; y: number }[][] = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => ({ x: 0, y: 0 })),
    );

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      if (!visibleRef.current) return;

      targetPointer.smoothPhase += (targetPointer.phase - targetPointer.smoothPhase) * 0.1;
      const t = targetPointer.smoothPhase;
      ctx.clearRect(0, 0, vw, vh);

      // Smooth pointer inertia for organic cursor ripples across the terrain
      smoothPointer.x += (targetPointer.x - smoothPointer.x) * 0.1;
      smoothPointer.y += (targetPointer.y - smoothPointer.y) * 0.1;
      smoothPointer.strength += ((targetPointer.active ? 1 : 0) - smoothPointer.strength) * 0.08;

      const tiltX = smoothPointer.x * 0.35 * smoothPointer.strength;
      const tiltY = smoothPointer.y * 0.16 * smoothPointer.strength;

      const horizonY = vh * 0.31;

      for (let r = 0; r < rows; r++) {
        // u = 0 (far horizon ridge) -> u = 1 (foreground bottom sweeping past edges)
        const u = r / (rows - 1);
        const perspScale = 1 + u * 0.55;
        const groundY = horizonY + Math.pow(u, 1.18) * vh * 0.88;
        const depth = 1.2 + (1 - u) * 4.6;

        for (let c = 0; c < cols; c++) {
          const normC = c / (cols - 1) - 0.5;
          const nx = normC * 14.0;
          let h = ridgeNoise(nx, depth, seed, t) * 1.18;

          if (smoothPointer.strength > 0.01) {
            const dx = normC * 2 - smoothPointer.x;
            const dz = (u - 0.5) * 2 - smoothPointer.y;
            const dist = Math.hypot(dx, dz);
            const ripple = Math.sin(dist * 7 - t * 4.5) * 0.14;
            h += (Math.exp(-dist * dist * 4.2) * 0.62 + ripple * Math.exp(-dist * dist * 2.0)) * smoothPointer.strength;
          }

          // Edge-to-edge horizontal span so ridges fill 100% of card width on every row
          const sx = vw * 0.5 + normC * vw * 1.32 * perspScale + tiltX * vw * 0.045 * (1 - u * 0.4);
          const sy = groundY - h * vh * 0.24 * (0.65 + u * 0.55) + tiltY * 20 * u;
          pts[r]![c]!.x = sx;
          pts[r]![c]!.y = sy;
        }
      }

      ctx.lineWidth = 0.85;
      ctx.strokeStyle = lineColor;

      // Horizontal contour lines
      for (let r = 0; r < rows; r++) {
        ctx.beginPath();
        for (let c = 0; c < cols; c++) {
          const pt = pts[r]![c]!;
          if (c === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Cross wireframe lines
      if (ridgeHighlightColor) {
        ctx.strokeStyle = ridgeHighlightColor;
      }
      for (let c = 0; c < cols; c++) {
        ctx.beginPath();
        for (let r = 0; r < rows; r++) {
          const pt = pts[r]![c]!;
          if (r === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
    };

    rafId = requestAnimationFrame(draw);

    const host = canvas.closest("[data-terrain-card]") ?? canvas.parentElement;
    const onMove = (e: Event) => {
      const me = e as MouseEvent;
      const rect = canvas.getBoundingClientRect();
      if (targetPointer.hasPos) {
        const d = Math.hypot(me.clientX - targetPointer.lastPx, me.clientY - targetPointer.lastPy);
        if (d < 160) {
          targetPointer.phase += d * 0.004;
        }
      }
      targetPointer.lastPx = me.clientX;
      targetPointer.lastPy = me.clientY;
      targetPointer.hasPos = true;
      targetPointer.x = ((me.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      targetPointer.y = ((me.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      targetPointer.active = true;
      pointerRef.current = { ...targetPointer };
    };
    const onLeave = () => {
      targetPointer.active = false;
      targetPointer.hasPos = false;
      pointerRef.current.active = false;
    };
    const onScroll = () => {
      targetPointer.phase += 0.035;
    };

    host?.addEventListener("mousemove", onMove);
    host?.addEventListener("mouseleave", onLeave);
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      host?.removeEventListener("mousemove", onMove);
      host?.removeEventListener("mouseleave", onLeave);
    };
  }, [lineColor, ridgeHighlightColor, seed]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none block h-full w-full ${className}`}
      aria-hidden="true"
    />
  );
}

interface GlobeNode {
  lat: number;
  lon: number;
}

const GLOBE_NODES: GlobeNode[] = [
  { lat: 0.72, lon: -1.35 },
  { lat: 0.88, lon: 0.15 },
  { lat: 0.55, lon: 1.85 },
  { lat: -0.45, lon: -0.82 },
  { lat: -0.58, lon: 2.45 },
  { lat: 0.18, lon: 0.52 },
];

const GLOBE_ARCS: [number, number][] = [
  [0, 1],
  [1, 2],
  [1, 5],
  [3, 5],
  [2, 4],
];

function isLandMass(lat: number, lon: number): boolean {
  const n1 =
    Math.sin(lon * 2.1 + 0.4) * Math.cos(lat * 2.4 - 0.3) +
    0.55 * Math.sin(lon * 4.3 - lat * 3.1) +
    0.35 * Math.cos(lon * 6.7 + lat * 5.2);
  return n1 > 0.12;
}

/**
 * Interactive 60fps 3D dotted globe with great-circle arcs and pulsing network hubs matching Video 3.
 */
export function DottedGlobeCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let size = canvas.clientWidth || 460;

    const resize = () => {
      size = Math.min(canvas.clientWidth || 460, canvas.clientHeight || 460);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Precompute spherical surface points
    const spherePoints: { x: number; y: number; z: number; land: boolean }[] = [];
    const latSteps = 44;
    for (let i = 1; i < latSteps; i++) {
      const lat = -Math.PI * 0.5 + (i / latSteps) * Math.PI;
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat);
      const lonSteps = Math.max(8, Math.round(88 * cosLat));
      for (let j = 0; j < lonSteps; j++) {
        const lon = (j / lonSteps) * Math.PI * 2 - Math.PI;
        spherePoints.push({
          x: cosLat * Math.cos(lon),
          y: sinLat,
          z: cosLat * Math.sin(lon),
          land: isLandMass(lat, lon),
        });
      }
    }

    let rafId = 0;
    const start = performance.now();

    const project = (x: number, y: number, z: number, rotY: number, cx: number, cy: number, r: number) => {
      const tilt = 0.24;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const rx = x * cosY + z * sinY;
      const rz = -x * sinY + z * cosY;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const ry = y * cosT - rz * sinT;
      const fz = y * sinT + rz * cosT;
      return {
        sx: cx + rx * r,
        sy: cy - ry * r,
        pz: fz,
      };
    };

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (!visibleRef.current) return;

      const t = (now - start) * 0.001;
      const rotY = t * 0.22;
      const cx = size * 0.5;
      const cy = size * 0.5;
      const r = size * 0.42;

      ctx.clearRect(0, 0, size, size);

      // Soft inner globe atmospheric sphere gradient
      const bgGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
      bgGrad.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      bgGrad.addColorStop(0.65, "rgba(218, 226, 255, 0.38)");
      bgGrad.addColorStop(1, "rgba(130, 152, 248, 0.26)");
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle outer orbital halo ring
      ctx.strokeStyle = "rgba(45, 55, 72, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.07, -Math.PI * 0.85, Math.PI * 0.22);
      ctx.stroke();

      // Draw spherical dotted continents & ocean grid
      for (const pt of spherePoints) {
        const p = project(pt.x, pt.y, pt.z, rotY, cx, cy, r);
        if (p.pz < -0.15) continue;
        const front = Math.max(0, (p.pz + 0.15) / 1.15);
        if (pt.land) {
          ctx.fillStyle = `rgba(68, 92, 224, ${(0.18 + front * 0.55).toFixed(3)})`;
          ctx.fillRect(p.sx - 1.1, p.sy - 1.1, 2.2, 2.2);
        } else if (front > 0.35) {
          ctx.fillStyle = `rgba(148, 163, 240, ${(front * 0.16).toFixed(3)})`;
          ctx.fillRect(p.sx - 0.6, p.sy - 0.6, 1.2, 1.2);
        }
      }

      // Project hub nodes
      const nodePositions = GLOBE_NODES.map((n) => {
        const x = Math.cos(n.lat) * Math.cos(n.lon);
        const y = Math.sin(n.lat);
        const z = Math.cos(n.lat) * Math.sin(n.lon);
        return { x, y, z, ...project(x, y, z, rotY, cx, cy, r) };
      });

      // Draw curved elevated great-circle connection arcs + traveling signal dot
      for (let aIdx = 0; aIdx < GLOBE_ARCS.length; aIdx++) {
        const [iA, iB] = GLOBE_ARCS[aIdx]!;
        const nA = nodePositions[iA]!;
        const nB = nodePositions[iB]!;
        if (nA.pz < -0.2 && nB.pz < -0.2) continue;

        const steps = 28;
        ctx.strokeStyle = "rgba(55, 65, 81, 0.45)";
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        let started = false;
        let pulsePt: { sx: number; sy: number; pz: number } | null = null;
        const pulsePhase = (t * 0.45 + aIdx * 0.27) % 1;

        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const ix = nA.x * (1 - u) + nB.x * u;
          const iy = nA.y * (1 - u) + nB.y * u;
          const iz = nA.z * (1 - u) + nB.z * u;
          const len = Math.hypot(ix, iy, iz) || 1;
          const alt = 1 + Math.sin(u * Math.PI) * 0.24;
          const proj = project((ix / len) * alt, (iy / len) * alt, (iz / len) * alt, rotY, cx, cy, r);
          if (!started) {
            ctx.moveTo(proj.sx, proj.sy);
            started = true;
          } else {
            ctx.lineTo(proj.sx, proj.sy);
          }
          if (Math.abs(u - pulsePhase) < 1 / steps) {
            pulsePt = proj;
          }
        }
        ctx.stroke();

        if (pulsePt && pulsePt.pz > -0.1) {
          ctx.fillStyle = "#2734D8";
          ctx.beginPath();
          ctx.arc(pulsePt.sx, pulsePt.sy, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw pulsing network hub nodes
      for (let idx = 0; idx < nodePositions.length; idx++) {
        const np = nodePositions[idx]!;
        if (np.pz < -0.08) continue;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.5 + idx);
        ctx.fillStyle = "rgba(75, 85, 99, 0.28)";
        ctx.beginPath();
        ctx.arc(np.sx, np.sy, 8 + pulse * 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#1E293B";
        ctx.beginPath();
        ctx.arc(np.sx, np.sy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={`block aspect-square w-full max-w-[460px] ${className}`}
      aria-label="LuminaAI distributed orchestration topology globe"
    />
  );
}

/**
 * Flowing cobalt-blue silk wave ribbons for the dark Impact section (matching Video 3).
 */
export function CobaltWaveCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 },
    );
    io.observe(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let vw = canvas.clientWidth || 1000;
    let vh = canvas.clientHeight || 560;

    const resize = () => {
      vw = canvas.clientWidth || 1000;
      vh = canvas.clientHeight || 560;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (!visibleRef.current) return;

      const t = (now - start) * 0.00065;
      ctx.clearRect(0, 0, vw, vh);

      // Soft ambient blue radial pools
      const pool = ctx.createRadialGradient(vw * 0.62, vh * 0.55, 20, vw * 0.62, vh * 0.55, vw * 0.65);
      pool.addColorStop(0, "rgba(37, 74, 240, 0.42)");
      pool.addColorStop(0.5, "rgba(18, 35, 130, 0.22)");
      pool.addColorStop(1, "rgba(5, 6, 17, 0)");
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, vw, vh);

      // Multiple undulating translucent ribbon waves
      for (let w = 0; w < 4; w++) {
        const grad = ctx.createLinearGradient(0, vh * 0.25, vw, vh * 0.95);
        grad.addColorStop(0, "rgba(29, 78, 216, 0.08)");
        grad.addColorStop(0.5, `rgba(37, 99, 235, ${(0.18 + w * 0.05).toFixed(2)})`);
        grad.addColorStop(1, "rgba(15, 23, 82, 0.04)");
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.moveTo(0, vh);
        for (let x = 0; x <= vw; x += 28) {
          const nx = x / vw;
          const y =
            vh * (0.48 + w * 0.08) +
            Math.sin(nx * 4.2 + t + w * 1.1) * 65 +
            Math.cos(nx * 7.5 - t * 1.3 + w) * 32;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(vw, vh);
        ctx.closePath();
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none block h-full w-full ${className}`}
      aria-hidden="true"
    />
  );
}

interface ScrollRevealWordProps {
  word: string;
  progress: MotionValue<number>;
  range: [number, number];
}

function ScrollRevealWord({ word, progress, range }: ScrollRevealWordProps) {
  const color = useTransform(progress, range, ["#E2E0DA", "#2734D8"]);
  return (
    <motion.span style={{ color }} className="inline-block">
      {word}&nbsp;
    </motion.span>
  );
}

/**
 * Scroll-linked word-by-word color fill reveal matching Video 3's editorial manifesto section.
 */
export function ScrollRevealText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.88", "end 0.38"],
  });

  const words = text.split(" ");
  return (
    <p ref={ref} className={`relative ${className}`}>
      {words.map((word, idx) => {
        const start = idx / words.length;
        const end = Math.min(1, start + 2.2 / words.length);
        return (
          <ScrollRevealWord
            key={`${word}-${idx}`}
            word={word}
            progress={scrollYProgress}
            range={[start, end]}
          />
        );
      })}
    </p>
  );
}
