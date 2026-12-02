"use client";

import { motion, useScroll, useTransform } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";

import { BRAND } from "@/config/brand";

import { ScrollRevealText } from "../sim-visuals";

export function ManifestoSection() {
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: showcaseRef,
    offset: ["start end", "end start"],
  });
  const parallaxY = useTransform(scrollYProgress, [0, 1], ["-8%", "8%"]);

  return (
    <section className="w-full bg-[#FAF9F6] text-[#11131C]">
      {/* Scroll-Triggered Word-by-Word Editorial Statement */}
      <div className="mx-auto max-w-[1440px] px-6 py-24 sm:px-12 sm:py-36">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <div className="inline-flex items-center gap-2.5 font-mono text-[11px] tracking-[0.16em] text-[#1E2233] uppercase">
              <span className="size-1.5 rounded-full bg-[#2734D8]" />
              <span>ABOUT {BRAND.name}</span>
            </div>
          </div>

          <div className="lg:col-span-8">
            <ScrollRevealText
              text={`With autonomous runtimes across every layer, the ${BRAND.name} platform powers deep research, multi-agent planning, sandboxed execution, and persistent memory workflows for builders, teams, and enterprises.`}
              className="font-serif text-3xl leading-[1.18] tracking-[-0.015em] sm:text-5xl md:text-[52px]"
            />
          </div>
        </div>

        <div className="mt-20 sm:mt-28">
          <ScrollRevealText
            text="We handle the orchestration, enabling you to ship faster."
            className="font-sans text-4xl leading-[1.08] font-normal tracking-[-0.03em] sm:text-6xl md:text-[74px]"
          />
        </div>
      </div>

      {/* Full-Bleed Architectural Visual Showcase with Scroll Parallax & Frosted Glass Card */}
      <div
        ref={showcaseRef}
        className="relative min-h-[78vh] w-full overflow-hidden sm:min-h-[86vh]"
      >
        <motion.div
          style={{ y: parallaxY }}
          className="pointer-events-none absolute -inset-y-12 inset-x-0"
        >
          <Image
            src="/images/monolith/case-01.jpg"
            alt={`${BRAND.name} topographic intelligence surface`}
            fill
            sizes="100vw"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/20 to-transparent" />
        </motion.div>

        <div className="relative z-10 mx-auto flex min-h-[78vh] max-w-[1440px] items-end px-5 py-10 sm:min-h-[86vh] sm:px-10 sm:py-14">
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-lg rounded-2xl border border-white/20 bg-black/45 p-7 text-white shadow-[0_24px_64px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:p-10"
          >
            <h3 className="font-serif text-3xl leading-[1.12] font-normal sm:text-4xl">
              About {BRAND.name} — Autonomous Core
            </h3>
            <p className="mt-4 text-sm leading-relaxed text-zinc-200 sm:text-base">
              {BRAND.name} unifies modular skill loading, isolated sandboxes,
              and long-term memory into one self-hosted engine built for
              high-reliability execution.
            </p>
            <Link
              href="/#deployments"
              className="mt-7 inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-medium text-[#11131C] transition-all duration-200 hover:scale-[1.03] hover:bg-[#EFECE4]"
            >
              <span className="size-1.5 rounded-full bg-[#2734D8]" />
              <span>See What We Build</span>
            </Link>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
