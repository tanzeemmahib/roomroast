"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import { RoomRoastMascot } from "@/components/brand/mascot";
import { Icons } from "@/components/ui/icons";

export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("RoomRoast route failed", error);
  }, [error]);

  return (
    <main className="state-page" id="main-content">
      <Link href="/" className="state-brand focus-ring" aria-label="RoomRoast home">
        <span aria-hidden="true"><RoomRoastLogo decorative sizes="190px" /></span>
      </Link>
      <section className="state-panel" aria-labelledby="error-title">
        <div className="state-copy">
          <span className="state-kicker"><i /> Room interrupted</span>
          <h1 id="error-title">The round hit a snag.</h1>
          <p>Your room data is still in this browser. Retry this screen first, or head home and start from a known state.</p>
          {error.digest && <code className="state-reference">Reference {error.digest}</code>}
          <div className="state-actions">
            <button type="button" onClick={() => unstable_retry()}><Icons.RotateCcw size={18} /> Retry this screen</button>
            <Link href="/"><Icons.Home size={18} /> Back to home</Link>
          </div>
        </div>
        <div className="state-mascot" aria-hidden="true"><RoomRoastMascot decorative variant="clean" sizes="320px" /></div>
      </section>
    </main>
  );
}
