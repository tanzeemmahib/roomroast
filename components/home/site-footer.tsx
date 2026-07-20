import Link from "next/link";
import { RoomRoastLogo } from "@/components/brand/roomroast-logo";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-brand-block">
          <Link href="/" aria-label="RoomRoast home" className="footer-brand focus-ring">
            <span className="footer-logo" aria-hidden="true"><RoomRoastLogo decorative sizes="190px" /></span>
          </Link>
          <p>Live browser quizzes for sharp minds and quick comebacks.</p>
        </div>
        <nav className="footer-links" aria-label="Footer navigation">
          <div><strong>Play</strong><Link href="/host">Host a game</Link><Link href="/join">Enter room code</Link><Link href="/modes">Game modes</Link></div>
          <div><strong>Create</strong><Link href="/quizzes">Quiz library</Link><Link href="/quizzes/new">Build a quiz</Link><Link href="/quizzes/new?mode=ai">Assisted draft</Link></div>
          <div><strong>Account</strong><Link href="/login">Log in</Link><Link href="/signup">Create account</Link><Link href="/settings">Settings</Link></div>
        </nav>
        <div className="footer-meta"><span className="footer-status"><i /> Demo systems ready</span><small>© 2026 RoomRoast. Built for the room.</small></div>
      </div>
    </footer>
  );
}
