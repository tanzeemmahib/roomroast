import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/lib/auth/auth-provider";
import "./globals.css";

const displayFont = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-roomroast-display",
  display: "swap",
});

const uiFont = Geist({
  subsets: ["latin"],
  variable: "--font-roomroast-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "RoomRoast — Turn any room into a rivalry",
    template: "%s · RoomRoast",
  },
  description: "Host a live quiz, invite the room by code, and turn fast answers into reactions, score swings, and friendly chaos.",
  applicationName: "RoomRoast",
  category: "games",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="inferno"
      data-scroll-behavior="smooth"
      className={`${displayFont.variable} ${uiFont.variable} h-full antialiased`}
    >
      <body className="noise flex min-h-full flex-col">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
