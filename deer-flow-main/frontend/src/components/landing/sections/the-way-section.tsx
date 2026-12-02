"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

const JOURNEY_STEPS = [
  {
    num: "01",
    title: "Briefing",
    desc: "One natural prompt defines your research goal, constraints, and mounted workspace context.",
    time: "Instant",
    align: "left" as const,
  },
  {
    num: "02",
    title: "Concept",
    desc: "The planner decomposes your goal into parallel sub-agent tasks and selects modular skills.",
    time: "Seconds",
    align: "right" as const,
  },
  {
    num: "03",
    title: "Design",
    desc: "Sub-agents query live sources, inspect files, and verify intermediate structures in sandbox.",
    time: "Autonomous",
    align: "left" as const,
  },
  {
    num: "04",
    title: "Build",
    desc: "Code, reports, charts, and artifacts are compiled inside isolated zero-trust containers.",
    time: "Verified",
    align: "right" as const,
  },
  {
    num: "05",
    title: "Launch",
    desc: "Completed deliverables persist in your thread memory and export straight from your workspace.",
    time: "Ready",
    align: "center" as const,
  },
];

/**
 * Electric Cobalt "#2734D8" section ("The way.") with scroll-driven glowing white winding SVG spline.
 * Matches Video 1 (`sbwebdesign.ch` v4_0672 -> v4_0756).
 */
export function TheWaySection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 0.75", "end 0.65"],
  });

  const pathLength = useTransform(scrollYProgress, [0, 1], [0.05, 1]);

  return (
    <section
      ref={containerRef}
      className="relative w-full overflow-hidden bg-[#2734D8] px-5 py-24 text-white sm:px-10 sm:py-32"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="font-mono text-[11px] tracking-[0.18em] text-blue-200 uppercase">
          {"// FROM IDEA TO LAUNCH"}
        </div>

        <h2 className="mt-3 font-sans text-6xl font-extrabold tracking-[-0.04em] text-[#F4F0E8] sm:text-8xl md:text-[112px]">
          The way.
        </h2>

        {/* Winding SVG Spline + 5 Milestone Nodes */}
        <div className="relative mx-auto mt-12 max-w-4xl py-8">
          {/* Background dashed guide + Scroll-drawn glowing white spline */}
          <svg
            viewBox="0 0 800 1050"
            className="pointer-events-none mx-auto hidden h-[920px] w-full md:block"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <filter id="wayGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Subtle dotted reference path */}
            <path
              d="M 140 20 C 200 130, 390 120, 330 220 C 260 330, 140 270, 220 380 C 310 490, 620 420, 620 530 C 620 650, 170 590, 170 720 C 170 840, 440 800, 440 940 L 440 1040"
              fill="none"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="2.5"
              strokeDasharray="5 8"
            />

            {/* Animated glowing white spline */}
            <motion.path
              d="M 140 20 C 200 130, 390 120, 330 220 C 260 330, 140 270, 220 380 C 310 490, 620 420, 620 530 C 620 650, 170 590, 170 720 C 170 840, 440 800, 440 940 L 440 1040"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeLinecap="round"
              filter="url(#wayGlow)"
              style={{ pathLength }}
            />
          </svg>

          {/* 5 Milestone Content Blocks positioned along the winding path */}
          <div className="space-y-12 md:absolute md:inset-0 md:flex md:flex-col md:justify-between md:space-y-0 md:py-16">
            {JOURNEY_STEPS.map((step, i) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.55, delay: i * 0.06 }}
                className={`flex max-w-sm flex-col ${
                  step.align === "right"
                    ? "md:ml-auto md:mr-8"
                    : step.align === "center"
                      ? "md:mx-auto md:text-center"
                      : "md:ml-8"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-5 items-center justify-center rounded-full border-2 border-white bg-[#2734D8] shadow-[0_0_16px_rgba(255,255,255,0.75)]">
                    <span className="size-2 rounded-full bg-white" />
                  </span>
                  <span className="font-mono text-xs text-blue-200">
                    {step.num}
                  </span>
                </div>
                <h3 className="mt-2 font-sans text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-blue-100/85">
                  {step.desc}
                </p>
                <span className="mt-2 font-mono text-[11px] text-blue-200/80">
                  {step.time}
                </span>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
