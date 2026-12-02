import { Footer } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";
import { Hero as TerrainShowcaseSection } from "@/components/landing/hero";
import { SbHero } from "@/components/landing/sb-hero";
import { CapabilitiesGridSection } from "@/components/landing/sections/capabilities-grid-section";
import { DesignCodeSplitSection } from "@/components/landing/sections/design-code-split-section";
import { GlobeSection } from "@/components/landing/sections/globe-section";
import { ImpactSection } from "@/components/landing/sections/impact-section";
import { LetsTalkSection } from "@/components/landing/sections/lets-talk-section";
import { ManifestInspectorSection } from "@/components/landing/sections/manifest-inspector-section";
import { ManifestoSection } from "@/components/landing/sections/manifesto-section";
import { ReferencesLiveSection } from "@/components/landing/sections/references-live-section";
import { TheWaySection } from "@/components/landing/sections/the-way-section";
import { DEFAULT_LOCALE } from "@/core/i18n/locale";

export default function LandingPage() {
  return (
    <div id="top" className="min-h-screen w-full overflow-x-clip bg-[#F4F0E8] text-[#141416]">
      <Header locale={DEFAULT_LOCALE} />
      <main className="flex w-full flex-col">
        {/* Video 1 (sbwebdesign): Extruded Ribbon Hero + Figma Cursors */}
        <SbHero />
        {/* Video 1 (sbwebdesign): Dark Live Typography Manifest Inspector */}
        <ManifestInspectorSection />
        {/* Video 1 (sbwebdesign): Converging "agents × sandbox" Split */}
        <DesignCodeSplitSection />
        {/* Video 2 (simslifecycle): 3 Stacked Interactive 3D Wireframe Terrain Cards */}
        <TerrainShowcaseSection />
        {/* Video 2 (simslifecycle): Scroll-Reveal Manifesto + Frosted Showcase */}
        <ManifestoSection />
        {/* Video 2 (simslifecycle): Global Coverage + 3D Dotted Globe */}
        <GlobeSection />
        {/* Video 2 (simslifecycle): Dark Cobalt-Wave Telemetry Metrics */}
        <ImpactSection />
        {/* Video 1 (sbwebdesign): Interactive "Deployments. live!" Hover Preview List */}
        <ReferencesLiveSection />
        {/* Video 2 (simslifecycle): Circular Stack Badges Grid */}
        <CapabilitiesGridSection />
        {/* Video 1 (sbwebdesign): Vibrant Cobalt "The way." Winding SVG Spline */}
        <TheWaySection />
        {/* Video 1 (sbwebdesign): "Let's launch" Marquee + Circular CTA */}
        <LetsTalkSection />
      </main>
      {/* Combined Dark Footer: Code-Text Reaching Hands + Newsletter + Ecosystem + Gradient Wordmark */}
      <Footer />
    </div>
  );
}
