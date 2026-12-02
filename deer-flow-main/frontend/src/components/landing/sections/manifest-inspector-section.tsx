"use client";

import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface StepMeta {
  id: string;
  tag: string;
  note: string;
  targetProgress: number;
  cursorY: number;
}

const STEPS: StepMeta[] = [
  { id: "00", tag: "Raw version", note: "Initial prompt spec", targetProgress: 0.04, cursorY: 6 },
  { id: "01", tag: "Size", note: "Larger. Much larger.", targetProgress: 0.24, cursorY: 34 },
  { id: "02", tag: "Weight", note: "More weight.", targetProgress: 0.44, cursorY: 72 },
  { id: "03", tag: "Distances", note: "Tighter, it breathes better.", targetProgress: 0.62, cursorY: 112 },
  { id: "04", tag: "Color", note: "One accent is enough.", targetProgress: 0.80, cursorY: 198 },
  { id: "05", tag: "Details", note: "This. Ship it ✓", targetProgress: 0.96, cursorY: 238 },
];

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function segment(p: number, start: number, end: number) {
  return clamp01((p - start) / (end - start));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * clamp01(t);
}

/**
 * Sticky Scroll-Scrubbed Typography Manifest Inspector matching Video 1 (`sbwebdesign.ch` // HOW WE THINK).
 * Smoothly interpolates Size (16 -> 83), Weight (400 -> 790), Tracking (0% -> -5.0%), Rows (150% -> 92%),
 * Accent Color, Underlining (0% -> 100%), the gliding Agent cursor + attached note, and the Core collaborator
 * cursor flying from bottom-left onto "by hand." with its pill bubble at Decision 05.
 */
