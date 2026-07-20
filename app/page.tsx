import { BackgroundFx } from "@/components/layout/background-fx";
import { LoadingGate } from "@/components/layout/loading-gate";
import { Navbar } from "@/components/layout/navbar";
import { HeroSection } from "@/components/home/hero-section";
import { LandingSections } from "@/components/home/landing-sections";
import { SiteFooter } from "@/components/home/site-footer";

export default function Home() {
  return (
    <div className="app-shell home-page">
      <BackgroundFx />
      <LoadingGate>
        <Navbar />
        <main id="main-content" className="home-content">
          <HeroSection />
          <LandingSections />
        </main>
        <SiteFooter />
      </LoadingGate>
    </div>
  );
}
