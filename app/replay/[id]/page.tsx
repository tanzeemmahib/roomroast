import type { Metadata } from "next";

import { ReplayViewer } from "@/components/replay/replay-viewer";

export const metadata: Metadata = {
  title: "Match Replay",
  description: "Reconstruct a completed RoomRoast match from canonical events.",
};

export default async function ReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ share?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <ReplayViewer replayId={id} publicShare={query.share === "1"} />;
}
