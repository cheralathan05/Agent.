"use client";

import { motion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import { useRef } from "react";

import { BRAND } from "@/config/brand";

/**
 * Scroll-converging "agents × sandbox" split + dual pillar cards matching Video 1 (`sbwebdesign.ch`).
 */
export function DesignCodeSplitSection() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "center center"],
  });

  const leftX = useTransform(scrollYProgress, [0, 1], [-110, 0]);
  const rightX = useTransform(scrollYProgress, [0, 1], [110, 0]);
  const rotateCross = useTransform(scrollYProgress, [0, 1], [-45, 0]);

  return (
    <section
      ref={ref}
      className="relative w-full overflow-hidden bg-[#F4F0E8] px-5 py-24 text-[#141416] sm:px-10 sm:py-32"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* Converging "agents × sandbox" headline */}
        <div className="flex flex-wrap items-center justify-center gap-4 py-12 text-center sm:gap-8 sm:py-16">
          <motion.span
            style={{ x: leftX }}
            className="font-sans text-5xl font-extrabold tracking-[-0.04em] text-[#2734D8] sm:text-8xl md:text-[108px]"
          >
            agents
          </motion.span>
          <motion.span
            style={{ rotate: rotateCross }}
            className="font-sans text-4xl font-bold text-[#141416] sm:text-6xl"
          >
            ×
          </motion.span>
          <motion.span
            style={{ x: rightX }}
            className="font-sans text-5xl font-extrabold tracking-[-0.04em] text-[#FF4B2B] sm:text-8xl md:text-[108px]"
          >
            sandbox
          </motion.span>
        </div>

        {/* Sub-Header Split */}
        <div className="mt-10 grid grid-cols-1 items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <h2 className="font-sans text-4xl leading-[1.04] font-bold tracking-[-0.03em] text-[#141416] sm:text-6xl">
              Two engines.
              <br />
              One harness.
            </h2>
          </div>
          <div className="lg:col-span-6">
            <p className="max-w-lg text-base leading-relaxed text-[#4A4945] sm:text-lg">
              One half thinks in planning graphs, the other executes inside
              isolated sandboxes — and both share persistent memory. With{" "}
              {BRAND.name}, your agents operate directly inside one unified
              runtime.
            </p>
          </div>
        </div>

        {/* Dual Monochrome Architectural Cards */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            {
              title: "Orchestrator",
              role: "Planning & Memory",
              img: "/images/monolith/case-05.jpg",
            },
            {
              title: "Sandbox",
              role: "Execution & Tools",
              img: "/images/monolith/case-06.jpg",
            },
          ].map((card, i) => (
            <motion.div
              key={card.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.65, delay: i * 0.1 }}
              className="group relative aspect-[4/3.6] overflow-hidden rounded-2xl bg-[#1A1B20]"
            >
              <Image
                src={card.img}
                alt={card.title}
                fill
                sizes="(min-width: 768px) 50vw, 100vw"
                className="object-cover grayscale transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-6 text-white sm:p-8">
                <span className="font-sans text-2xl font-bold tracking-tight sm:text-3xl">
                  {card.title}
                </span>
                <span className="font-mono text-xs text-zinc-300">
                  {card.role}
                </span>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
