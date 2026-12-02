"use client";

import Link from "next/link";

import { BRAND } from "@/config/brand";

/**
 * "Let's talk" marquee + circular cobalt-ringed orange CTA button matching Video 1 (`sbwebdesign.ch` v4_0840).
 */
export function LetsTalkSection() {
  return (
    <section className="relative flex min-h-[340px] w-full items-center justify-center overflow-hidden bg-[#F4F0E8] py-20 text-[#141416]">
      {/* Infinite "Let's talk" marquee */}
      <div className="animate-monolith-marquee flex w-max items-center gap-12 whitespace-nowrap">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="flex items-center gap-12">
            <span className="font-sans text-7xl font-extrabold tracking-[-0.04em] text-[#141416] sm:text-[124px]">
              Let&apos;s launch
            </span>
            <span className="text-5xl text-[#2734D8] sm:text-7xl">✦</span>
          </div>
        ))}
      </div>

      {/* Centered Cobalt Ring + Circular Vermilion Launch CTA */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <Link
          href="/workspace"
          className="pointer-events-auto group relative flex size-44 items-center justify-center rounded-full border-[14px] border-[#2734D8] bg-[#F4F0E8] p-2 shadow-[0_24px_60px_rgba(39,52,216,0.32)] transition-transform duration-300 hover:scale-105 sm:size-52"
        >
          <div className="flex size-full flex-col items-center justify-center rounded-full bg-[#FF4B2B] text-white transition-colors duration-200 group-hover:bg-[#2734D8]">
            <span className="font-sans text-sm font-bold tracking-tight">
              Launch {BRAND.name}
            </span>
            <span className="mt-1 text-base transition-transform duration-200 group-hover:translate-x-1">
              →
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}