export function ManifestInspectorSection() {
  const outerRef = useRef<HTMLElement | null>(null);
  const targetProgressRef = useRef(0);
  const [p, setP] = useState(0);

  const { scrollYProgress } = useScroll({
    target: outerRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    targetProgressRef.current = clamp01(latest);
  });

  // Smooth rAF interpolation so both scrolling and row clicks animate seamlessly
  useEffect(() => {
    let rafId = 0;
    let current = 0;
    const tick = () => {
      const target = targetProgressRef.current;
      const diff = target - current;
      if (Math.abs(diff) > 0.0008) {
        current += diff * 0.16;
        setP(current);
      } else if (current !== target) {
        current = target;
        setP(current);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Derive active decision index from continuous progress p in [0, 1]
  const stepIdx =
    p < 0.12
      ? 0
      : p < 0.36
        ? 1
        : p < 0.54
          ? 2
          : p < 0.72
            ? 3
            : p < 0.88
              ? 4
              : 5;
  const activeStep = STEPS[stepIdx]!;

  // Continuous interpolated typography parameters matching sbwebdesign.ch frames
  const tSize = segment(p, 0.10, 0.34);
  const tWeight = segment(p, 0.34, 0.52);
  const tDist = segment(p, 0.52, 0.70);
  const tColor = segment(p, 0.70, 0.84);
  const tUnderline = segment(p, 0.84, 0.96);
  const tCoreFlight = segment(p, 0.82, 0.94);

  const displaySize = Math.round(lerp(16, 83, tSize));
  const cssFontSize = lerp(16, 56, tSize); // responsive artboard fit
  const weight = Math.round(lerp(400, 790, tWeight));
  const trackingPct = lerp(0, -5.0, tDist);
  const letterSpacing = `${(trackingPct * 0.009).toFixed(4)}em`;
  const rowPct = Math.round(lerp(150, 92, lerp(0, 1, tSize * 0.65 + tDist * 0.35)));
  const lineHeight = +(rowPct / 100).toFixed(2);
  const accentIsCobalt = tColor > 0.45;
  const accentHex = accentIsCobalt ? "#2734D8" : "#121213";
  const underlinePct = Math.round(tUnderline * 100);

  const boxW = Math.round(lerp(543, 1038, Math.min(1, tSize * 1.1)));
  const boxH = Math.round(lerp(24, tDist > 0.5 ? 229 : 274, tSize));

  const jumpTo = (idx: number) => {
    const step = STEPS[idx];
    if (step) targetProgressRef.current = step.targetProgress;
  };

  return (
    <section
      id="manifest"
      ref={outerRef}
      className="relative w-full bg-[#111114] text-white lg:h-[280vh]"
      style={{
        backgroundImage:
          "radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)",
        backgroundSize: "16px 16px",
      }}
    >
      <div className="w-full px-5 py-16 sm:px-10 lg:sticky lg:top-0 lg:flex lg:min-h-screen lg:items-center lg:py-12">
        <div className="mx-auto w-full max-w-[1440px]">
          {/* Top Inspector Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-xs text-zinc-400">
            <span>{"// HOW WE THINK"}</span>
            <div className="flex items-center gap-2">
              <div className="mr-2 hidden items-center gap-1 sm:flex">
                {STEPS.map((d, idx) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => jumpTo(idx)}
                    className={`h-1.5 cursor-pointer rounded-full transition-all duration-300 ${
                      idx <= stepIdx ? "w-5 bg-[#2734D8]" : "w-2 bg-white/15"
                    }`}
                    aria-label={`Jump to decision ${d.id}: ${d.tag}`}
                  />
                ))}
              </div>
              <span>Decision {activeStep.id}</span>
              <span className="rounded-full bg-[#2734D8] px-2.5 py-0.5 text-[11px] font-medium text-white transition-all duration-300">
                {activeStep.tag}
              </span>
              <span className="text-zinc-500">/05</span>
            </div>
          </div>

          <div className="mt-4 font-mono text-[11px] text-zinc-500">
            # manifest Desktop · 1440
          </div>

          {/* Main Split: White Artboard (Left) + Dark Inspector (Right) */}
          <div className="mt-3 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Artboard Canvas */}
            <div className="relative flex min-h-[400px] items-center justify-start overflow-hidden rounded-sm bg-[#FAF9F6] p-8 text-[#121212] shadow-2xl sm:min-h-[480px] sm:p-14 lg:col-span-9">
              <div className="relative border border-[#2734D8]/60 p-3 sm:p-5">
                <span className="absolute -top-1 -left-1 size-2 border border-[#2734D8] bg-white" />
                <span className="absolute -top-1 -right-1 size-2 border border-[#2734D8] bg-white" />
                <span className="absolute -bottom-1 -left-1 size-2 border border-[#2734D8] bg-white" />
                <span className="absolute -right-1 -bottom-1 size-2 border border-[#2734D8] bg-white" />

                <p
                  style={{
                    fontSize: `clamp(${Math.max(15, cssFontSize * 0.56).toFixed(1)}px, ${(cssFontSize / 14.2).toFixed(2)}vw, ${cssFontSize.toFixed(1)}px)`,
                    fontWeight: weight,
                    letterSpacing,
                    lineHeight,
                  }}
                  className="max-w-4xl font-sans"
                >
                  An agent is a thousand small decisions. We meet each of them{" "}
                  <span
                    style={{ color: accentHex }}
                    className="relative inline-block transition-colors duration-300"
                  >
                    by hand.
                    <svg
                      viewBox="0 0 210 14"
                      className="mt-0.5 h-2.5 w-full overflow-visible"
                      aria-hidden="true"
                    >
                      <path
                        d="M 2 7 Q 105 2 206 8"
                        fill="none"
                        stroke="#FF4B2B"
                        strokeWidth="4"
                        strokeLinecap="round"
                        pathLength={1}
                        strokeDasharray={1}
                        strokeDashoffset={1 - tUnderline}
                        style={{ opacity: tUnderline > 0.02 ? 1 : 0 }}
                      />
                    </svg>
                  </span>
                </p>

                <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 rounded-sm bg-[#2734D8] px-2 py-0.5 font-mono text-[10px] text-white tabular-nums">
                  {boxW} × {boxH}
                </div>
              </div>

              {/* Collaborator Core Cursor: starts bottom-left and flies straight onto "by hand." */}
              <div
                style={{
                  left: `${lerp(6, 51, tCoreFlight).toFixed(1)}%`,
                  bottom: `${lerp(7, 30, tCoreFlight).toFixed(1)}%`,
                }}
                className="pointer-events-none absolute z-20 flex items-center gap-1.5"
              >
                <svg viewBox="0 0 18 18" className="size-3.5 shrink-0 text-[#2734D8]" fill="currentColor">
                  <path d="M2 1L16 8L9.5 10.5L7 16.5L2 1Z" />
                </svg>
                <span className="rounded-full bg-[#2734D8] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white shadow">
                  Core
                </span>
                {tCoreFlight > 0.55 && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="rounded-xl border border-black/10 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[#141416] shadow-md"
                  >
                    And it executes ✓
                  </motion.span>
                )}
              </div>
            </div>

            {/* Right-Hand Interactive Property Inspector */}
            <div className="relative rounded-xl border border-white/10 bg-[#18181C] p-5 font-mono text-xs lg:col-span-3">
              <div className="border-b border-white/10 pb-3 text-zinc-300">
                T Manifest
              </div>

              <div className="relative mt-4">
                {/* Gliding Vermilion Agent Cursor + Attached Tooltip Bubble directly following active row */}
                <motion.div
                  animate={{ y: activeStep.cursorY }}
                  transition={{ type: "spring", stiffness: 250, damping: 24 }}
                  className="pointer-events-none absolute top-0 right-14 z-30 hidden flex-col items-end lg:flex"
                >
                  <div className="flex items-start gap-1">
                    <svg viewBox="0 0 18 18" className="size-3.5 shrink-0 text-[#FF4B2B]" fill="currentColor">
                      <path d="M2 1L16 8L9.5 10.5L7 16.5L2 1Z" />
                    </svg>
                    <span className="mt-2 rounded-full bg-[#FF4B2B] px-2 py-0.5 font-mono text-[9px] font-medium text-white shadow">
                      Agent
                    </span>
                  </div>
                  {stepIdx >= 1 && (
                    <div className="mt-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 font-sans text-[11px] font-medium whitespace-nowrap text-[#141416] shadow-lg">
                      {activeStep.note}
                    </div>
                  )}
                </motion.div>

                <div className="text-[10px] tracking-wider text-zinc-500 uppercase">
                  Typography
                </div>

                <div className="mt-2 space-y-1.5">
                  {[
                    { label: "Size", val: `${displaySize}`, idx: 1 },
                    { label: "Weight", val: `${weight}`, idx: 2 },
                    { label: "Tracking", val: `${trackingPct.toFixed(1)}%`, idx: 3 },
                    { label: "rows", val: `${rowPct}%`, idx: 3 },
                  ].map((row) => {
                    const active = stepIdx === row.idx;
                    return (
                      <button
                        key={row.label}
                        type="button"
                        onClick={() => jumpTo(row.idx)}
                        className={`flex h-8 w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-left transition-colors ${
                          active
                            ? "border border-[#2734D8] bg-[#2734D8]/25 text-white"
                            : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                        }`}
                      >
                        <span>{row.label}</span>
                        <span className="tabular-nums">{row.val}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 text-[10px] tracking-wider text-zinc-500 uppercase">
                  Color &amp; Details
                </div>

                <div className="mt-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => jumpTo(4)}
                    className={`flex h-8 w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-left transition-colors ${
                      stepIdx === 4
                        ? "border border-[#2734D8] bg-[#2734D8]/25 text-white"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-xs transition-colors"
                        style={{ backgroundColor: accentHex }}
                      />
                      accent
                    </span>
                    <span className="tabular-nums">{accentHex}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpTo(5)}
                    className={`flex h-8 w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-left transition-colors ${
                      stepIdx === 5
                        ? "border border-[#2734D8] bg-[#2734D8]/25 text-white"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                    }`}
                  >
                    <span>Underlining</span>
                    <span className="tabular-nums">
                      {underlinePct === 0 ? "Off" : `${underlinePct}%`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Mobile fallback status pill */}
              <div className="mt-6 flex items-center justify-between rounded-lg bg-white px-3 py-2 font-sans text-[11px] font-medium text-[#141416] shadow lg:hidden">
                <span>{activeStep.note}</span>
                <span className="rounded-full bg-[#FF4B2B] px-2 py-0.5 font-mono text-[9px] text-white">
                  Agent
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
