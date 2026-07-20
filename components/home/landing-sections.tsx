"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { RoomRoastMascot } from "@/components/brand/mascot";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { Icons } from "@/components/ui/icons";
import { GAME_MODE_BY_ID, type GameModeConfig } from "@/lib/game/modes";
import { DEMO_QUIZZES } from "@/lib/quiz-data";
import styles from "./landing-sections.module.css";

const roomSteps = [
  { id: "pick", index: "01", title: "Pick or generate", detail: "Start with a built-in pack, write your own, or review an assisted draft.", Icon: Icons.Library },
  { id: "share", index: "02", title: "Share one code", detail: "The room joins in a browser. No install and no player account required.", Icon: Icons.Users },
  { id: "play", index: "03", title: "Play, react, climb", detail: "Answers lock, reactions land, and the board moves after every reveal.", Icon: Icons.Trophy },
] as const;

const featuredModes = [
  { ...GAME_MODE_BY_ID.classic, status: "Core loop" },
  { ...GAME_MODE_BY_ID.speed, status: "Core loop" },
  { ...GAME_MODE_BY_ID.guard, status: "Core loop" },
] as const;

const reactionOptions = [
  { id: "blush", label: "Blush", copy: "Theo takes the compliment." },
  { id: "celebration", label: "Celebrate", copy: "Nora jumps two places." },
  { id: "defeat", label: "Defeat", copy: "Mina meets the correct answer." },
] as const;

const hostMoments = [
  { id: "players", label: "Players join", value: "5 / 8", Icon: Icons.Users },
  { id: "ready", label: "Room ready", value: "Connected", Icon: Icons.Wifi },
  { id: "start", label: "Start game", value: "Host control", Icon: Icons.Play },
  { id: "scores", label: "Scores move", value: "+1,240", Icon: Icons.Zap },
  { id: "results", label: "Final board", value: "8 / 8", Icon: Icons.Trophy },
] as const;

const spotlightIds = ["general-knowledge", "video-games", "computer-science"];
const spotlightQuizzes = spotlightIds.flatMap((id) => {
  const quiz = DEMO_QUIZZES.find((candidate) => candidate.id === id);
  return quiz ? [quiz] : [];
});

function useRovingSelection(length: number) {
  const [active, setActive] = useState(0);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + length) % length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = length - 1;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }

  return { active, setActive, refs, onKeyDown };
}

function SectionIntro({ eyebrow, title, accent, body, id }: { eyebrow: string; title: string; accent: string; body: string; id: string }) {
  return (
    <header className={styles.sectionIntro}>
      <span>{eyebrow}</span>
      <h2 id={id}>{title} <em>{accent}</em></h2>
      <p>{body}</p>
    </header>
  );
}

function FlowPreview({ id }: { id: (typeof roomSteps)[number]["id"] }) {
  if (id === "pick") {
    return (
      <div className={styles.pickPreview}>
        <span className={styles.previewLabel}>Quiz selected</span>
        <article>
          <span className={styles.packCode}>GK</span>
          <div><strong>The Everything Test</strong><small>8 questions · Built-in demo</small></div>
          <Icons.Check size={18} />
        </article>
        <div className={styles.questionLines} aria-hidden="true"><i /><i /><i /></div>
      </div>
    );
  }

  if (id === "share") {
    return (
      <div className={styles.sharePreview}>
        <span className={styles.previewLabel}>Room ready</span>
        <small>ROOM CODE</small>
        <strong>RR482</strong>
        <div className={styles.playerRow} aria-label="Four demo players waiting">
          {["N", "T", "M", "Y"].map((initial) => <span key={initial}>{initial}</span>)}
          <b><i /> 4 connected</b>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.playPreview}>
      <div><span>Question 5 / 8</span><b>12s</b></div>
      <h3>Which planet has the shortest day?</h3>
      <div className={styles.miniAnswers}>
        <span><b>A</b> Earth</span>
        <span className={styles.miniAnswerActive}><b>B</b> Jupiter <Icons.Check size={14} /></span>
      </div>
      <p><Icons.Zap size={15} /> Answer accepted <strong>+1,240</strong></p>
    </div>
  );
}

