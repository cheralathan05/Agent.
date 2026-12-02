"use client";

import { ArrowRight } from "lucide-react";

interface GoogleAuthButtonProps {
  label: string;
  connectingLabel: string;
  isConnecting?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/**
 * Tactile dark pill CTA for "Continue with Google" with 4-color Google
 * chromatic border glow, crisp "G" badge, kinetic text roll, and 4-dot loader.
 */
export function GoogleAuthButton({
  label,
  connectingLabel,
  isConnecting = false,
  disabled = false,
  onClick,
}: GoogleAuthButtonProps) {
  const activeLabel = isConnecting ? connectingLabel : label;

  return (
    <button
      type="button"
      data-testid="google-auth-btn"
      aria-busy={isConnecting}
      disabled={disabled || isConnecting}
      onClick={onClick}
      className="group relative w-full cursor-pointer overflow-hidden rounded-full p-[1.5px] transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65"
    >
      {/* 4-Color Google Chromatic Ambient Glow */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1 opacity-45 blur-md transition-opacity duration-500 group-hover:opacity-90"
        style={{
          background:
            "conic-gradient(from 90deg at 50% 50%, #4285F4 0deg, #34A853 90deg, #FBBC05 180deg, #EA4335 270deg, #4285F4 360deg)",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full opacity-60 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background:
            "linear-gradient(105deg, #4285F4 0%, #EA4335 35%, #FBBC05 68%, #34A853 100%)",
        }}
      />

      {/* Inner Tactile Obsidian Glass Pill */}
      <span className="relative flex h-12 w-full items-center justify-between overflow-hidden rounded-full bg-[#0B0C10]/95 px-3.5 text-sm font-medium tracking-wide text-white backdrop-blur-xl transition-colors duration-300 group-hover:bg-[#10121A]">
        {/* Diagonal Specular Shimmer */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/12 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
        />

        {/* Left: Multi-Color Google "G" Badge + Kinetic Text */}
        <span className="relative flex items-center gap-3">
          <span className="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_2px_10px_rgba(255,255,255,0.22)] transition-transform duration-300 group-hover:scale-105">
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              aria-hidden="true"
            >
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
          </span>

          <span className="relative inline-flex h-5 flex-col overflow-hidden font-sans text-[13px] font-semibold tracking-[0.01em] text-zinc-100">
            <span className="flex h-5 shrink-0 items-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full">
              {activeLabel}
            </span>
            <span
              aria-hidden="true"
              className="flex h-5 shrink-0 items-center text-white transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-full"
            >
              {activeLabel}
            </span>
          </span>
        </span>

        {/* Right: 4-Color Connecting Dots or Sliding Arrow Badge */}
        {isConnecting ? (
          <span className="flex items-center gap-1 pr-1" aria-hidden="true">
            <span className="size-1.5 animate-bounce rounded-full bg-[#4285F4] [animation-delay:-0.3s]" />
            <span className="size-1.5 animate-bounce rounded-full bg-[#EA4335] [animation-delay:-0.15s]" />
            <span className="size-1.5 animate-bounce rounded-full bg-[#FBBC05]" />
            <span className="size-1.5 animate-bounce rounded-full bg-[#34A853] [animation-delay:0.15s]" />
          </span>
        ) : (
          <span className="relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-white/5 text-zinc-200 transition-colors duration-300 group-hover:border-white/30 group-hover:bg-white/15 group-hover:text-white">
            <ArrowRight className="size-3.5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-5" />
            <ArrowRight
              aria-hidden="true"
              className="absolute size-3.5 -translate-x-5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0"
            />
          </span>
        )}
      </span>
    </button>
  );
}
