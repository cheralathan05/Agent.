"use client";

import { ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

const CAPABILITY_BADGES = [
  { code: "ZERO", sub: "TRUST" },
  { code: "LOCAL", sub: "FIRST" },
  { code: "MCP", sub: "NATIVE" },
  { code: "MULTI", sub: "MODEL" },
  { code: "DOCKER", sub: "SANDBOX" },
  { code: "MEMORY", sub: "GRAPH" },
  { code: "AGENT", sub: "SWARM" },
  { code: "OPEN", sub: "SOURCE" },
];

export function CapabilitiesGridSection() {
  return (
    <section
      id="architecture"
      className="w-full bg-[#FAF9F6] py-24 text-[#11131C] sm:py-32"
    >
      <div className="mx-auto max-w-5xl px-6 text-center">
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="font-serif text-4xl font-normal tracking-[-0.02em] text-[#11131C] sm:text-6xl"
        >
          Recognition for Our Stack
        </motion.h2>

        <div className="mt-14 grid grid-cols-2 place-items-center gap-6 sm:grid-cols-4 sm:gap-8">
          {CAPABILITY_BADGES.map((badge, i) => (
            <motion.div
              key={`${badge.code}-${badge.sub}`}
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{
                duration: 0.5,
                delay: i * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -6, scale: 1.03 }}
              className="group flex size-36 items-center justify-center rounded-full border border-black/[0.06] bg-[#F5F3ED] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.03)] transition-shadow duration-300 hover:border-[#2734D8]/30 hover:shadow-[0_14px_32px_rgba(39,52,216,0.08)] sm:size-44"
            >
              <div className="flex size-full flex-col items-center justify-center rounded-full border border-black/[0.05] bg-white/80 px-4">
                <ShieldCheck className="size-5 text-[#2734D8] transition-transform duration-300 group-hover:scale-110" />
                <span className="mt-2 font-sans text-xs font-semibold tracking-[0.14em] text-[#1C2033]">
                  {badge.code}
                </span>
                <span className="font-mono text-[10px] tracking-[0.18em] text-[#646978]">
                  {badge.sub}
                </span>
              </div>
            </motion.div>
          ))}
        </div>

        <Link
          href="/en/docs"
          className="mt-14 inline-flex h-11 items-center gap-2.5 rounded-full bg-[#1C2033] px-7 text-xs font-medium text-white transition-all duration-200 hover:scale-[1.03] hover:bg-[#2734D8]"
        >
          <span className="size-1.5 rounded-full bg-white" />
          <span>View All Capabilities</span>
        </Link>
      </div>
    </section>
  );
}