function RoomFlow() {
  const tabs = useRovingSelection(roomSteps.length);
  const activeStep = roomSteps[tabs.active];

  return (
    <section className={styles.section} aria-labelledby="room-flow-title">
      <SectionIntro
        id="room-flow-title"
        eyebrow="The whole room in three moves"
        title="Easy to start."
        accent="Hard to stay quiet."
        body="One host sets the round. Everyone else joins from a phone or browser. The game handles the pressure."
      />
      <div className={styles.flowLayout}>
        <div className={styles.flowTabs} role="tablist" aria-label="How RoomRoast works" aria-orientation="vertical">
          {roomSteps.map((step, index) => {
            const selected = tabs.active === index;
            const StepIcon = step.Icon;
            return (
              <button
                key={step.id}
                ref={(node) => { tabs.refs.current[index] = node; }}
                type="button"
                role="tab"
                id={`flow-tab-${step.id}`}
                aria-selected={selected}
                aria-controls="flow-preview"
                tabIndex={selected ? 0 : -1}
                className={selected ? styles.flowTabActive : styles.flowTab}
                onClick={() => tabs.setActive(index)}
                onKeyDown={(event) => tabs.onKeyDown(event, index)}
              >
                <span className={styles.stepIndex}>{step.index}</span>
                <span className={styles.stepIcon}><StepIcon size={19} /></span>
                <span><strong>{step.title}</strong><small>{step.detail}</small></span>
                <Icons.ArrowRight size={17} />
              </button>
            );
          })}
        </div>
        <div id="flow-preview" role="tabpanel" aria-labelledby={`flow-tab-${activeStep.id}`} className={styles.flowPreview}>
          <div className={styles.previewChrome}><span><i /> Live product walkthrough</span><b>{activeStep.index} / 03</b></div>
          <FlowPreview id={activeStep.id} />
        </div>
      </div>
    </section>
  );
}

function ModePreview({ mode }: { mode: GameModeConfig }) {
  return (
    <div className={styles.modePreview} style={{ "--mode-accent": mode.accent } as React.CSSProperties}>
      <div className={styles.modeHud}>
        <span>{mode.icon}</span>
        <div><small>Selected ruleset</small><strong>{mode.name}</strong></div>
        <b>Ready</b>
      </div>
      <p>{mode.tagline}</p>
      <div className={styles.ruleList}>
        {mode.rules.slice(0, 3).map((rule) => <span key={rule}><Icons.Check size={15} /> {rule}</span>)}
      </div>
      <div className={styles.scoringStrip}><span>Scoring model</span><b>{mode.scoringModel}</b></div>
      <Link href={`/host?mode=${mode.id}`}>Host {mode.name} <Icons.ArrowRight size={17} /></Link>
    </div>
  );
}

function ModeShowcase() {
  const tabs = useRovingSelection(featuredModes.length);
  const selected = featuredModes[tabs.active];
  return (
    <section className={`${styles.section} ${styles.modeSection}`} aria-labelledby="modes-title">
      <SectionIntro
        id="modes-title"
        eyebrow="Pick the room energy"
        title="One arena."
        accent="Three honest ways in."
        body="These modes use the live core loop today. Experimental rules remain clearly labelled on the full modes page."
      />
      <div className={styles.modeLayout}>
        <div className={styles.modeTabs} role="tablist" aria-label="Featured game modes">
          {featuredModes.map((mode, index) => {
            const selectedMode = tabs.active === index;
            return (
              <button
                key={mode.id}
                ref={(node) => { tabs.refs.current[index] = node; }}
                type="button"
                role="tab"
                id={`mode-tab-${mode.id}`}
                aria-selected={selectedMode}
                aria-controls="mode-preview"
                tabIndex={selectedMode ? 0 : -1}
                className={selectedMode ? styles.modeTabActive : styles.modeTab}
                onClick={() => tabs.setActive(index)}
                onKeyDown={(event) => tabs.onKeyDown(event, index)}
              >
                <span style={{ color: mode.accent }}>{mode.icon}</span>
                <span><strong>{mode.name}</strong><small>{mode.tagline}</small></span>
                <b>{mode.status}</b>
              </button>
            );
          })}
          <Link href="/modes" className={styles.allModesLink}>Compare every mode <Icons.ArrowRight size={16} /></Link>
        </div>
        <div id="mode-preview" role="tabpanel" aria-labelledby={`mode-tab-${selected.id}`}>
          <ModePreview mode={selected} />
        </div>
      </div>
    </section>
  );
}

