"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, type RefObject } from "react";

import { type BentoCardProps } from "@/components/ui/magic-bento";
import { BRAND } from "@/config/brand";
import {
  usePrefersReducedMotion,
  useRenderActivity,
} from "@/core/dom/render-activity";
import { cn } from "@/lib/utils";

import { Section } from "../section";

const MagicBento = dynamic(() => import("@/components/ui/magic-bento"), {
  ssr: false,
});

const COLOR = "#09090b";
const FEATURES: BentoCardProps[] = [
  {
    color: COLOR,
    label: "01 // CONTEXT",
    title: "Long & Short-Term Memory",
    description:
      "Persistent user context and automatic conversation compaction across sessions.",
  },
  {
    color: COLOR,
    label: "02 // ORCHESTRATION",
    title: "Planning & Sub-Agents",
    description:
      "Decomposes complex goals and delegates subtasks sequentially or in parallel.",
  },
  {
    color: COLOR,
    label: "03 // EXTENSIBILITY",
    title: "Modular Skills & Tools",
    description:
      "Mount custom skills, MCP servers, and toolchains with progressive loading.",
  },
  {
    color: COLOR,
    label: "04 // WORKSPACE",
    title: "Persistent File System",
    description:
      "Isolated read, write, and execution environment built like a dedicated machine.",
  },
  {
    color: COLOR,
    label: "05 // MODELS",
    title: "Model-Agnostic Routing",
    description:
      "Connect OpenAI, Anthropic, Gemini, DeepSeek, or local Ollama endpoints.",
  },
  {
    color: COLOR,
    label: "06 // SOVEREIGNTY",
    title: "100% Self-Hosted",
    description:
      "Runs locally on your own hardware with full privacy and zero external lock-in.",
  },
];

export function WhatsNewSection({ className }: { className?: string }) {
  const bentoContainerRef = useRef<HTMLDivElement>(null);
  const renderBento = useRenderActivity(bentoContainerRef, false, false);
  const reducedMotion = usePrefersReducedMotion();
  useBentoSpotlight(bentoContainerRef, renderBento && !reducedMotion);

  return (
    <Section
      id="architecture"
      indexLabel="[ 04 ] // SYSTEM ARCHITECTURE"
      className={cn("bg-[#050505]", className)}
      title={
        <>
          Engineered for{" "}
          <span className="font-serif font-normal text-zinc-400 italic">
            Autonomy.
          </span>
        </>
      }
      subtitle={`${BRAND.name} ${BRAND.version} unifies orchestration, memory, and sandboxed compute into one minimal surface.`}
    >
      <div
        ref={bentoContainerRef}
        className="flex min-h-96 w-full items-center justify-center"
      >
        {renderBento && (
          <MagicBento
            data={FEATURES}
            glowColor="255, 255, 255"
            disableAnimations={reducedMotion}
            enableSpotlight={false}
          />
        )}
      </div>
    </Section>
  );
}

function useBentoSpotlight(
  containerRef: RefObject<HTMLDivElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !active) return;

    let pendingPointerFrame: number | undefined;
    let pointer: { x: number; y: number } | undefined;

    const clearGlow = () => {
      container
        .querySelectorAll<HTMLElement>(".magic-bento-card")
        .forEach((card) => card.style.setProperty("--glow-intensity", "0"));
    };
    const renderPointer = () => {
      pendingPointerFrame = undefined;
      if (!pointer) return;
      const { x, y } = pointer;
      pointer = undefined;
      const radius = 300;
      const proximity = radius * 0.5;
      const fadeDistance = radius * 0.75;
      container
        .querySelectorAll<HTMLElement>(".magic-bento-card")
        .forEach((card) => {
          const rect = card.getBoundingClientRect();
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          const distance =
            Math.hypot(x - centerX, y - centerY) -
            Math.max(rect.width, rect.height) / 2;
          const effectiveDistance = Math.max(0, distance);
          const intensity =
            effectiveDistance <= proximity
              ? 1
              : effectiveDistance <= fadeDistance
                ? (fadeDistance - effectiveDistance) /
                  (fadeDistance - proximity)
                : 0;
          card.style.setProperty(
            "--glow-x",
            `${((x - rect.left) / rect.width) * 100}%`,
          );
          card.style.setProperty(
            "--glow-y",
            `${((y - rect.top) / rect.height) * 100}%`,
          );
          card.style.setProperty("--glow-intensity", intensity.toString());
          card.style.setProperty("--glow-radius", `${radius}px`);
        });
    };
    const handlePointerMove = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (pendingPointerFrame !== undefined) return;
      pendingPointerFrame = requestAnimationFrame(renderPointer);
    };

    container.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    container.addEventListener("pointerleave", clearGlow);
    return () => {
      if (pendingPointerFrame !== undefined) {
        cancelAnimationFrame(pendingPointerFrame);
      }
      container.removeEventListener("pointermove", handlePointerMove);
      container.removeEventListener("pointerleave", clearGlow);
      clearGlow();
    };
  }, [active, containerRef]);
}
