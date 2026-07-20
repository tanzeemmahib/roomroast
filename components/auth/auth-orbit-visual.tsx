import { RoomRoastLogo } from "@/components/brand/roomroast-logo";
import { RoomRoastMascot } from "@/components/brand/mascot";
import styles from "./auth.module.css";

export function AuthOrbitVisual() {
  return (
    <aside className={styles.brandPanel} aria-label="RoomRoast live game preview">
      <RoomRoastLogo className={styles.brandLogo} decorative preload />
      <div className={styles.brandStory}>
        <span className={styles.brandEyebrow}>Host. Share. Play.</span>
        <h2>One room. Everyone in.</h2>
        <p>Bring a quiz, share the room code, and let fast answers turn into score swings and friendly chaos.</p>
      </div>
      <div className={styles.brandPreview} role="img" aria-label="Illustration of a live RoomRoast question with connected players">
        <div className={styles.previewTop}>
          <span>Live round</span>
          <strong>ROOM 4821</strong>
        </div>
        <div className={styles.previewQuestion}>
          <small>Question 3 of 8</small>
          <strong>Which planet has the shortest day?</strong>
          <div className={styles.previewAnswers}>
            <span>Jupiter</span><span>Saturn</span><span>Mars</span><span>Neptune</span>
          </div>
        </div>
        <div className={styles.previewFooter}>
          <span>Players connected</span>
          <div className={styles.previewPlayers} aria-hidden="true"><i>AK</i><i>JM</i><i>+2</i></div>
        </div>
      </div>
      <RoomRoastMascot className={styles.brandMascot} variant="clean" decorative sizes="224px" />
    </aside>
  );
}
