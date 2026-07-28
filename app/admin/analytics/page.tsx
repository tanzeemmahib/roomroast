import type { Metadata } from "next";

import { AnalyticsDashboardView } from "@/components/analytics/analytics-dashboard";

export const metadata: Metadata = {
  title: "Product Analytics",
  description: "Restricted RoomRoast product and game health metrics.",
  robots: { index: false, follow: false },
};

export default function AnalyticsPage() {
  return <AnalyticsDashboardView />;
}
