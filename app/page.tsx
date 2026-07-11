import { BackgroundFx } from "@/components/layout/background-fx";
import { LoadingGate } from "@/components/layout/loading-gate";
import { Navbar } from "@/components/layout/navbar";
import { HeroSection } from "@/components/home/hero-section";
import { LandingSections } from "@/components/home/landing-sections";
import { SiteFooter } from "@/components/home/site-footer";

export default function Home() {
  return (
    <main className="app-shell home-page">
      <BackgroundFx />
      <LoadingGate>
        <Navbar />
        <div id="main-content" className="home-content">
          <HeroSection />
          <LandingSections />
        </div>
        <SiteFooter />
      </LoadingGate>
    </main>
  );
}
