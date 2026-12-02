"use client";

import { motion } from "motion/react";

import {
  AnimatedSpan,
  Terminal,
  TypingAnimation,
} from "@/components/ui/terminal";
import { BRAND } from "@/config/brand";

import { Section } from "../section";

const SANDBOX_PILLARS = [
  "Isolated",
  "Zero-Trust",
  "Persistent FS",
  "Mountable Volumes",
  "Long-Running",
];

export function SandboxSection({ className }: { className?: string }) {
  return (
    <Section
      id="runtime"
      indexLabel="[ 03 ] // EXECUTION RUNTIME"
      className={className}
      title={
        <>
          Isolated{" "}
          <span className="font-serif font-normal text-zinc-400 italic">
            Sandbox Engine.
          </span>
        </>
      }
      subtitle={
        <p>
          Every {BRAND.name} session receives a dedicated execution workspace
          capable of shell commands, file operations, and long-horizon builds.
        </p>
      }
    >
      <div className="flex w-full flex-col items-stretch gap-10 lg:flex-row lg:items-center lg:gap-16">
        {/* Left: Monochrome Terminal */}
        <motion.div
          initial={{ opacity: 0, x: -24 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="w-full flex-1"
        >
          <Terminal className="h-[360px] w-full max-w-none rounded-none border-white/15 bg-[#08080a] font-mono">
            <TypingAnimation className="text-white">
              $ cat requirements.txt
            </TypingAnimation>
            <AnimatedSpan delay={800} className="text-zinc-400">
              numpy==2.4.0 · fastapi==0.136.1
            </AnimatedSpan>

            <TypingAnimation delay={1200} className="text-white">
              $ uv sync --locked
            </TypingAnimation>
            <AnimatedSpan delay={2000} className="text-zinc-200">
              [ OK ] Environment resolved in 1.2s
            </AnimatedSpan>

            <TypingAnimation delay={2400} className="text-white">
              $ python pipeline.py --verify
            </TypingAnimation>
            <AnimatedSpan delay={3200} className="text-zinc-200">
              [ OK ] Artifacts written to /mnt/user-data/outputs
            </AnimatedSpan>
            <AnimatedSpan delay={3600} className="text-zinc-200">
              [ OK ] Memory index synchronized
            </AnimatedSpan>

            <TypingAnimation delay={4200} className="text-white">
              $ curl -s http://127.0.0.1:8001/health
            </TypingAnimation>
            <AnimatedSpan delay={4800} className="text-white">
              {`{"status":"ok","sandbox":"ready"}`}
            </AnimatedSpan>
          </Terminal>
        </motion.div>

        {/* Right: Architectural Description */}
        <motion.div
          initial={{ opacity: 0, x: 24 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.65, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className="w-full flex-1 space-y-6"
        >
          <div className="space-y-3">
            <p className="font-mono text-xs tracking-[0.22em] text-zinc-500 uppercase">
              RUNTIME // LOCAL &amp; CONTAINER
            </p>
            <h3 className="font-display text-3xl font-bold tracking-tight text-white lg:text-4xl">
              All-in-One Compute
            </h3>
          </div>

          <div className="space-y-4 text-base leading-relaxed text-zinc-400">
            <p>
              Switch seamlessly between local host isolation and full
              containerized sandboxes combining shell execution, file management,
              browser automation, and MCP toolservers in one unified runtime.
            </p>
            <p>
              Designed for deterministic outputs, mountable project paths, and
              persistent thread workspaces with zero external lock-in.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            {SANDBOX_PILLARS.map((tag) => (
              <span
                key={tag}
                className="border border-white/15 bg-white/[0.03] px-3.5 py-1.5 font-mono text-xs tracking-wider text-zinc-200 uppercase"
              >
                {tag}
              </span>
            ))}
          </div>
        </motion.div>
      </div>
    </Section>
  );
}
