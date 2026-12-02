"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { pathOfPublicDemoThread } from "@/core/threads/static-demo";

const DEPLOYMENT_ROWS = [
  {
    name: "Agent Trends 2026",
    threadId: "7cfa5f8f-a2f8-47ad-acbd-da7137baf990",
    image: "/images/monolith/case-01.jpg",
    tags: ["Deep Research", "LangGraph", "Synthesis"],
    year: "2026",
  },
  {
    name: "Scene Storyboarding",
    threadId: "4f3e55ee-f853-43db-bfb3-7d1a411f03cb",
    image: "/images/monolith/case-02.jpg",
    tags: ["Retrieval", "Media", "Vision"],
    year: "2026",
  },
  {
    name: "Mixture-of-Experts Routing",
    threadId: "21cfea46-34bd-4aa6-9e1f-3009452fbeb9",
    image: "/images/monolith/case-03.jpg",
    tags: ["Architecture", "Routing", "Diagrams"],
    year: "2026",
  },
  {
    name: "Titanic Cohort Analytics",
    threadId: "ad76c455-5bf9-4335-8517-fc03834ab828",
    image: "/images/monolith/case-04.jpg",
    tags: ["Python", "Sandbox", "Charts"],
    year: "2026",
  },
  {
    name: "Founder Intelligence Dossier",
    threadId: "d3e5adaf-084c-4dd5-9d29-94f1d6bccd98",
    image: "/images/monolith/case-05.jpg",
    tags: ["Sub-Agents", "Memory", "Strategy"],
    year: "2026",
  },
];

/**
 * Interactive "Deployments. live!" list matching Video 1 (`sbwebdesign.ch` References. live!).
 * Hovering any row highlights it in cobalt and floats a tilted live preview card.
 */
export function ReferencesLiveSection() {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(2);
  const hoveredRow =
    hoveredIdx !== null ? DEPLOYMENT_ROWS[hoveredIdx] : undefined;

  return (
    <section
      id="deployments"
      className="relative w-full bg-[#F4F0E8] px-5 py-24 text-[#141416] sm:px-10 sm:py-32"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="font-mono text-[11px] tracking-[0.18em] text-[#57544E] uppercase">
          {"// WHAT WE RUN"}
        </div>

        {/* Heading + Handwritten Vermilion Script "live!" */}
        <div className="relative mt-4 flex items-baseline gap-2">
          <h2 className="font-sans text-5xl font-extrabold tracking-[-0.04em] text-[#141416] sm:text-7xl md:text-[84px]">
            Deployments.
          </h2>
          <span className="-ml-3 -rotate-12 font-serif text-5xl font-normal text-[#FF4B2B] italic sm:text-7xl md:text-[86px]">
            live!
          </span>
        </div>

        {/* Interactive Rows + Floating Tilted Preview Card */}
        <div className="relative mt-10 border-t border-black/10">
          {DEPLOYMENT_ROWS.map((row, idx) => {
            const isActive = hoveredIdx === idx;
            return (
              <Link
                key={row.threadId}
                href={pathOfPublicDemoThread(row.threadId)}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => setHoveredIdx(idx)}
                className="group relative flex flex-wrap items-center justify-between gap-4 border-b border-black/10 py-6 transition-colors"
              >
                <span
                  className={`font-sans text-2xl font-bold tracking-tight transition-all duration-200 sm:text-4xl ${
                    isActive
                      ? "translate-x-2 text-[#2734D8]"
                      : "text-[#141416] group-hover:text-[#2734D8]"
                  }`}
                >
                  {row.name}
                </span>

                <div className="flex items-center gap-3">
                  <div className="hidden flex-wrap gap-1.5 sm:flex">
                    {row.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-black/10 bg-white/70 px-2.5 py-1 font-mono text-[11px] text-[#4A4945]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <span className="font-mono text-xs text-[#6E6B64]">
                    {row.year}
                  </span>
                </div>
              </Link>
            );
          })}

          {/* Floating Tilted Live Preview Card (Desktop) */}
          <AnimatePresence mode="wait">
            {hoveredRow && hoveredIdx !== null && (
              <motion.div
                key={hoveredRow.threadId}
                initial={{ opacity: 0, scale: 0.94, rotate: -3 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  rotate: -2,
                  y: hoveredIdx * 62,
                }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="pointer-events-none absolute top-4 right-[18%] z-20 hidden w-80 overflow-hidden rounded-xl border border-white/15 bg-[#0D0F18] shadow-[0_24px_60px_rgba(0,0,0,0.32)] lg:block"
              >
                <div className="relative aspect-[16/10] w-full">
                  <Image
                    src={hoveredRow.image}
                    alt={hoveredRow.name}
                    fill
                    sizes="320px"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                  <div className="absolute inset-x-4 bottom-4 text-white">
                    <div className="font-mono text-[10px] tracking-widest text-[#FF4B2B] uppercase">
                      LIVE RUN PREVIEW
                    </div>
                    <div className="mt-1 font-sans text-base font-bold">
                      {hoveredRow.name}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <Link
          href="/workspace"
          className="mt-8 inline-flex h-10 items-center gap-2 rounded-full bg-[#141416] px-5 text-xs font-medium text-white transition-all hover:scale-[1.03] hover:bg-[#2734D8]"
        >
          <span>Open all runs in Workspace</span>
          <span>→</span>
        </Link>
      </div>
    </section>
  );
}