function ReactionShowcase() {
  const [active, setActive] = useState<(typeof reactionOptions)[number]["id"]>("celebration");
  const reaction = reactionOptions.find((item) => item.id === active) ?? reactionOptions[1];
  return (
    <section className={styles.section} aria-labelledby="reactions-title">
      <SectionIntro
        id="reactions-title"
        eyebrow="Reactions belong to the round"
        title="The scoreboard moves."
        accent="So does the room."
        body="Approved mascot reactions use dedicated edge lanes, stay finite, and never cover the question or answer controls."
      />
      <div className={styles.reactionLayout}>
        <div className={styles.reactionStage}>
          <header><span><i /> Reveal complete</span><b>Question 5 / 8</b></header>
          <div className={styles.reactionQuestion}><small>Correct answer</small><strong>B · Jupiter</strong><span>5 of 6 players answered</span></div>
          <ol className={styles.reactionBoard}>
            <li><b>01</b><span>Nora</span><strong>8,420</strong><em>▲ 2</em></li>
            <li><b>02</b><span>Theo</span><strong>7,960</strong><em>—</em></li>
            <li><b>03</b><span>Mina</span><strong>7,110</strong><em>▼ 1</em></li>
          </ol>
          <div className={styles.reactionBubble} key={reaction.id}>
            <MascotReaction reaction={reaction.id} decorative className={styles.reactionArt} sizes="150px" />
            <span><b>{reaction.label}</b>{reaction.copy}</span>
          </div>
        </div>
        <div className={styles.reactionPicker}>
          <span>Approved reactions available now</span>
          {reactionOptions.map((option) => (
            <button key={option.id} type="button" aria-pressed={active === option.id} onClick={() => setActive(option.id)}>
              <MascotReaction reaction={option.id} decorative className={styles.reactionThumb} sizes="64px" />
              <span><strong>{option.label}</strong><small>{option.copy}</small></span>
              {active === option.id && <Icons.Check size={17} />}
            </button>
          ))}
          <p>Additional source reactions remain unavailable until their expression labels and edge artifacts are corrected.</p>
        </div>
      </div>
    </section>
  );
}

function AIWorkflow() {
  const generatedQuestions = [
    "Which city hosted the first modern Olympic Games?",
    "How many rings appear on the Olympic flag?",
    "Which event combines skiing and rifle shooting?",
  ];
  return (
    <section className={`${styles.section} ${styles.aiSection}`} aria-labelledby="ai-title">
      <SectionIntro
        id="ai-title"
        eyebrow="Assisted creation, with an edit button"
        title="Topic in."
        accent="Playable draft out."
        body="RoomRoast turns a bounded topic into structured questions, then keeps every answer editable before you save or host."
      />
      <div className={styles.aiWorkspace}>
        <div className={styles.promptPanel}>
          <span className={styles.workspaceLabel}><Icons.Wand size={16} /> Creation prompt</span>
          <div className={styles.promptValue}>Olympic history for a family game night</div>
          <dl>
            <div><dt>Questions</dt><dd>8</dd></div>
            <div><dt>Difficulty</dt><dd>Mixed</dd></div>
            <div><dt>Format</dt><dd>Multiple choice</dd></div>
          </dl>
          <Link href="/quizzes/new?mode=ai">Open the assisted generator <Icons.ArrowRight size={16} /></Link>
          <small>The secure generator returns a structured editable draft. Review every answer before saving or hosting it.</small>
        </div>
        <div className={styles.generatedPanel}>
          <header><span>Draft preview</span><b><i /> Ready to review</b></header>
          <ol>
            {generatedQuestions.map((question, index) => (
              <li key={question}><span>0{index + 1}</span><div><strong>{question}</strong><small>4 answers · 1 correct</small></div><Icons.Edit size={16} /></li>
            ))}
          </ol>
          <div className={styles.generatedActions}><span><Icons.Check size={15} /> Structured and editable</span><b>Save or host after review</b></div>
        </div>
      </div>
    </section>
  );
}

