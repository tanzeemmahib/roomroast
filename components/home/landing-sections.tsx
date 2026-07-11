"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Icons } from "@/components/ui/icons";
import { DEMO_QUIZZES, MODE_INFO } from "@/lib/quiz-data";
import type { GameMode } from "@/lib/types";
import styles from "./landing-sections.module.css";

type FeaturedMode = {
  id: Extract<GameMode, "classic" | "speed" | "teams" | "survival">;
  title: string;
  players: string;
  duration: string;
  energy: string;
  Icon: typeof Icons.Flame;
};

const featuredModes: FeaturedMode[] = [
  { id: "classic", title: "Classic Clash", players: "4–12 players", duration: "8–12 min", energy: "Balanced", Icon: Icons.Flame },
  { id: "speed", title: "Rapid Fire", players: "2–10 players", duration: "5–8 min", energy: "High tempo", Icon: Icons.Zap },
  { id: "teams", title: "Team Heat", players: "4–20 players", duration: "10–15 min", energy: "Squad play", Icon: Icons.Users },
  { id: "survival", title: "Last One Standing", players: "3–12 players", duration: "8–12 min", energy: "High stakes", Icon: Icons.Trophy },
];

const roomSteps = [
  { id: "pick", title: "Pick or build a quiz", detail: "Start with a real RoomRoast set or make your own round.", Icon: Icons.Library },
  { id: "invite", title: "Invite the room", detail: "Share one code. Everyone joins from the browser.", Icon: Icons.Users },
  { id: "compete", title: "Answer, compete, get roasted", detail: "Lock answers, chase the board, and take the friendly fire.", Icon: Icons.Trophy },
] as const;

const productTabs = [
  { id: "lobby", label: "Lobby", Icon: Icons.Users },
  { id: "question", label: "Live question", Icon: Icons.Flame },
  { id: "final", label: "Final board", Icon: Icons.Trophy },
] as const;

const quizSpotlightIds = ["screen-time", "computer-science", "video-games", "general-knowledge", "sports-arena", "random-trivia"];
const quizSpotlights = quizSpotlightIds.flatMap((id) => {
  const quiz = DEMO_QUIZZES.find((candidate) => candidate.id === id);
  return quiz ? [quiz] : [];
});

function useRovingTabs(length: number) {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + length) % length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    setActive(nextIndex);
    refs.current[nextIndex]?.focus();
  }

  return { active, setActive, refs, onKeyDown };
}

function SectionHeading({ eyebrow, title, accent, description, id }: { eyebrow: string; title: string; accent: string; description: string; id: string }) {
  return (
    <header className={styles.sectionHeading}>
      <span className={styles.eyebrow}>{eyebrow}</span>
      <h2 id={id}>
        {title} <em>{accent}</em>
      </h2>
      <p>{description}</p>
    </header>
  );
}

