import Link from "next/link";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import { RoomRoastMascot } from "@/components/brand/mascot";
import { Icons } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <main className="state-page" id="main-content">
      <Link href="/" className="state-brand focus-ring" aria-label="RoomRoast home">
        <span aria-hidden="true"><RoomRoastLogo decorative sizes="190px" /></span>
      </Link>
      <section className="state-panel" aria-labelledby="not-found-title">
        <div className="state-copy">
          <span className="state-kicker"><i /> 404 · Wrong room</span>
          <h1 id="not-found-title">Nothing to roast here.</h1>
          <p>That page left the lobby. Head home, or bring a room code and jump straight back into the game.</p>
          <div className="state-actions">
            <Link href="/"><Icons.Home size={18} /> Back to home</Link>
            <Link href="/join" className="state-action-secondary"><Icons.Users size={18} /> Enter room code</Link>
          </div>
        </div>
        <div className="state-mascot" aria-hidden="true"><RoomRoastMascot decorative variant="clean" sizes="320px" /></div>
      </section>
    </main>
  );
}
