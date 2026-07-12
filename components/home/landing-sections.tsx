import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "@/components/ui/icons";
import styles from "./homepage.module.css";

type PreviewProps = { children: ReactNode; label: string };

function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <header className={styles.sectionHeading}>
      <span>{eyebrow}</span>
      <h2>{title}</h2>
      <p>{children}</p>
    </header>
  );
}

function ProductPreview({ children, label }: PreviewProps) {
  return (
    <div className={styles.productPreview}>
      <div className={styles.previewBar}><i /><i /><i /><span>{label}</span></div>
      <div className={styles.previewBody}>{children}</div>
    </div>
  );
}

function JoinPreview() {
  return (
    <ProductPreview label="Join a room">
      <span className={styles.previewKicker}>Room code</span>
      <strong className={styles.roomCode}>RR-482</strong>
      <span className={styles.fakeButton}>Join room <Icons.ArrowRight size={14} /></span>
    </ProductPreview>
  );
}

function ModePreview() {
  return (
    <ProductPreview label="Choose a mode">
      <div className={styles.modeChoice}><Icons.Brain size={18} /><span><b>Roast Smart</b><small>Personal prompts</small></span><Icons.Check size={16} /></div>
      <div className={styles.modeChoiceMuted}><Icons.Zap size={18} /><span><b>Quiz Hard</b><small>Fast questions</small></span></div>
    </ProductPreview>
  );
}

function AnswerPreview() {
  return (
    <ProductPreview label="Answer live">
      <div className={styles.previewMeta}><span>Question 4 / 8</span><b>12 sec</b></div>
      <p className={styles.previewQuestion}>Who would survive longest in a haunted IKEA?</p>
      <div className={styles.answerBox}>Type your answer… <Icons.Send size={15} /></div>
    </ProductPreview>
  );
}

function VotePreview() {
  return (
    <ProductPreview label="Vote anonymously">
      <span className={styles.previewKicker}>Best answer</span>
      <div className={styles.voteOption}><span>A</span><b>Sam. They already live on meatballs.</b></div>
      <div className={styles.voteOptionMuted}><span>B</span><b>Definitely not Chris.</b></div>
    </ProductPreview>
  );
}

function AwardsPreview() {
  return (
    <ProductPreview label="Final awards">
      <div className={styles.awardIcon}><Icons.Trophy size={23} /></div>
      <span className={styles.previewKicker}>Chaos champion</span>
      <strong className={styles.winner}>Nora</strong>
      <p className={styles.awardCopy}>Most convincing. Least trustworthy.</p>
    </ProductPreview>
  );
}

const steps = [
  { number: "01", title: "Create a room", text: "Choose a quiz or a roast-ready round and get a room code instantly.", Preview: JoinPreview },
  { number: "02", title: "Friends join with a code", text: "Everyone opens RoomRoast in their browser. No installs, accounts, or awkward setup.", Preview: ModePreview },
  { number: "03", title: "Pick a mode and play", text: "Answer, vote, reveal, and let the room decide who deserves the final award.", Preview: AnswerPreview },
] as const;

const features = [
  { title: "AI-hosted rounds", text: "A sharp host keeps the pace moving and the room focused on the fun.", Icon: Icons.Bot },
  { title: "Made for your group", text: "Prompts adapt to the people playing, so every round feels personal.", Icon: Icons.Brain },
  { title: "Anonymous answers", text: "Say the bold thing, then watch everyone argue over who wrote it.", Icon: Icons.EyeOff },
  { title: "Live multiplayer", text: "One shared room keeps answers, voting, reveals, and scores in sync.", Icon: Icons.Users },
] as const;

export function LandingSections() {
  return (
    <>
      <section className={styles.section} id="how-it-works" aria-labelledby="how-heading">
        <SectionHeading eyebrow="How it works" title="Three steps. One loud room.">
          Setup takes less time than choosing what to watch. Share one code and start the round.
        </SectionHeading>
        <div className={styles.stepsGrid}>
          {steps.map(({ number, title, text, Preview }) => (
            <article
              className={`${styles.stepCard} ${number === "03" ? styles.stepCardMascotAnchor : ""}`}
              key={number}
            >
              <span className={styles.stepNumber}>{number}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Preview />
              {number === "03" ? (
                <div className={styles.stepMascot} aria-hidden="true">
                  <Image
                    src="/roomroast-jester-steps.png"
                    alt=""
                    width={1086}
                    height={1449}
                    sizes="(max-width: 700px) 0px, (max-width: 820px) 230px, (max-width: 1100px) 26vw, 22vw"
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </section>

      <section className={`${styles.section} ${styles.productSection}`} aria-labelledby="product-heading">
        <SectionHeading eyebrow="The real game" title="From room code to final roast.">
          Every part of the night happens in RoomRoast: joining, choosing, answering, voting, and crowning the winner.
        </SectionHeading>
        <div className={styles.productJourney}>
          <article><span>01 · Join</span><JoinPreview /></article>
          <article><span>02 · Choose</span><ModePreview /></article>
          <article><span>03 · Answer</span><AnswerPreview /></article>
          <article><span>04 · Vote</span><VotePreview /></article>
          <article><span>05 · Awards</span><AwardsPreview /></article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="features-heading">
        <SectionHeading eyebrow="Built for chaos" title="The fun parts, engineered properly.">
          Fast enough for a party, clear enough for first-time players, and personal enough to become an inside joke.
        </SectionHeading>
        <div className={styles.featureGrid}>
          {features.map(({ title, text, Icon }) => (
            <article className={styles.feature} key={title}>
              <span><Icon size={21} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <div className={styles.finalCtaStage}>
        <div className={styles.finalCtaMascot} aria-hidden="true">
          <Image
            src="/roomroast-jester-cta.png"
            alt=""
            width={640}
            height={527}
            sizes="(max-width: 640px) 78vw, (max-width: 1100px) 30vw, 23vw"
          />
        </div>
        <section className={styles.finalCta} aria-labelledby="cta-heading">
          <div>
            <span>Ready when your group is</span>
            <h2 id="cta-heading">Start the room.<br />We’ll bring the chaos.</h2>
          </div>
          <div className={styles.buttonRow}>
            <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/host">Host a game <Icons.ArrowRight size={18} /></Link>
            <Link className={`${styles.button} ${styles.buttonSecondary}`} href="/join">Join with a code</Link>
          </div>
        </section>
      </div>
    </>
  );
}
