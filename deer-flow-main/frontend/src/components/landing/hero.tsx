"use client";

import { motion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";

import { BRAND } from "@/config/brand";
import { cn } from "@/lib/utils";

import { WireframeTerrainCanvas } from "./sim-visuals";

interface TerrainCardSpec {
  id: string;
  bgClass: string;
  titleClass: string;
  subClass: string;
  btnClass: string;
  dotClass: string;
  lineColor: string;
  ridgeHighlight: string;
  seed: number;
  titleLine1: string;
  titleLine2?: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
}

const TERRAIN_CARDS: TerrainCardSpec[] = [
  {
    id: "global-agents",
    bgClass: "bg-[#2734D8]",
    titleClass: "text-white",
    subClass: "text-blue-100/90",
    btnClass: "bg-white text-[#1A1F36] hover:bg-blue-50",
    dotClass: "bg-[#1A1F36]",
    lineColor: "rgba(10, 18, 120, 0.56)",
    ridgeHighlight: "rgba(14, 24, 145, 0.42)",
    seed: 1.4,
    titleLine1: "Autonomous Agents Made Easy",
    description: `Transform workflows to match your mission. Our ${BRAND.name} Portal puts control of your autonomous runtime at your fingertips.`,
    ctaLabel: "Transform Your Workflow",
    ctaHref: "/workspace",
  },
  {
    id: "orchestration-loop",
    bgClass: "bg-[#9BB9FA]",
    titleClass: "text-[#2232D2]",
    subClass: "text-[#2232D2]/85",
    btnClass: "bg-[#FAF9F6] text-[#1A1F36] hover:bg-white",
    dotClass: "bg-[#1A1F36]",
    lineColor: "rgba(42, 66, 208, 0.34)",
    ridgeHighlight: "rgba(52, 76, 224, 0.28)",
    seed: 3.1,
    titleLine1: "Connecting Sub-Agents",
    titleLine2: "and Persistent Memory",
    description:
      "As a unified orchestration engine, we help teams close the loop across deep research, code synthesis, and execution.",
    ctaLabel: "Explore More",
    ctaHref: "/#topology",
  },
  {
    id: "sandbox-runtime",
    bgClass: "bg-[#EFECE4]",
    titleClass: "text-[#1A1C24]",
    subClass: "text-[#4A4E5A]",
    btnClass: "bg-[#2734D8] text-white hover:bg-[#1E29B8]",
    dotClass: "bg-white",
    lineColor: "rgba(155, 148, 134, 0.48)",
    ridgeHighlight: "rgba(140, 132, 118, 0.38)",
    seed: 5.2,
    titleLine1: "Sandbox Runtime",
    description:
      "Flexible, isolated containers for shell automation, code execution, file operations, and reproducible artifact generation.",
    ctaLabel: "Discover Our Runtime",
    ctaHref: "/#impact",
  },
];

/**
 * Full-screen sticky card-stack section matching `simslifecycle.com`:
 * each card occupies the entire viewport height and glides smoothly under the next full-screen card.
 */
export function Hero({ className }: { className?: string }) {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: stackRef,
    offset: ["start start", "end end"],
  });

  // Subtle depth recede on cards 0 & 1 as the next full-screen card glides over them
  const scale0 = useTransform(scrollYProgress, [0, 0.5], [1, 0.94]);
  const scale1 = useTransform(scrollYProgress, [0.45, 0.98], [1, 0.94]);
  const scales = [scale0, scale1, undefined] as const;

  return (
    <section
      id="solutions"
      className={cn("relative w-full bg-[#FAF9F6] text-[#11131C]", className)}
    >
      <div
        ref={stackRef}
        className="relative mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-2.5 py-3 sm:px-4"
      >
        {TERRAIN_CARDS.map((card, index) => (
          <motion.div
            key={card.id}
            data-terrain-card={card.id}
            style={{
              top: `${12 + index * 8}px`,
              zIndex: index + 1,
              scale: scales[index],
            }}
            className={cn(
              "group sticky flex h-[calc(100vh-24px)] min-h-[620px] w-full flex-col items-center justify-center overflow-hidden rounded-[22px] px-6 py-16 text-center shadow-[0_28px_72px_rgba(12,18,46,0.16)] sm:rounded-[28px] sm:px-12",
              card.bgClass,
            )}
          >
            {/* Full-Width Interactive 3D Wireframe Terrain Canvas */}
            <div className="pointer-events-none absolute inset-0">
              <WireframeTerrainCanvas
                lineColor={card.lineColor}
                ridgeHighlightColor={card.ridgeHighlight}
                seed={card.seed}
              />
            </div>

            {/* Foreground Copy & Pill CTA */}
            <div className="relative z-10 mx-auto -mt-12 flex max-w-2xl flex-col items-center sm:-mt-16">
              <h2
                className={cn(
                  "font-serif text-4xl leading-[1.06] font-normal tracking-[-0.02em] sm:text-5xl md:text-[62px]",
                  card.titleClass,
                )}
              >
                {card.titleLine1}
                {card.titleLine2 && (
                  <>
                    <br />
                    {card.titleLine2}
                  </>
                )}
              </h2>

              <p
                className={cn(
                  "mt-5 max-w-xl font-serif text-lg leading-relaxed sm:text-[22px]",
                  card.subClass,
                )}
              >
                {card.description}
              </p>

              <Link
                href={card.ctaHref}
                className={cn(
                  "mt-8 inline-flex h-11 items-center gap-2.5 rounded-full px-6 text-xs font-medium tracking-wide shadow-[0_12px_32px_rgba(0,0,0,0.14)] transition-all duration-200 hover:scale-[1.04] active:scale-[0.98]",
                  card.btnClass,
                )}
              >
                <span className={cn("size-1.5 rounded-full", card.dotClass)} />
                <span>{card.ctaLabel}</span>
              </Link>
            </div>
          </motion.div>
        ))}
      </div>
    </section>
  );
}
