"use client";

import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";

import { BRAND } from "@/config/brand";
import { pathOfPublicDemoThread } from "@/core/threads/static-demo";

const FEATURED_RESOURCES = [
  {
    id: "custom-agent",
    title: "Need a Custom Agent?",
    image: "/images/monolith/case-02.jpg",
    cta: "Launch Workspace",
    href: "/workspace",
    featured: false,
    caption: "",
  },
  {
    id: "research-briefing",
    title: "Deep Research Blueprint",
    image: "/images/monolith/case-03.jpg",
    cta: "Explore Demo Run",
    href: pathOfPublicDemoThread("7cfa5f8f-a2f8-47ad-acbd-da7137baf990"),
    featured: true,
    caption:
      `Forecasting autonomous agent ecosystems? Explore our live multi-source synthesis run inside ${BRAND.name}.`,
  },
  {
    id: "sandbox-services",
    title: "End-to-End Sandbox Services",
    image: "/images/monolith/case-04.jpg",
    cta: "Explore More",
    href: "/en/docs",
    featured: false,
    caption: "",
  },
];

export function ResourcesSection() {
  return (
    <section
      id="deployments"
      className="w-full bg-[#FAF9F6] pt-10 pb-24 text-[#11131C] sm:pb-32"
    >
      <div className="mx-auto max-w-[1440px] px-6 sm:px-12">
        <div className="grid grid-cols-1 items-start gap-6 border-b border-black/15 pb-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-[#1E2233] uppercase">
              <span className="size-1.5 rounded-full bg-[#F04419]" />
              <span>START DEPLOYING TODAY</span>
            </div>
          </div>
          <div className="lg:col-span-8">
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              className="font-serif text-4xl leading-[1.08] font-normal tracking-[-0.02em] text-[#11131C] sm:text-6xl"
            >
              Optimize Your Agent
              <br />
              Decisions with {BRAND.name}.
            </motion.h2>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 items-start gap-7 md:grid-cols-3">
          {FEATURED_RESOURCES.map((item, idx) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{
                duration: 0.65,
                delay: idx * 0.08,
                ease: [0.16, 1, 0.3, 1],
              }}
              className={
                item.featured
                  ? "group rounded-2xl border border-black/[0.06] bg-[#EFECE4] p-3"
                  : "group"
              }
            >
              <div
                className={`relative overflow-hidden rounded-xl bg-[#0D101B] ${
                  item.featured ? "aspect-[4/4.3]" : "aspect-[16/10]"
                }`}
              >
                <Image
                  src={item.image}
                  alt={item.title}
                  fill
                  sizes="(min-width: 768px) 33vw, 100vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

                {item.featured && (
                  <div className="absolute inset-x-3 bottom-3 rounded-xl border border-white/25 bg-white/85 p-4 text-[#11131C] backdrop-blur-md">
                    <p className="text-xs leading-relaxed text-[#272B3B]">
                      {item.caption}
                    </p>
                  </div>
                )}
              </div>

              <div className={item.featured ? "px-2 pt-5 pb-2" : "pt-5"}>
                <h3 className="font-serif text-2xl font-normal text-[#11131C] sm:text-3xl">
                  {item.title}
                </h3>

                <Link
                  href={item.href}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#2734D8] px-5 text-xs font-medium text-white transition-all duration-200 hover:scale-[1.03] hover:bg-[#1E29B8]"
                >
                  <span className="size-1.5 rounded-full bg-white" />
                  <span>{item.cta}</span>
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
