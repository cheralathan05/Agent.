"use client";

import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { BRAND } from "@/config/brand";

const LETTERS = BRAND.name.toLowerCase().split("");

/** 12 extruded 3D ribbon slice colors from deep back (vermilion) to front (cobalt-violet) */
const SLICE_COLORS = [
  "#FF3B1D",
  "#FF4B2B",
  "#FF5B38",
  "#FF6B47",
  "#FF7B57",
  "#FF8B68",
  "#F4817D",
  "#D96EA3",
  "#B45BC9",
  "#8E4EE2",
  "#5D42E6",
  "#3B38DF",
] as const;

interface LetterPhysics {
  y: number;
  tilt: number;
  scaleY: number;
  smearX: number;
  smearY: number;
  warmth: number;
}

/**
 * Hero matching Video 1 (`sbwebdesign.ch`): full-width cobalt wordmark inside a Figma
 * selection frame that erupts across neighboring letters into a 12-layer 3D vermilion-to-cobalt
 * ribbon wave following the cursor anywhere across the hero and springing back cleanly on leave.
 */
export function SbHero() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const agentCursorRef = useRef<HTMLDivElement | null>(null);
  const coreCursorRef = useRef<HTMLDivElement | null>(null);
  const letterWrapRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const warmFaceRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const sliceLayerRefs = useRef<(HTMLSpanElement | null)[][]>(
    LETTERS.map(() => SLICE_COLORS.map(() => null)),
  );

  useEffect(() => {
    const physics: LetterPhysics[] = LETTERS.map(() => ({
      y: 0,
      tilt: 0,
      scaleY: 1,
      smearX: 0,
      smearY: 0,
      warmth: 0,
    }));

    const pointer = {
      active: false,
      normX: 0.5,
      normY: 0.5,
      vx: 0,
      vy: 0,
      lastX: 0,
      lastY: 0,
      hasLast: false,
    };

    let rafId = 0;
    let running = false;

    const applyToDom = (i: number, p: LetterPhysics) => {
      const wrap = letterWrapRefs.current[i];
      if (wrap) {
        wrap.style.transform = `translate3d(0, ${p.y.toFixed(2)}px, 0) rotate(${p.tilt.toFixed(2)}deg) scaleY(${p.scaleY.toFixed(4)})`;
      }

      const warmFace = warmFaceRefs.current[i];
      if (warmFace) {
        warmFace.style.opacity = Math.min(1, Math.max(0, p.warmth)).toFixed(3);
      }

      const slices = sliceLayerRefs.current[i];
      const total = SLICE_COLORS.length;
      for (let k = 0; k < total; k++) {
        const el = slices?.[k];
        if (!el) continue;
        const depth = (total - k) / total;
        const dx = p.smearX * depth;
        const dy = p.smearY * depth;
        const opacity = p.warmth > 0.015 ? 0.94 - k * 0.024 : 0;
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
        el.style.opacity = opacity.toFixed(3);
      }
    };

    const tick = () => {
      let stillMoving = pointer.active;

      pointer.vx *= 0.86;
      pointer.vy *= 0.86;

      const count = LETTERS.length;
      if (agentCursorRef.current) {
        const ax = pointer.active ? (pointer.normX - 0.5) * -28 : 0;
        const ay = pointer.active ? (pointer.normY - 0.5) * 18 : 0;
        agentCursorRef.current.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0)`;
      }
      if (coreCursorRef.current) {
        const cxOff = pointer.active ? (pointer.normX - 0.5) * 20 : 0;
        const cyOff = pointer.active ? (pointer.normY - 0.5) * -12 : 0;
        coreCursorRef.current.style.transform = `translate3d(${cxOff.toFixed(1)}px, ${cyOff.toFixed(1)}px, 0)`;
      }
      for (let i = 0; i < count; i++) {
        const p = physics[i];
        if (!p) continue;
        const centerNorm = (i + 0.5) / count;
        const dx = centerNorm - pointer.normX;
        const dy = 0.5 - pointer.normY;

        let targetY = 0;
        let targetTilt = 0;
        let targetScaleY = 1;
        let targetSmearX = 0;
        let targetSmearY = 0;
        let targetWarmth = 0;

        if (pointer.active) {
          // Broad wave falloff across ~3-4 adjacent letters like sbwebdesign.ch
          const prox = Math.exp(-(dx * dx) / (0.24 * 0.24));
          const speedBoost = Math.min(1.6, Math.hypot(pointer.vx, pointer.vy) * 0.05);

          targetY = -prox * (18 + speedBoost * 9) - dy * prox * 14;
          targetTilt = Math.max(-15, Math.min(15, dx * -26 * prox + pointer.vx * 0.4 * prox));
          targetScaleY = 1 + prox * 0.095;
          targetSmearX = prox * (dx * -52 - pointer.vx * 1.25);
          targetSmearY = prox * (18 + Math.abs(dx) * 16 - dy * 24 - pointer.vy * 0.8);
          targetWarmth = Math.min(1, prox * 1.25);
        }

        const ease = pointer.active ? 0.22 : 0.14;
        p.y += (targetY - p.y) * ease;
        p.tilt += (targetTilt - p.tilt) * ease;
        p.scaleY += (targetScaleY - p.scaleY) * ease;
        p.smearX += (targetSmearX - p.smearX) * ease;
        p.smearY += (targetSmearY - p.smearY) * ease;
        p.warmth += (targetWarmth - p.warmth) * ease;

        if (
          Math.abs(p.y - targetY) > 0.04 ||
          Math.abs(p.smearX - targetSmearX) > 0.04 ||
          Math.abs(p.smearY - targetSmearY) > 0.04 ||
          Math.abs(p.warmth - targetWarmth) > 0.005
        ) {
          stillMoving = true;
        }

        applyToDom(i, p);
      }

      if (stillMoving) {
        rafId = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const startLoop = () => {
      if (!running) {
        running = true;
        rafId = requestAnimationFrame(tick);
      }
    };

    const sec = sectionRef.current;
    const frame = frameRef.current;
    if (!sec || !frame) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = frame.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.active = true;
      pointer.normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointer.normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      if (pointer.hasLast) {
        pointer.vx = Math.max(-38, Math.min(38, e.clientX - pointer.lastX));
        pointer.vy = Math.max(-38, Math.min(38, e.clientY - pointer.lastY));
      }
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.hasLast = true;
      startLoop();
    };

    const handlePointerLeave = () => {
      pointer.active = false;
      pointer.hasLast = false;
      startLoop();
    };

    sec.addEventListener("pointermove", handlePointerMove);
    sec.addEventListener("pointerleave", handlePointerLeave);
    return () => {
      sec.removeEventListener("pointermove", handlePointerMove);
      sec.removeEventListener("pointerleave", handlePointerLeave);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative flex min-h-[90vh] w-full flex-col justify-between overflow-hidden bg-[#F4F0E8] px-5 pt-24 pb-10 text-[#141416] sm:px-10"
    >
      {/* Top Micro Metadata Row */}
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between font-mono text-[10px] tracking-[0.18em] text-[#3B3A37] uppercase sm:text-[11px]">
        <span>AUTONOMOUS AGENT DESIGN &amp; EXECUTION</span>
        <span>LOCAL-FIRST // VERSION {BRAND.version}</span>
      </div>

      {/* Centerpiece Extruded Ribbon Wordmark inside Selection Box */}
      <div className="relative mx-auto my-auto flex w-full max-w-[1380px] flex-col items-center pt-14 pb-10">
        {/* Multiplayer Cursor: Agent (Vermilion) — follows cursor parallax cleanly without idle loop */}
        <div
          ref={agentCursorRef}
          className="pointer-events-none absolute top-1 right-[6%] z-20 hidden items-start gap-1 transition-transform duration-300 ease-out sm:flex"
        >
          <svg viewBox="0 0 18 18" className="size-4 text-[#FF4B2B]" fill="currentColor">
            <path d="M2 1L16 8L9.5 10.5L7 16.5L2 1Z" />
          </svg>
          <span className="mt-3 rounded-full bg-[#FF4B2B] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white shadow-sm">
            Agent
          </span>
        </div>

        {/* Figma-Style Selection Frame */}
        <div
          ref={frameRef}
          data-testid="hero-wordmark-frame"
          className="relative w-full border border-[#2734D8]/60 px-2 py-8 sm:px-4 sm:py-12"
        >
          {/* 4 Corner Anchor Squares */}
          <span className="absolute -top-1 -left-1 size-2 border border-[#2734D8] bg-white" />
          <span className="absolute -top-1 -right-1 size-2 border border-[#2734D8] bg-white" />
          <span className="absolute -bottom-1 -left-1 size-2 border border-[#2734D8] bg-white" />
          <span className="absolute -right-1 -bottom-1 size-2 border border-[#2734D8] bg-white" />

          {/* Interactive 12-Layer 3D Ribbon Letters */}
          <div className="flex w-full items-center justify-center overflow-visible select-none">
            {LETTERS.map((char, idx) => (
              <span
                key={`${char}-${idx}`}
                ref={(el) => {
                  letterWrapRefs.current[idx] = el;
                }}
                style={{ willChange: "transform" }}
                className="relative inline-block cursor-default px-[0.005em] font-sans text-[clamp(58px,18.8vw,264px)] leading-[0.86] font-extrabold tracking-[-0.068em]"
              >
                {/* 12 Extruded 3D Smear Ribbon Slices behind each letter */}
                {SLICE_COLORS.map((color, sliceIdx) => (
                  <span
                    key={sliceIdx}
                    aria-hidden="true"
                    ref={(el) => {
                      if (sliceLayerRefs.current[idx]) {
                        sliceLayerRefs.current[idx][sliceIdx] = el;
                      }
                    }}
                    style={{
                      color,
                      opacity: 0,
                      willChange: "transform, opacity",
                    }}
                    className="pointer-events-none absolute inset-0"
                  >
                    {char}
                  </span>
                ))}

                {/* Crisp Resting Cobalt Letter */}
                <span className="relative text-[#2734D8]">{char}</span>

                {/* Smooth Gradient Overlay blended in under active cursor proximity */}
                <span
                  aria-hidden="true"
                  ref={(el) => {
                    warmFaceRefs.current[idx] = el;
                  }}
                  style={{ opacity: 0, willChange: "opacity" }}
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#2734D8] via-[#7A44E4] to-[#FF4B2B] bg-clip-text text-transparent"
                >
                  {char}
                </span>
              </span>
            ))}
          </div>

          {/* Bottom Dimension Pill */}
          <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-sm bg-[#2734D8] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white shadow-sm">
            Display · 240 px
          </div>
        </div>

        {/* Interactive Enter Workspace CTA right beneath Display · 240 px */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-20 mt-10 flex justify-center sm:mt-12"
        >
          <Link
            href="/workspace"
            data-testid="hero-enter-workspace-btn"
            className="group relative inline-flex items-center justify-center active:scale-[0.97] transition-transform duration-150"
          >
            {/* Ambient Cobalt -> Vermilion Aura on Hover */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1.5 rounded-full bg-gradient-to-r from-[#2734D8] via-[#7A44E4] to-[#FF4B2B] opacity-0 blur-md transition-opacity duration-500 group-hover:opacity-55"
            />

            {/* Extruded 3D Ribbon Offset Plate (echoes monolith wordmark physics) */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-r from-[#2734D8] to-[#FF4B2B] opacity-0 transition-all duration-300 ease-out group-hover:translate-x-1.5 group-hover:translate-y-1.5 group-hover:opacity-100"
            />

            {/* Primary Tactile Obsidian Pill Surface */}
            <span className="relative flex items-center gap-3.5 overflow-hidden rounded-full border border-white/15 bg-[#141416] py-3 pr-3 pl-6 text-[#F4F0E8] shadow-[0_14px_34px_rgba(20,20,22,0.2)] transition-colors duration-300 group-hover:border-white/25 sm:py-3.5 sm:pr-3.5 sm:pl-7">
              {/* Diagonal Specular Sheen Sweep */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
              />

              {/* Live Status Pulse Beacon */}
              <span className="relative flex size-2.5 items-center justify-center">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#FF4B2B] opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-[#FF4B2B] transition-colors duration-300 group-hover:bg-[#FF6B47]" />
              </span>

              {/* Kinetic Vertical Text Roll */}
              <span className="relative inline-flex h-5 flex-col overflow-hidden font-sans text-xs font-semibold tracking-[0.04em] uppercase sm:text-sm">
                <span className="flex h-5 shrink-0 items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full">
                  Enter Workspace
                </span>
                <span
                  aria-hidden="true"
                  className="flex h-5 shrink-0 items-center text-white transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full"
                >
                  Enter Workspace
                </span>
              </span>

              {/* Cobalt -> Vermilion Sliding Arrow Orb */}
              <span className="relative flex size-8 items-center justify-center overflow-hidden rounded-full bg-[#2734D8] text-white transition-colors duration-300 group-hover:bg-[#FF4B2B] sm:size-9">
                <ArrowRight className="size-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-6" />
                <ArrowRight
                  aria-hidden="true"
                  className="absolute size-4 -translate-x-6 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0"
                />
              </span>
            </span>
          </Link>
        </motion.div>
      </div>

      {/* Bottom Statement & Scroll Hint */}
      <div className="mx-auto flex w-full max-w-[1440px] items-end justify-between gap-4">
        <div className="relative">
          {/* Multiplayer Cursor: Core (Cobalt) */}
          <div
            ref={coreCursorRef}
            className="pointer-events-none mb-2 flex items-center gap-1 transition-transform duration-300 ease-out"
          >
            <svg viewBox="0 0 18 18" className="size-3.5 text-[#2734D8]" fill="currentColor">
              <path d="M2 1L16 8L9.5 10.5L7 16.5L2 1Z" />
            </svg>
            <span className="rounded-full bg-[#2734D8] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white">
              Core
            </span>
          </div>

          <p className="font-sans text-3xl leading-[1.06] font-bold tracking-[-0.03em] text-[#141416] sm:text-5xl">
            Agents that are
            <br />
            <span className="relative inline-block text-[#2734D8]">
              not forgotten.
              <svg
                viewBox="0 0 260 16"
                className="mt-0.5 h-3 w-full overflow-visible"
                aria-hidden="true"
              >
                <motion.path
                  d="M 2 9 Q 130 2 256 10"
                  fill="none"
                  stroke="#FF4B2B"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1.1, delay: 0.3, ease: "easeOut" }}
                />
              </svg>
            </span>
          </p>
        </div>

        <a
          href="#manifest"
          className="font-mono text-xs tracking-wider text-[#3B3A37] transition-colors hover:text-[#2734D8]"
        >
          Scroll ↓
        </a>
      </div>
    </section>
  );
}
