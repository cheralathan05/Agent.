"use client";

import { ArrowRightIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { BRAND } from "@/config/brand";

export function CommunitySection() {
  return (
    <section className="relative w-full overflow-hidden border-b border-black/15 bg-white py-28 text-black">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-10 px-5 sm:px-8 lg:flex-row lg:items-end">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl"
        >
          <span className="inline-block border border-black/20 px-3 py-1 font-mono text-[11px] tracking-[0.24em] text-zinc-700 uppercase">
            [ 05 ] // DEPLOY NOW
          </span>
          <h2 className="font-display mt-6 text-4xl leading-[0.98] font-extrabold tracking-tight text-black sm:text-6xl md:text-7xl">
            Command Your Own
            <span className="font-serif block font-normal italic">
              Autonomous Stack.
            </span>
          </h2>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-lg">
            Launch your local {BRAND.name} workspace to orchestrate deep
            research, sub-agents, isolated execution, and persistent workflows.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, delay: 0.15, ease: "easeOut" }}
          className="flex flex-wrap gap-4"
        >
          <Button
            size="lg"
            asChild
            className="group h-14 rounded-none border border-black bg-black px-8 font-mono text-xs font-semibold tracking-[0.2em] text-white uppercase transition-all hover:bg-zinc-800"
          >
            <Link href="/workspace" className="flex items-center gap-3">
              <span>Open Workspace</span>
              <ArrowRightIcon className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
          </Button>
        </motion.div>
      </div>
    </section>
  );
}
