"use client";

import dynamic from "next/dynamic";
import { useRef } from "react";

import { BRAND } from "@/config/brand";
import { useRenderActivity } from "@/core/dom/render-activity";
import { cn } from "@/lib/utils";

import { Section } from "../section";

const ProgressiveSkillsAnimation = dynamic(
  () => import("../progressive-skills-animation"),
  { ssr: false },
);

export function SkillsSection({ className }: { className?: string }) {
  const animationRef = useRef<HTMLDivElement>(null);
  const renderAnimation = useRenderActivity(animationRef, false);

  return (
    <Section
      id="skills"
      indexLabel="[ 02 ] // MODULAR CAPABILITIES"
      className={cn("bg-[#070708]", className)}
      title={
        <>
          Progressive{" "}
          <span className="font-serif font-normal text-zinc-400 italic">
            Skill Graph.
          </span>
        </>
      }
      subtitle={
        <p>
          Capabilities are mounted dynamically — only what is required, exactly
          when the run demands it. Extend {BRAND.name} with modular skill files
          or built-in workflows.
        </p>
      }
    >
      <div
        ref={animationRef}
        className="relative min-h-[540px] overflow-hidden border border-white/10 bg-[#050505]"
      >
        {renderAnimation && <ProgressiveSkillsAnimation />}
      </div>
    </Section>
  );
}