function HostExperience() {
  const tabs = useRovingSelection(hostMoments.length);
  const active = hostMoments[tabs.active];
  const ActiveIcon = active.Icon;
  return (
    <section className={styles.section} aria-labelledby="host-title">
      <SectionIntro
        id="host-title"
        eyebrow="The host runs the room"
        title="Prepare once."
        accent="Stay in control."
        body="The host sees who is connected, when the round can start, and how the board changes—without managing an admin dashboard."
      />
      <div className={styles.hostLayout}>
        <div className={styles.hostTimeline} role="tablist" aria-label="Host game sequence">
          {hostMoments.map((moment, index) => {
            const MomentIcon = moment.Icon;
            const selected = tabs.active === index;
            return (
              <button
                key={moment.id}
                ref={(node) => { tabs.refs.current[index] = node; }}
                type="button"
                role="tab"
                id={`host-tab-${moment.id}`}
                aria-selected={selected}
                aria-controls="host-preview"
                tabIndex={selected ? 0 : -1}
                onClick={() => tabs.setActive(index)}
                onKeyDown={(event) => tabs.onKeyDown(event, index)}
              >
                <span><MomentIcon size={17} /></span><strong>{moment.label}</strong><small>{moment.value}</small>
              </button>
            );
          })}
        </div>
        <div id="host-preview" role="tabpanel" aria-labelledby={`host-tab-${active.id}`} className={styles.hostConsole}>
          <header><span><i /> Host connected</span><b>RR482</b></header>
          <div className={styles.hostMoment} key={active.id}>
            <span><ActiveIcon size={28} /></span>
            <small>Live host state</small>
            <h3>{active.label}</h3>
            <strong>{active.value}</strong>
          </div>
          <div className={styles.hostPlayers} aria-label="Five joined demo players">{["N", "T", "M", "J", "Y"].map((name) => <span key={name}>{name}</span>)}</div>
          <Link href="/host">Prepare a room <Icons.ArrowRight size={17} /></Link>
        </div>
      </div>
    </section>
  );
}

function QuizLibrary() {
  return (
    <section className={styles.section} aria-labelledby="library-title">
      <div className={styles.libraryHeading}>
        <SectionIntro
          id="library-title"
          eyebrow="Play-ready quiz packs"
          title="Pick a pack."
          accent="Make it personal."
          body="Start with real built-in sets, then edit, duplicate, or host from the library."
        />
        <Link href="/quizzes">Browse the library <Icons.ArrowRight size={16} /></Link>
      </div>
      <div className={styles.quizGrid}>
        {spotlightQuizzes.map((quiz) => (
          <article key={quiz.id} className={styles.quizCard}>
            <div><span>{quiz.category.slice(0, 2).toUpperCase()}</span><b>Built-in demo</b></div>
            <small>{quiz.category} · {quiz.difficulty}</small>
            <h3>{quiz.title}</h3>
            <p>{quiz.description}</p>
            <footer><span>{quiz.questions.length} questions</span><Link href={`/quizzes/${quiz.id}/play`}>Preview <Icons.ArrowRight size={15} /></Link></footer>
          </article>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className={styles.finalCta} aria-labelledby="final-cta-title">
      <div className={styles.finalMascot} aria-hidden="true"><RoomRoastMascot decorative variant="expressive" sizes="(max-width: 680px) 230px, 360px" /></div>
      <div className={styles.finalCopy}>
        <span>The room is waiting</span>
        <h2 id="final-cta-title">Ready to make the scoreboard personal?</h2>
        <p>Host a round now, or bring the code your host just dropped.</p>
        <div><Link href="/host"><Icons.Flame size={19} /> Host a game <Icons.ArrowRight size={17} /></Link><Link href="/join"><Icons.Scan size={19} /> Enter room code</Link></div>
      </div>
    </section>
  );
}

export function LandingSections() {
  return (
    <div className={styles.narrative}>
      <RoomFlow />
      <ModeShowcase />
      <ReactionShowcase />
      <AIWorkflow />
      <HostExperience />
      <QuizLibrary />
      <FinalCta />
    </div>
  );
}
