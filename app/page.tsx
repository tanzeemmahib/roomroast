import { BackgroundFx } from "@/components/layout/background-fx";
import { LoadingGate } from "@/components/layout/loading-gate";
import { Navbar } from "@/components/layout/navbar";
import { HeroSection } from "@/components/home/hero-section";
import { LandingSections } from "@/components/home/landing-sections";
import { SiteFooter } from "@/components/home/site-footer";
import styles from "@/components/home/homepage.module.css";

export default function Home() {
  return (
    <main className={styles.page}>
      <BackgroundFx />
      <LoadingGate>
        <Navbar homepage />
        <div id="main-content" className={styles.container}>
          <HeroSection />
          <LandingSections />
        </div>
        <SiteFooter />
      </LoadingGate>
    </main>
  );
}
