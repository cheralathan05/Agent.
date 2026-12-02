"use client";

import { ArrowUpRightIcon } from "lucide-react";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";

import { BRAND } from "@/config/brand";
import { pathOfPublicDemoThread } from "@/core/threads/static-demo";
import { cn } from "@/lib/utils";

import { Section } from "../section";

const CASE_STUDIES = [
  {
    index: "01",
    category: "RESEARCH",
    image: "/images/monolith/case-01.jpg",
    threadId: "7cfa5f8f-a2f8-47ad-acbd-da7137baf990",
    title: "Forecast 2026 Agent Trends and Opportunities",
    description:
      "Deep Research synthesis generating an interactive briefing on autonomous agent ecosystems and market architecture.",
  },
  {
    index: "02",
    category: "MEDIA",
    image: "/images/monolith/case-02.jpg",
    threadId: "4f3e55ee-f853-43db-bfb3-7d1a411f03cb",
    title: 'Scene Synthesis Based On "Pride and Prejudice"',
    description:
      "Literary retrieval paired with storyboarded visual direction and frame generation.",
  },
  {
    index: "03",
    category: "ARCHITECTURE",
    image: "/images/monolith/case-03.jpg",
    threadId: "21cfea46-34bd-4aa6-9e1f-3009452fbeb9",
    title: "Visualizing Mixture-of-Experts Routing",
    description:
      "Breaking down sparse expert routing and gating mechanics into structured visual explainers.",
  },
  {
    index: "04",
    category: "ANALYTICS",
    image: "/images/monolith/case-04.jpg",
    threadId: "ad76c455-5bf9-4335-8517-fc03834ab828",
    title: "Exploratory Analysis of the Titanic Dataset",
    description:
      "Automated statistical modeling, cohort slicing, and reproducible chart generation in sandbox.",
  },
  {
    index: "05",
    category: "STRATEGY",
    image: "/images/monolith/case-05.jpg",
    threadId: "d3e5adaf-084c-4dd5-9d29-94f1d6bccd98",
    title: "Technical Founder Playbook Research",
    description:
      "Extracting structured insights from long-form founder talks and synthesizing strategic briefs.",
  },
  {
    index: "06",
    category: "SYNTHESIS",
    image: "/images/monolith/case-06.jpg",
    threadId: "3823e443-4e2b-4679-b496-a9506eae462b",
    title: "Long-Horizon Podcast Intelligence Report",
    description:
      "Multi-source transcript aggregation across six months of keynotes into one executive dossier.",
  },
];

export function CaseStudySection({ className }: { className?: string }) {
  return (
    <Section
      id="deployments"
      indexLabel="[ 01 ] // SELECTED DEPLOYMENTS"
      className={cn("bg-[#050505]", className)}
      title={
        <>
          Intelligence in{" "}
          <span className="font-serif font-normal text-zinc-400 italic">
            Motion.
          </span>
        </>
      }
      subtitle={`Explore real autonomous runs executed inside ${BRAND.name}.`}
    >
      <div className="grid grid-cols-1 gap-px border border-white/10 bg-white/10 md:grid-cols-2 lg:grid-cols-3">
        {CASE_STUDIES.map((study, i) => (
          <motion.div
            key={study.threadId}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{
              duration: 0.55,
              delay: i * 0.06,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="bg-[#080809]"
          >
            <Link
              href={pathOfPublicDemoThread(study.threadId)}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative flex h-full flex-col justify-between overflow-hidden p-5 transition-colors duration-300 hover:bg-[#101012]"
            >
              <div>
                <div className="mb-4 flex items-center justify-between font-mono text-[11px] tracking-[0.2em] text-zinc-500">
                  <span>
                    {study.index} {"//"} {study.category}
                  </span>
                  <ArrowUpRightIcon className="size-4 text-zinc-500 transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" />
                </div>

                <div className="relative aspect-16/10 w-full overflow-hidden border border-white/10 bg-black">
                  <Image
                    src={study.image}
                    alt={`${study.title} preview`}
                    fill
                    sizes="(min-width: 1024px) 380px, (min-width: 768px) 50vw, 100vw"
                    className="object-cover grayscale transition-all duration-700 group-hover:scale-105 group-hover:contrast-125"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2">
                <h3 className="font-display text-lg leading-snug font-bold text-white transition-colors group-hover:text-zinc-100">
                  {study.title}
                </h3>
                <p className="line-clamp-2 text-sm leading-relaxed text-zinc-400">
                  {study.description}
                </p>
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
    </Section>
  );
}
