"use client";

import { motion } from "motion/react";
import Link from "next/link";

import { BRAND } from "@/config/brand";

import { DottedGlobeCanvas } from "../sim-visuals";

export function GlobeSection() {
  return (
    <section id="topology" className="w-full bg-[#FAF9F6] py-20 text-[#11131C] sm:py-28">
      <div className="mx-auto max-w-[1440px] px-6 sm:px-12">
        {/* Top Row: Large Cobalt Display Title + Micro Tag */}
        <div className="flex flex-col justify-between gap-4 border-b border-black/[0.06] pb-10 sm:flex-row sm:items-center">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="font-sans text-4xl font-normal tracking-[-0.03em] text-[#2734D8] sm:text-6xl md:text-7xl"
          >
            Global Coverage
          </motion.h2>

          <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#1E2233] uppercase">
            <span className="size-1.5 rounded-full bg-[#2734D8]" />
            <span>OUR TOPOLOGY</span>
          </div>
        </div>

        {/* 2-Column Content: Narrative + 3D Dotted Globe */}
        <div className="mt-12 grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <h3 className="font-serif text-3xl leading-[1.14] font-normal text-[#11131C] sm:text-5xl">
              Globally Coordinated.
              <br />
              Locally Responsive.
            </h3>

            <p className="mt-6 max-w-md text-sm leading-relaxed text-[#4A4E5A] sm:text-base">
              {BRAND.name} simplifies complex multi-agent runs by providing one
              model-agnostic orchestration runtime — connecting OpenAI,
              Anthropic, Gemini, DeepSeek, or local Ollama endpoints seamlessly.
            </p>

            <Link
              href="/en/docs"
              className="mt-8 inline-flex h-11 items-center gap-2.5 rounded-full bg-[#1C2033] px-6 text-xs font-medium text-white transition-all duration-200 hover:scale-[1.03] hover:bg-[#2734D8]"
            >
              <span className="size-1.5 rounded-full bg-white" />
              <span>Explore Our Architecture</span>
            </Link>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-center lg:col-span-7"
          >
            <DottedGlobeCanvas />
          </motion.div>
        </div>
      </div>
    </section>
  );
}
