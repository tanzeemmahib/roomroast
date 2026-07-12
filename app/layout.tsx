import type { Metadata } from "next";
import Script from "next/script";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/lib/auth/auth-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoomRoast — Quiz hard. Roast smart.",
  description: "A live multiplayer quiz party with fast answers, friendly fire, and school-safe roasts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="inferno" data-scroll-behavior="smooth" className="h-full antialiased">
      <body className="noise min-h-full flex flex-col">
        <Script
          id="roomroast-intro-boot"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(()=>{try{const replay=new URLSearchParams(location.search).get("replayIntro")==="1";if(!replay&&sessionStorage.getItem("roomroast:intro-complete")==="1")document.documentElement.dataset.roomIntro="complete"}catch{}})();`,
          }}
        />
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