function ChooseChaos() {
  return (
    <section className={styles.section} aria-labelledby="chaos-heading">
      <SectionHeading
        id="chaos-heading"
        eyebrow="Choose your chaos"
        title="ONE ROOM."
        accent="FOUR WAYS TO WIN."
        description="Pick a ruleset that matches the room. Every option below is ready in host setup."
      />

      <div className={styles.modeGrid}>
        {featuredModes.map((mode, index) => {
          const info = MODE_INFO[mode.id];
          const Icon = mode.Icon;
          return (
            <article className={styles.modeCard} key={mode.id}>
              <div className={styles.modeTopline}>
                <span className={styles.modeIcon}><Icon size={22} /></span>
                <span className={styles.modeNumber}>0{index + 1}</span>
              </div>
              <div className={styles.modeCopy}>
                <span className={styles.modeCode}>{info.label}</span>
                <h3>{mode.title}</h3>
                <p>{info.description}</p>
              </div>
              <dl className={styles.modeMeta}>
                <div><dt>Room</dt><dd>{mode.players}</dd></div>
                <div><dt>Round</dt><dd>{mode.duration}</dd></div>
                <div><dt>Energy</dt><dd>{mode.energy}</dd></div>
              </dl>
              <Link href={`/host?mode=${mode.id}`} className={styles.textLink}>
                Host this mode <Icons.ArrowRight size={17} />
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function StepPreview({ step }: { step: (typeof roomSteps)[number]["id"] }) {
  if (step === "pick") {
    return (
      <div className={styles.quizBuilderPreview}>
        <div className={styles.previewTopline}><span>Quiz set</span><b>Demo content</b></div>
        <div className={styles.builderCard}>
          <span className={styles.builderMark}>GK</span>
          <div><strong>The Everything Test</strong><small>General Knowledge · 8 questions</small></div>
          <Icons.Check size={18} />
        </div>
        <div className={styles.builderRows} aria-hidden="true"><i /><i /><i /></div>
      </div>
    );
  }

  if (step === "invite") {
    return (
      <div className={styles.invitePreview}>
        <div className={styles.previewTopline}><span>Room ready</span><b>Browser play</b></div>
        <div className={styles.roomCode}><small>Room code</small><strong>RR-482</strong></div>
        <div className={styles.avatarRow} aria-label="Four demo players waiting">
          {[
            ["N", "Nora"], ["T", "Theo"], ["M", "Mina"], ["Y", "You"],
          ].map(([initial, name]) => <span key={name} title={name}>{initial}</span>)}
          <b>4 waiting</b>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.competePreview}>
      <div className={styles.previewTopline}><span>Round 5 of 8</span><b>12 sec</b></div>
      <h3>Which planet has the shortest day?</h3>
      <div className={styles.answerGrid}>
        <span><b>A</b> Earth</span><span className={styles.answerLocked}><b>B</b> Jupiter <Icons.Lock size={14} /></span>
        <span><b>C</b> Mars</span><span><b>D</b> Neptune</span>
      </div>
      <div className={styles.scorePulse}><Icons.Zap size={16} /><span>Answer locked</span><strong>+1,240</strong></div>
    </div>
  );
}

function RoomFlow() {
  const tabs = useRovingTabs(roomSteps.length);

  return (
    <section className={styles.section} aria-labelledby="room-flow-heading">
      <SectionHeading
        id="room-flow-heading"
        eyebrow="How a room works"
        title="THREE MOVES."
        accent="ZERO DOWNLOADS."
        description="The whole party loop, from first click to final score, stays quick and obvious."
      />

      <div className={styles.flowLayout}>
        <div className={styles.stepTabs} role="tablist" aria-label="How a RoomRoast room works" aria-orientation="vertical">
          {roomSteps.map((step, index) => {
            const Icon = step.Icon;
            const selected = tabs.active === index;
            return (
              <button
                key={step.id}
                ref={(node) => { tabs.refs.current[index] = node; }}
                id={`room-step-tab-${step.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`room-step-panel-${step.id}`}
                tabIndex={selected ? 0 : -1}
                className={selected ? styles.stepTabActive : styles.stepTab}
                onClick={() => tabs.setActive(index)}
                onKeyDown={(event) => tabs.onKeyDown(event, index)}
              >
                <span className={styles.stepIndex}>0{index + 1}</span>
                <span className={styles.stepIcon}><Icon size={20} /></span>
                <span><strong>{step.title}</strong><small>{step.detail}</small></span>
                <Icons.ArrowRight className={styles.stepArrow} size={18} />
              </button>
            );
          })}
        </div>

        <div className={styles.demoStage}>
          <div className={styles.demoStageHeader}><span>Interactive walkthrough</span><b>Step {tabs.active + 1} / {roomSteps.length}</b></div>
          {roomSteps.map((step, index) => (
            <div
              key={step.id}
              id={`room-step-panel-${step.id}`}
              role="tabpanel"
              aria-labelledby={`room-step-tab-${step.id}`}
              tabIndex={0}
              hidden={tabs.active !== index}
              className={styles.demoPanel}
            >
              <StepPreview step={step.id} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function LobbyPanel() {
  const players = [
    { initials: "NR", name: "Nora", state: "Ready" },
    { initials: "TH", name: "Theo", state: "Ready" },
    { initials: "MN", name: "Mina", state: "Ready" },
    { initials: "YO", name: "You", state: "Host" },
  ];

  return (
    <div className={styles.productScreen}>
      <div className={styles.productHeader}><div><small>Live room</small><strong>RR-482</strong></div><span className={styles.liveStatus}><i /> Connected</span></div>
      <div className={styles.lobbyGrid}>
        {players.map((player, index) => (
          <article key={player.name} className={styles.playerTile}>
            <span>{player.initials}</span><div><strong>{player.name}</strong><small>{player.state}</small></div><b>0{index + 1}</b>
          </article>
        ))}
      </div>
      <div className={styles.hostSummary}><Icons.Shield size={17} /><span>Roast Guard on</span><b>4 players ready</b></div>
    </div>
  );
}

function QuestionPanel() {
  return (
    <div className={styles.productScreen}>
      <div className={styles.questionHeader}><span>Question 05 / 08</span><b>12</b></div>
      <div className={styles.questionProgress}><i /></div>
      <h3 className={styles.productQuestion}>Which planet has the shortest day?</h3>
      <div className={styles.productAnswers}>
        {["Earth", "Jupiter", "Mars", "Neptune"].map((answer, index) => (
          <span key={answer} className={index === 1 ? styles.productAnswerSelected : undefined}><b>{String.fromCharCode(65 + index)}</b>{answer}{index === 1 && <Icons.Lock size={15} />}</span>
        ))}
      </div>
      <div className={styles.lockedNote}><Icons.Check size={16} /> Answer locked. The scoreboard is doing the math.</div>
    </div>
  );
}

function FinalPanel() {
  const leaders = [
    { rank: 1, name: "Nora", score: "8,420", delta: "▲ 1" },
    { rank: 2, name: "Theo", score: "7,960", delta: "—" },
    { rank: 3, name: "Mina", score: "7,110", delta: "▲ 2" },
  ];

  return (
    <div className={styles.productScreen}>
      <div className={styles.productHeader}><div><small>Final leaderboard</small><strong>THE EVERYTHING TEST</strong></div><span className={styles.completeStatus}>8 / 8 complete</span></div>
      <ol className={styles.finalBoard}>
        {leaders.map((player) => (
          <li key={player.name} className={player.rank === 1 ? styles.firstPlace : undefined}>
            <span className={styles.rank}>0{player.rank}</span><span className={styles.leaderAvatar}>{player.name.slice(0, 1)}</span>
            <div><strong>{player.name}</strong><small>{player.rank === 1 ? "Room champion" : "Final score"}</small></div>
            <b>{player.delta}</b><strong className={styles.leaderScore}>{player.score}</strong>
          </li>
        ))}
      </ol>
      <p className={styles.roastLine}>Nora knew the answers. The rest of the room knew the consequences.</p>
    </div>
  );
}

function ProductPreview() {
  const tabs = useRovingTabs(productTabs.length);

  return (
    <section className={styles.section} aria-labelledby="product-preview-heading">
      <SectionHeading
        id="product-preview-heading"
        eyebrow="Live product preview"
        title="THE ROOM MOVES."
        accent="THE SCORE MOVES FASTER."
        description="Preview the real lobby, question, and final-board states before you host."
      />

      <div className={styles.productShell}>
        <div className={styles.productChrome}>
          <div><i /><i /><i /></div><span>ROOMROAST / LIVE DEMO</span><b>Inferno</b>
        </div>
        <div className={styles.productTabs} role="tablist" aria-label="Room product preview">
          {productTabs.map((tab, index) => {
            const Icon = tab.Icon;
            const selected = tabs.active === index;
            return (
              <button
                key={tab.id}
                ref={(node) => { tabs.refs.current[index] = node; }}
                id={`product-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`product-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                className={selected ? styles.productTabActive : styles.productTab}
                onClick={() => tabs.setActive(index)}
                onKeyDown={(event) => tabs.onKeyDown(event, index)}
              >
                <Icon size={18} /> {tab.label}
              </button>
            );
          })}
        </div>
        <div className={styles.productPanelWrap}>
          {productTabs.map((tab, index) => (
            <div
              key={tab.id}
              id={`product-panel-${tab.id}`}
              role="tabpanel"
              aria-labelledby={`product-tab-${tab.id}`}
              tabIndex={0}
              hidden={tabs.active !== index}
              className={styles.productPanel}
            >
              {tab.id === "lobby" && <LobbyPanel />}
              {tab.id === "question" && <QuestionPanel />}
              {tab.id === "final" && <FinalPanel />}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function QuizLibrary() {
  return (
    <section className={styles.section} aria-labelledby="quiz-library-heading">
      <div className={styles.libraryHeadingRow}>
        <SectionHeading
          id="quiz-library-heading"
          eyebrow="Quiz library"
          title="PICK A PACK."
          accent="MAKE IT PERSONAL."
          description="These built-in demo sets are already in the library—no inflated content count required."
        />
        <Link href="/quizzes" className={styles.libraryLink}>Browse every quiz <Icons.ArrowRight size={17} /></Link>
      </div>

      <div className={styles.quizGrid}>
        {quizSpotlights.map((quiz) => (
          <article className={styles.quizCard} key={quiz.id} style={{ "--quiz-accent": quiz.accent } as CSSProperties}>
            <div className={styles.quizCardTop}><span>{quiz.emoji}</span><b>Built-in demo</b></div>
            <div className={styles.quizCardCopy}><small>{quiz.category} · {quiz.difficulty}</small><h3>{quiz.title}</h3><p>{quiz.description}</p></div>
            <div className={styles.quizCardFooter}>
              <span>{quiz.questions.length} questions</span>
              <Link href={`/quizzes/${quiz.id}/play`} aria-label={`Preview ${quiz.title}`}>Preview <Icons.ArrowRight size={15} /></Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className={styles.finalCta} aria-labelledby="final-cta-heading">
      <div className={styles.ctaGlow} aria-hidden="true" />
      <span className={styles.eyebrow}>The room is waiting</span>
      <h2 id="final-cta-heading">YOUR ROOM. YOUR RULES. <em>START THE CHAOS.</em></h2>
      <p>Pick a quiz. Invite the room. Let the scoreboard get personal.</p>
      <div className={styles.ctaActions}>
        <Link href="/host" className={styles.primaryCta}><Icons.Flame size={19} /> Host a game <Icons.ArrowRight size={18} /></Link>
        <Link href="/join" className={styles.secondaryCta}><Icons.Scan size={19} /> Join with code</Link>
      </div>
      <div className={styles.ctaTrust}><span><Icons.Check size={15} /> No downloads</span><span><Icons.Check size={15} /> School-safe roasts</span><span><Icons.Check size={15} /> One room code</span></div>
    </section>
  );
}

export function LandingSections() {
  return (
    <div className={styles.narrative}>
      <ChooseChaos />
      <RoomFlow />
      <ProductPreview />
      <QuizLibrary />
      <FinalCta />
    </div>
  );
}
