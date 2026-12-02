"use client";

import { motion } from "motion/react";

import { cn } from "@/lib/utils";

export function Section({
  id,
  indexLabel,
  className,
  title,
  subtitle,
  children,
}: {
  id?: string;
  indexLabel?: string;
  className?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        "relative mx-auto flex w-full min-w-0 flex-col border-b border-white/10 py-24",
        className,
      )}
    >
      <motion.header
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto flex w-full max-w-7xl flex-col items-start px-5 sm:px-8"
      >
        {indexLabel && (
          <span className="mb-4 border border-white/15 bg-white/[0.03] px-3 py-1 font-mono text-[11px] tracking-[0.24em] text-zinc-400 uppercase">
            {indexLabel}
          </span>
        )}
        <h2 className="font-display max-w-4xl text-3xl leading-[1.05] font-bold tracking-tight text-white sm:text-5xl md:text-6xl">
          {title}
        </h2>
        {subtitle && (
          <div className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
            {subtitle}
          </div>
        )}
      </motion.header>
      <main className="mx-auto mt-12 w-full max-w-7xl min-w-0 px-5 sm:px-8">
        {children}
      </main>
    </section>
  );
}
