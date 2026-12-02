"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { BRAND } from "@/config/brand";
import { cn } from "@/lib/utils";

export type FooterProps = {
  className?: string;
};

const FOOTER_COLUMNS = [
  {
    heading: "RUNTIME",
    links: [
      { label: "Workspace Portal", href: "/workspace" },
      { label: "Isolated Sandbox", href: "/#solutions" },
      { label: "Execution Docs", href: "/en/docs" },
    ],
  },
  {
    heading: "ORCHESTRATION",
    links: [
      { label: "Sub-Agent Swarms", href: "/#topology" },
      { label: "Persistent Memory", href: "/#impact" },
      { label: "Modular Skills", href: "/#architecture" },
      { label: "MCP Toolservers", href: "/en/docs" },
    ],
  },
  {
    heading: "DEPLOYMENTS",
    links: [
      { label: "Deep Research Demo", href: "/#deployments" },
      { label: "System Architecture", href: "/#architecture" },
    ],
  },
  {
    heading: "RESOURCES",
    links: [
      { label: "Blog", href: "/blog/posts" },
      { label: "Documentation", href: "/en/docs" },
    ],
  },
  {
    heading: "ACCOUNT",
    links: [
      { label: "Sign In", href: "/login" },
      { label: "Create Account", href: "/login" },
      { label: "Open Workspace", href: "/workspace" },
    ],
  },
];

/**
 * Procedural ASCII / Code-Text Reaching Hands Canvas matching Video 1 (`sbwebdesign.ch` footer).
 */
function CodeHandsCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const io = new IntersectionObserver(
      (entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(canvas);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let vw = canvas.clientWidth || 1200;
    let vh = canvas.clientHeight || 220;

    const resize = () => {
      vw = canvas.clientWidth || 1200;
      vh = canvas.clientHeight || 220;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const tokens = "const agent=monolith.spawn({memory:true,sandbox:isolated,route:moe});export default run;";
    let raf = 0;
    const start = performance.now();

    const insideHand = (nx: number, ny: number, isRight: boolean): number => {
      const x = isRight ? 1 - nx : nx;
      if (x > 0.485) return 0;
      // Forearm & wrist
      if (x < 0.25 && Math.abs(ny - 0.56) < 0.16 + (0.25 - x) * 0.28) return 1;
      // Palm
      if (x >= 0.25 && x < 0.36 && ny > 0.34 && ny < 0.72) return 1;
      // Reaching index & middle fingers
      const fingerReach = 0.48 - Math.abs(ny - 0.44) * 0.28;
      if (x >= 0.34 && x < fingerReach && ny > 0.35 && ny < 0.52) return 1;
      // Curled lower fingers
      if (x >= 0.34 && x < 0.43 && ny >= 0.52 && ny < 0.68) return 0.75;
      return 0;
    };

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (!visibleRef.current) return;

      const t = (now - start) * 0.001;
      const sway = Math.sin(t * 1.4) * 0.006;

      ctx.clearRect(0, 0, vw, vh);
      ctx.font = "9px monospace";

      const cellW = 7;
      const cellH = 11;
      const cols = Math.floor(vw / cellW);
      const rows = Math.floor(vh / cellH);

      for (let r = 0; r < rows; r++) {
        const ny = r / rows;
        for (let c = 0; c < cols; c++) {
          const nx = c / cols;
          const hL = insideHand(nx - sway, ny, false);
          const hR = insideHand(nx + sway, ny, true);
          const intensity = Math.max(hL, hR);
          if (intensity <= 0) continue;

          const ch = tokens[(r * 31 + c) % tokens.length]!;
          const distCenter = Math.abs(nx - 0.5);
          if (distCenter < 0.14) {
            ctx.fillStyle = `rgba(118, 138, 255, ${(0.85 * intensity).toFixed(2)})`;
          } else {
            ctx.fillStyle = `rgba(63, 79, 212, ${(0.58 * intensity).toFixed(2)})`;
          }
          ctx.fillText(ch, c * cellW, r * cellH + 9);
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none block h-44 w-full sm:h-56"
      aria-hidden="true"
    />
  );
}

export function Footer({ className }: FooterProps) {
  const [email, setEmail] = useState("");
  const [consented, setConsented] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !consented) return;
    setSubmitted(true);
    setEmail("");
  };

  return (
    <footer
      className={cn(
        "w-full bg-[#111218] pt-16 pb-10 text-zinc-300",
        className,
      )}
    >
      <div className="mx-auto max-w-[1440px] px-6 sm:px-12">
        {/* Top Row: Contact Header + Up ↑ */}
        <div className="flex items-center justify-between border-b border-white/10 pb-8">
          <div>
            <div className="font-mono text-[10px] tracking-[0.2em] text-zinc-500 uppercase">
              READY TO LAUNCH
            </div>
            <Link
              href="/workspace"
              className="mt-1 block font-sans text-3xl font-bold tracking-tight text-white transition-colors hover:text-[#7D93F8] sm:text-5xl"
            >
              workspace.{BRAND.name.toLowerCase()}.app
            </Link>
          </div>

          <a
            href="#top"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 px-4 font-mono text-xs text-zinc-300 transition-colors hover:border-white hover:text-white"
          >
            Up ↑
          </a>
        </div>

        {/* Code-Text Reaching Hands Canvas */}
        <div className="my-4 overflow-hidden border-b border-white/10">
          <CodeHandsCanvas />
        </div>

        {/* 5-Column Directory */}
        <div className="mt-10 grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.heading}>
              <h4 className="font-mono text-[11px] tracking-[0.14em] text-[#7D93F8] uppercase">
                {col.heading}
              </h4>
              <ul className="mt-4 space-y-2.5 text-sm">
                {col.links.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="text-zinc-300 transition-colors hover:text-white"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom Cards Row: Warm Cream Update Card + Dual Slate Ecosystem Cards */}
        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl bg-[#FAF6EE] p-7 text-[#11131C] lg:col-span-5">
            <h3 className="font-serif text-2xl font-normal sm:text-3xl">
              Stay updated on {BRAND.name} releases:
            </h3>

            <form onSubmit={handleSubscribe} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="footer-newsletter-email"
                  className="text-xs font-medium text-[#272B3B]"
                >
                  Email Address *
                </label>
                <div className="mt-1.5 flex items-center rounded-md border border-black/15 bg-[#EFECE4] px-3">
                  <span className="mr-2 text-xs text-[#646978]">+</span>
                  <input
                    id="footer-newsletter-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setSubmitted(false);
                    }}
                    placeholder="Enter here"
                    className="h-10 w-full bg-transparent text-sm text-[#11131C] placeholder:text-[#7D8291] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#3C4152]">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(e) => setConsented(e.target.checked)}
                  className="size-4 rounded-full accent-[#1C2033]"
                />
                <span>
                  I consent to receive release notes and changelog updates
                </span>
              </label>

              <button
                type="submit"
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#1C2033] px-5 text-xs font-medium text-white transition-all hover:bg-[#2734D8]"
              >
                <span className="size-1.5 rounded-full bg-white" />
                <span>{submitted ? "Subscribed" : "Submit"}</span>
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 gap-6 rounded-2xl bg-[#1A1C26] p-7 sm:grid-cols-2 lg:col-span-7 lg:p-9">
            <div className="flex flex-col justify-between border-b border-white/10 pb-6 sm:border-r sm:border-b-0 sm:pr-6 sm:pb-0">
              <div>
                <div className="font-display text-lg font-bold tracking-[0.14em] text-white uppercase">
                  {BRAND.name} CORE
                </div>
                <p className="mt-4 text-xs leading-relaxed text-zinc-300 sm:text-sm">
                  Self-hosted multi-agent orchestration engine with deep
                  research, memory compaction, and sub-agent delegation.
                </p>
              </div>
              <Link
                href="/workspace"
                className="mt-6 inline-flex h-10 w-fit items-center gap-2 rounded-full border border-[#7D93F8]/40 px-5 text-xs font-medium text-white transition-colors hover:border-white hover:bg-white/10"
              >
                <span className="size-1.5 rounded-full bg-[#7D93F8]" />
                <span>Open Workspace</span>
              </Link>
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <div className="font-display text-lg font-bold tracking-[0.14em] text-white uppercase">
                  {BRAND.name} SANDBOX
                </div>
                <p className="mt-4 text-xs leading-relaxed text-zinc-300 sm:text-sm">
                  Zero-trust isolated compute runtime combining shell access,
                  persistent filesystems, browser automation, and MCP tools.
                </p>
              </div>
              <Link
                href="/en/docs"
                className="mt-6 inline-flex h-10 w-fit items-center gap-2 rounded-full border border-[#7D93F8]/40 px-5 text-xs font-medium text-white transition-colors hover:border-white hover:bg-white/10"
              >
                <span className="size-1.5 rounded-full bg-[#7D93F8]" />
                <span>Explore Docs</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Giant Gradient Display Wordmark */}
        <div className="mt-12 overflow-hidden text-center select-none">
          <div className="bg-gradient-to-r from-zinc-600 via-[#2734D8] to-[#FF4B2B] bg-clip-text font-sans text-[14vw] leading-[0.88] font-extrabold tracking-[-0.05em] text-transparent sm:text-[13vw]">
            {BRAND.name.toLowerCase()}
          </div>
        </div>

        {/* Copyright Row */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-zinc-500 sm:flex-row sm:items-center">
          <div>
            Copyright {new Date().getFullYear()} {BRAND.name}, All Rights Reserved
          </div>
          <div className="flex items-center gap-6">
            <Link href="/en/docs" className="hover:text-white">
              Documentation
            </Link>
            <Link href="/login" className="hover:text-white">
              Sign In
            </Link>
            <Link href="/workspace" className="hover:text-white">
              Workspace
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
