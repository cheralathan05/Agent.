"use client";

import { motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { BRAND } from "@/config/brand";

import { CobaltWaveCanvas } from "../sim-visuals";

function AnimatedCounter({
  target,
  suffix = "",
}: {
  target: number;
  suffix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!inView) return;
    let rafId = 0;
    const duration = 1100;
    const start = performance.now();

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [inView, target]);

  return (
    <span ref={ref} className="tabular-nums">
      {val}
      {suffix}
    </span>
  );
}

export function ImpactSection() {
  return (
    <section id="impact" className="w-full bg-[#FAF9F6] px-3 py-4 sm:px-5">
      <div className="relative mx-auto max-w-[1440px] overflow-hidden rounded-[22px] bg-[#050611] px-6 py-16 text-white sm:rounded-[28px] sm:px-12 sm:py-24">
        {/* Flowing Cobalt Silk Ribbons */}
        <div className="pointer-events-none absolute inset-0">
          <CobaltWaveCanvas />
        </div>

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-zinc-300 uppercase">
            <span className="size-1.5 rounded-full bg-[#3B5BFD]" />
            <span>OUR IMPACT</span>
          </div>

          <motion.h2
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
            className="mt-10 max-w-2xl font-serif text-4xl leading-[1.08] font-normal text-white sm:ml-[18%] sm:text-6xl"
          >
            We focus on execution
            <br />
            at scale.
          </motion.h2>

          {/* 3-Column Animated Stat Cards */}
          <div className="mt-16 grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Highlighted White Card (matching Video 3 left card) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: 0.05 }}
              className="flex min-h-[168px] flex-col justify-between rounded-2xl bg-[#FAF9F6] p-7 text-[#11131C] shadow-lg transition-transform duration-300 hover:-translate-y-1"
            >
              <div className="font-sans text-4xl font-semibold tracking-tight text-[#2734D8] sm:text-5xl">
                <AnimatedCounter target={100} suffix="%" />
              </div>
              <p className="mt-4 text-sm font-medium leading-snug text-[#1E2233]">
                Isolated sandbox execution with persistent workspace files
              </p>
            </motion.div>

            {/* Translucent Dark Cards */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: 0.12 }}
              className="flex min-h-[168px] flex-col justify-between rounded-2xl border border-[#2734D8]/45 bg-[#090D24]/75 p-7 backdrop-blur-md transition-transform duration-300 hover:-translate-y-1 hover:border-[#3B5BFD]"
            >
              <div className="font-sans text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                <AnimatedCounter target={12} suffix="+" />
              </div>
              <p className="mt-4 text-sm leading-snug text-zinc-200">
                Modular skill &amp; MCP toolchains loaded on demand in {BRAND.name}
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: 0.19 }}
              className="flex min-h-[168px] flex-col justify-between rounded-2xl border border-[#2734D8]/45 bg-[#090D24]/75 p-7 backdrop-blur-md transition-transform duration-300 hover:-translate-y-1 hover:border-[#3B5BFD]"
            >
              <div className="font-sans text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                <AnimatedCounter target={4} suffix="x" />
              </div>
              <p className="mt-4 text-sm leading-snug text-zinc-200">
                Faster synthesis through parallel sub-agent orchestration
              </p>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
