import "@/styles/globals.css";

import { type Metadata } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
  Syne,
} from "next/font/google";

import { EntryAnimationProvider } from "@/components/monolith-entry-animation";
import { ThemeProvider } from "@/components/theme-provider";
import { BRAND } from "@/config/brand";
import { ArtifactDraftsProvider } from "@/core/artifacts/draft-context";
import { DEFAULT_LOCALE } from "@/core/i18n/locale";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const fontDisplay = Syne({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const fontSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND.name} — ${BRAND.tagline}`,
  description: BRAND.description,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang={DEFAULT_LOCALE}
      className={`${fontSans.variable} ${fontDisplay.variable} ${fontSerif.variable} ${fontMono.variable}`}
      suppressContentEditableWarning
      suppressHydrationWarning
    >
      <body className="font-sans antialiased selection:bg-white selection:text-black">
        <ThemeProvider attribute="class" enableSystem disableTransitionOnChange>
          <EntryAnimationProvider>
            <ArtifactDraftsProvider>{children}</ArtifactDraftsProvider>
          </EntryAnimationProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
