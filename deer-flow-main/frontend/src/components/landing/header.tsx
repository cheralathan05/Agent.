import Link from "next/link";
import { type ReactNode } from "react";

import { BRAND } from "@/config/brand";
import { DEFAULT_LOCALE, type Locale } from "@/core/i18n/locale";
import { getI18n } from "@/core/i18n/server";
import { cn } from "@/lib/utils";

import { MobileNav } from "./mobile-nav";

export type HeaderProps = {
  className?: string;
  homeURL?: string;
  locale?: Locale;
  /** Optional search control, e.g. the docs layout's Pagefind search. */
  search?: ReactNode;
};

export async function Header({
  className,
  homeURL,
  locale,
  search,
}: HeaderProps) {
  const { locale: resolvedLocale, t } = await getI18n(locale ?? DEFAULT_LOCALE);
  const lang = resolvedLocale.substring(0, 2);

  return (
    <header
      className={cn(
        "pointer-events-none fixed top-0 right-0 left-0 z-30 pt-4",
        className,
      )}
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-10">
        {/* Left Floating Brand Pill (matching sbwebdesign.ch) */}
        <Link
          href={homeURL ?? "/"}
          className="pointer-events-auto group flex h-11 items-center gap-2.5 rounded-full border border-black/[0.08] bg-[#FAF8F3]/90 px-4 text-[#141416] shadow-[0_6px_20px_rgba(0,0,0,0.06)] backdrop-blur-md transition-transform hover:scale-[1.02]"
        >
          <span className="font-sans text-sm font-extrabold tracking-tight">
            {BRAND.name.toLowerCase()}
          </span>
          <span className="rounded-full bg-[#2734D8]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#2734D8]">
            {BRAND.version}
          </span>
        </Link>

        {/* Right Floating Pill Navigation */}
        <nav className="pointer-events-auto hidden items-center gap-1 rounded-full border border-black/[0.08] bg-[#FAF8F3]/90 p-1.5 text-xs font-medium text-[#141416] shadow-[0_6px_20px_rgba(0,0,0,0.06)] backdrop-blur-md md:flex">
          <Link
            href="/#top"
            className="rounded-full bg-[#2734D8] px-4 py-2 font-medium text-white transition-colors"
          >
            Homepage
          </Link>
          <Link
            href="/#manifest"
            className="rounded-full px-3.5 py-2 text-[#3B3A37] transition-colors hover:bg-black/5 hover:text-[#141416]"
          >
            Manifest
          </Link>
          <Link
            href="/#solutions"
            className="rounded-full px-3.5 py-2 text-[#3B3A37] transition-colors hover:bg-black/5 hover:text-[#141416]"
          >
            Solutions
          </Link>
          <Link
            href="/#deployments"
            className="rounded-full px-3.5 py-2 text-[#3B3A37] transition-colors hover:bg-black/5 hover:text-[#141416]"
          >
            Work
          </Link>
          <Link
            href={`/${lang}/docs`}
            className="rounded-full px-3.5 py-2 text-[#3B3A37] transition-colors hover:bg-black/5 hover:text-[#141416]"
          >
            {t.home.docs}
          </Link>
          <Link
            href="/workspace"
            className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-[#141416] px-4 py-2 text-white transition-colors hover:bg-[#FF4B2B]"
          >
            <span>Workspace</span>
            <span>→</span>
          </Link>
        </nav>

        <div className="pointer-events-auto md:hidden">
          <MobileNav
            links={[
              { href: "/#top", label: "Homepage" },
              { href: "/#manifest", label: "Manifest" },
              { href: "/#solutions", label: "Solutions" },
              { href: "/#deployments", label: "Work" },
              { href: `/${lang}/docs`, label: t.home.docs },
              { href: "/blog/posts", label: t.home.blog },
              { href: "/workspace", label: "Workspace" },
            ]}
            search={search}
          />
        </div>
      </div>
    </header>
  );
}
