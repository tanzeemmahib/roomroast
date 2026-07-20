"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useState } from "react";
import { AppNav } from "./app-nav";
import { Brand, TinyPill } from "./brand";
import { ReactionDock } from "@/components/game/reaction-dock";
import { MascotReaction } from "@/components/reactions/mascot-reaction";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { AVATARS, MODE_INFO } from "@/lib/quiz-data";
import { calculateScore, feedbackMessage, playerBadge, sortPlayers, wildTwistFor } from "@/lib/game";
import { getQuiz, getSessionId, saveResult, subscribeRoom, updateRoom } from "@/lib/storage";
import { DEFAULT_ROOM_THEME, normalizeRoomTheme, readThemePreference } from "@/lib/theme";
import type { GameRoom, Player, QuizQuestion } from "@/lib/types";
import styles from "./room-game.module.css";

const answerStyles = [
  styles.answerViolet,
  styles.answerCyan,
  styles.answerOrange,
  styles.answerPink,
];

function avatarFor(id: string) {
  return AVATARS.find((avatar) => avatar.id === id) ?? AVATARS[0];
}

function RoomBackdrop({ children }: { children: React.ReactNode }) {
  return (
    <main className={`room-theme-shell ${styles.roomShell}`}>
      <div className="soft-grid pointer-events-none absolute inset-0" />
      <div className="room-theme-line room-theme-line-top pointer-events-none absolute left-0 top-24 h-px w-2/3" />
      <div className="room-theme-line room-theme-line-bottom pointer-events-none absolute bottom-24 right-0 h-px w-1/2" />
      {children}
    </main>
  );
}

export function RoomGame({ code }: { code: string }) {
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [checking, setChecking] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [playerId, setPlayerId] = useState("");
  const [remainingMs, setRemainingMs] = useState(0);
  const [copied, setCopied] = useState(false);
  const [connection, setConnection] = useState<"live" | "reconnecting">("live");

  const quiz = room ? getQuiz(room.settings.quizId) : undefined;
  const currentQuestion = quiz?.questions[room?.currentQuestion ?? 0];
  const me = room?.players.find((player) => player.id === playerId);
  const syncedTheme = room ? normalizeRoomTheme(room.settings.theme ?? DEFAULT_ROOM_THEME) : null;

  useEffect(() => {
    const timer = window.setTimeout(() => setPlayerId(getSessionId("player", code)), 0);
    return () => window.clearTimeout(timer);
  }, [code]);

  useEffect(() => {
    const hostId = getSessionId("host", code);
    const stop = subscribeRoom(code, (nextRoom) => {
      setRoom(nextRoom);
      setChecking(false);
      setConnection("live");
      if (nextRoom) setIsHost(nextRoom.hostId === hostId);
    });
    const timeout = window.setTimeout(() => setChecking(false), 900);
    const onOffline = () => setConnection("reconnecting");
    const onOnline = () => setConnection("live");
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      stop();
      window.clearTimeout(timeout);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [code]);

  useEffect(() => {
    if (!syncedTheme) return;
    document.documentElement.dataset.theme = syncedTheme;
    return () => {
      document.documentElement.dataset.theme = readThemePreference(window.localStorage);
    };
  }, [syncedTheme]);

  const revealAnswers = useCallback(() => {
    updateRoom(code, (active) => {
      const activeQuiz = getQuiz(active.settings.quizId);
      if (active.phase !== "question" || !activeQuiz) return active;
      const question = activeQuiz.questions[active.currentQuestion];
      const rankedBefore = sortPlayers(active.players);
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const players = active.players.map((player) => {
        const answer = active.answers[player.id];
        const correct = answer?.choiceIndex === question.correctIndex;
        const rank = rankedBefore.findIndex((item) => item.id === player.id);
        const nextStreak = correct ? player.streak + 1 : 0;
        const gain = calculateScore({
          correct,
          responseMs: answer?.responseMs ?? timeLimitMs,
          timeLimitMs,
          streak: player.streak,
          mode: active.settings.mode,
          rank,
          playerCount: active.players.length,
          questionIndex: active.currentQuestion,
          totalQuestions: activeQuiz.questions.length,
        });
        return {
          ...player,
          score: player.score + gain,
          streak: nextStreak,
          bestStreak: Math.max(player.bestStreak, nextStreak),
          correctCount: player.correctCount + (correct ? 1 : 0),
          totalResponseMs: player.totalResponseMs + (answer?.responseMs ?? timeLimitMs),
          lastGain: gain,
          lastMessage: feedbackMessage(correct, active.settings.roastIntensity, player.score + active.currentQuestion + player.nickname.length),
        };
      });
      return { ...active, phase: "reveal", players, questionStartedAt: null };
    });
  }, [code]);

  useEffect(() => {
    if (!room || room.phase !== "question" || !room.questionStartedAt) return;
    const tick = () => {
      const left = Math.max(0, room.settings.timePerQuestion * 1000 - (Date.now() - (room.questionStartedAt ?? 0)));
      setRemainingMs(left);
      if (left <= 0 && isHost) revealAnswers();
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [room, isHost, revealAnswers]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "question" || room.players.length === 0) return;
    if (Object.keys(room.answers).length < room.players.length) return;
    const timer = window.setTimeout(revealAnswers, 550);
    return () => window.clearTimeout(timer);
  }, [isHost, room, revealAnswers]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "final" || room.resultSaved || !quiz) return;
    saveResult({
      id: `${room.code}-${room.createdAt}`,
      roomCode: room.code,
      quizTitle: quiz.title,
      completedAt: Date.now(),
      players: sortPlayers(room.players).map(({ nickname, avatarId, score, correctCount, bestStreak }) => ({
        nickname,
        avatarId,
        score,
        correctCount,
        bestStreak,
      })),
    });
    updateRoom(code, (active) => ({ ...active, resultSaved: true }));
  }, [isHost, room, quiz, code]);

  function startQuestion(index = room?.currentQuestion ?? 0) {
    updateRoom(code, (active) => ({
      ...active,
      phase: "question",
      currentQuestion: index,
      questionStartedAt: Date.now(),
      answers: {},
      pausedRemainingMs: undefined,
    }));
  }

  function answer(choiceIndex: number) {
    if (!room || room.phase !== "question" || !room.questionStartedAt || !me || room.answers[playerId]) return;
    updateRoom(code, (active) => {
      if (active.phase !== "question" || active.answers[playerId]) return active;
      const activeQuiz = getQuiz(active.settings.quizId);
      const now = Date.now();
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const responseMs = Math.min(timeLimitMs, now - (active.questionStartedAt ?? now));
      const answers = {
        ...active.answers,
        [playerId]: { choiceIndex, answeredAt: now, responseMs },
      };

      if (active.demo && activeQuiz) {
        const correctIndex = activeQuiz.questions[active.currentQuestion]?.correctIndex ?? 0;
        active.players
          .filter((player) => player.id !== playerId && !answers[player.id])
          .forEach((player, index) => {
            answers[player.id] = {
              choiceIndex: index % 3 === 0 ? correctIndex : (correctIndex + index + 1) % 4,
              answeredAt: now + 120 + index * 90,
              responseMs: Math.min(timeLimitMs, responseMs + 700 + index * 320),
            };
          });
      }

      return { ...active, answers };
    });
  }

  const answerBots = useCallback(() => {
    updateRoom(code, (active) => {
      if (active.phase !== "question" || !active.questionStartedAt) return active;
      const activeQuiz = getQuiz(active.settings.quizId);
      const question = activeQuiz?.questions[active.currentQuestion];
      if (!question) return active;

      const missingBots = active.players.filter((player) => player.bot && !active.answers[player.id]);
      if (!missingBots.length) return active;

      const now = Date.now();
      const timeLimitMs = active.settings.timePerQuestion * 1000;
      const answers = { ...active.answers };
      missingBots.forEach((player, index) => {
        const seed = active.currentQuestion + index + player.nickname.length;
        const correct = seed % 5 !== 0;
        answers[player.id] = {
          choiceIndex: correct ? question.correctIndex : (question.correctIndex + seed + 1) % 4,
          answeredAt: now + index * 85,
          responseMs: Math.min(timeLimitMs, 1100 + seed * 210),
        };
      });

      return { ...active, answers };
    });
  }, [code]);

  useEffect(() => {
    if (!isHost || !room || room.phase !== "question") return;
    if (!room.players.some((player) => player.bot && !room.answers[player.id])) return;
    const timer = window.setTimeout(answerBots, room.demo ? 520 : 850);
    return () => window.clearTimeout(timer);
  }, [answerBots, isHost, room]);

  function pauseGame() {
    updateRoom(code, (active) => ({
      ...active,
      previousPhase: active.phase,
      phase: "paused",
      pausedRemainingMs: Math.max(0, active.settings.timePerQuestion * 1000 - (Date.now() - (active.questionStartedAt ?? Date.now()))),
      questionStartedAt: null,
    }));
  }

  function resumeGame() {
    updateRoom(code, (active) => ({
      ...active,
      phase: active.previousPhase ?? "question",
      questionStartedAt:
        active.previousPhase === "question"
          ? Date.now() - (active.settings.timePerQuestion * 1000 - (active.pausedRemainingMs ?? active.settings.timePerQuestion * 1000))
          : active.questionStartedAt,
    }));
  }

  function nextQuestion() {
    if (!room || !quiz) return;
    if (room.currentQuestion >= quiz.questions.length - 1) updateRoom(code, (active) => ({ ...active, phase: "final" }));
    else startQuestion(room.currentQuestion + 1);
  }

  function endGame() {
    if (window.confirm("End the game and show final scores?")) {
      updateRoom(code, (active) => ({ ...active, phase: "final", questionStartedAt: null }));
    }
  }

  function kickPlayer(id: string) {
    updateRoom(code, (active) => ({ ...active, players: active.players.filter((player) => player.id !== id) }));
  }

  async function copyLink() {
    const link = `${window.location.origin}/join?code=${code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this invite link:", link);
    }
  }

  if (checking) {
    return (
      <RoomBackdrop>
        <div className={styles.statePage}>
          <div className={styles.stateCard} role="status">
            <span className={styles.loadingMark}><Icons.Loader size={28} /></span>
            <h1>Finding room</h1>
            <p>Checking code <strong>{code}</strong> in this browser.</p>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (!room || !quiz) {
    return (
      <RoomBackdrop>
        <AppNav minimal />
        <div className={styles.statePage}>
          <div className={styles.stateCard}>
            <span className={styles.stateIcon}><Icons.Search size={28} /></span>
            <h1>Room not found</h1>
            <p>Code <strong>{code}</strong> may be mistyped, expired, or stored in another browser profile.</p>
            <div className={styles.stateActions}>
              <Link href="/join"><Icons.ArrowLeft size={17} /> Try another code</Link>
              <Link href="/host">Host a new room <Icons.ArrowRight size={17} /></Link>
            </div>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (room.phase === "lobby") {
    return <Lobby room={room} quiz={quiz} isHost={isHost} me={me} code={code} copied={copied} connection={connection} copyLink={copyLink} kickPlayer={kickPlayer} startQuestion={() => startQuestion(0)} />;
  }

  if (!isHost && !me) {
    return (
      <RoomBackdrop>
        <AppNav minimal />
        <div className={styles.statePage}>
          <div className={styles.stateCard}>
            <span className={styles.stateIcon}><Icons.Key size={28} /></span>
            <h1>Check in first</h1>
            <p>This room exists, but this browser session has not joined as a player.</p>
            <div className={styles.stateActions}>
              <Link href={`/join?code=${code}`}>Join room {code} <Icons.ArrowRight size={17} /></Link>
            </div>
          </div>
        </div>
      </RoomBackdrop>
    );
  }

  if (room.phase === "paused") return <Paused isHost={isHost} resumeGame={resumeGame} endGame={endGame} />;
  if (room.phase === "question" && currentQuestion) {
    return <QuestionScreen room={room} question={currentQuestion} quizLength={quiz.questions.length} isHost={isHost} me={me} remainingMs={remainingMs} answer={answer} reveal={revealAnswers} pause={pauseGame} end={endGame} />;
  }
  if (room.phase === "reveal" && currentQuestion) {
    return <RevealScreen room={room} question={currentQuestion} isHost={isHost} me={me} leaderboard={() => updateRoom(code, (active) => ({ ...active, phase: "leaderboard" }))} />;
  }
  if (room.phase === "leaderboard") return <Leaderboard room={room} quizLength={quiz.questions.length} isHost={isHost} next={nextQuestion} end={endGame} />;
  return <FinalScreen room={room} isHost={isHost} quizTitle={quiz.title} />;
}

function Lobby({
  room,
  quiz,
  isHost,
  me,
  code,
  copied,
  connection,
  copyLink,
  kickPlayer,
  startQuestion,
}: {
  room: GameRoom;
  quiz: NonNullable<ReturnType<typeof getQuiz>>;
  isHost: boolean;
  me?: Player;
  code: string;
  copied: boolean;
  connection: string;
  copyLink: () => void;
  kickPlayer: (id: string) => void;
  startQuestion: () => void;
}) {
  const canStart = room.players.length >= 2;
  return (
    <RoomBackdrop>
      <header className={styles.lobbyTop}>
        <Brand />
        <span className={`${styles.connection} ${connection === "live" ? styles.live : styles.reconnecting}`} role="status">
          {connection === "live" ? <Icons.Wifi size={15} /> : <Icons.AlertCircle size={15} />}
          {connection === "live" ? "Live room" : "Reconnecting"}
        </span>
      </header>
      <div className={styles.lobbyLayout}>
        <section className={styles.invitePanel}>
          <TinyPill color="orange">{room.demo ? "Demo lobby" : isHost ? "Your lobby" : "Waiting room"}</TinyPill>
          <h1>Bring everyone into the room.</h1>
          <p className={styles.roomCodeLabel}>Room code</p>
          <button onClick={copyLink} className={styles.roomCodeButton} title="Copy invite link" type="button">
            <span>{code}</span>
            <small aria-live="polite">{copied ? <><Icons.Check size={15} /> Invite link copied</> : <><Icons.Copy size={15} /> Copy invite link</>}</small>
          </button>
          <p className={styles.joinHint}>Players open <strong>/join</strong> and enter this code.</p>

          <div className={styles.quizBrief}>
            <span style={{ background: `${quiz.accent}22`, color: quiz.accent }} aria-hidden="true">{quiz.emoji}</span>
            <span>
              <small>Tonight&apos;s quiz</small>
              <strong>{quiz.title}</strong>
              <em>{quiz.questions.length} questions · {MODE_INFO[room.settings.mode].label}</em>
            </span>
          </div>
          <div className={styles.lobbyRules}>
            <LobbyRule label="Timer" value={`${room.settings.timePerQuestion}s`} />
            <LobbyRule label="Roast Guard" value={room.settings.roastGuard ? "On" : "Off"} />
            <LobbyRule label="Intensity" value={room.settings.roastIntensity} />
            <LobbyRule label="Late join" value={room.settings.allowLateJoin ? "On" : "Off"} />
          </div>

          {room.demo && (
            <div className={styles.demoNotice}>
              <Icons.Bot size={18} />
              <p><strong>Simulated demo room.</strong> Bot players are labelled and this room syncs only across tabs in this browser.</p>
            </div>
          )}

          <ReactionDock className={styles.lobbyReactions} playerName={me?.nickname ?? (isHost ? "Host" : "Guest")} compact />
          {isHost ? (
            <button disabled={!canStart} onClick={startQuestion} className={styles.lobbyStart} type="button">
              {canStart ? <><Icons.Play size={20} /> Start the game</> : <><Icons.Users size={20} /> Need at least 2 players</>}
            </button>
          ) : (
            <div className={styles.playerReady} role="status">
              <Icons.BadgeCheck size={20} />
              <p><strong>You&apos;re in{me ? `, ${me.nickname}` : ""}.</strong><span>Waiting for the host to start the first question.</span></p>
            </div>
          )}
        </section>
        <section className={styles.lineupPanel} aria-labelledby="lineup-title">
          <div className={styles.lineupHeader}>
            <div>
              <p>Players in the room</p>
              <h2 id="lineup-title">The lineup</h2>
            </div>
            <span className={styles.playerCount} aria-label={`${room.players.length} of ${room.settings.maxPlayers} players`}>
              <AnimatedNumber value={room.players.length} duration={180} />/{room.settings.maxPlayers}
            </span>
          </div>
          {room.players.length ? (
            <div className={styles.playerGrid}>
              {room.players.map((player, index) => (
                <div key={player.id} className={`${styles.playerCard} ${player.bot ? styles.botPlayer : ""}`} style={{ animationDelay: `${index * 70}ms` }}>
                  <span className={styles.playerAvatar} style={{ background: `${avatarFor(player.avatarId).color}20` }} aria-hidden="true">{avatarFor(player.avatarId).emoji}</span>
                  <span className={styles.playerIdentity}>
                    <strong>{player.nickname}</strong>
                    <small>{player.bot ? "Simulated · ready" : "Player · ready"}</small>
                  </span>
                  {player.bot && <span className={styles.botBadge}>BOT</span>}
                  {player.id === me?.id && <span className={styles.youBadge}>{isHost ? "Host" : "You"}</span>}
                  {isHost && player.id !== me?.id && (
                    <button onClick={() => kickPlayer(player.id)} aria-label={`Remove ${player.nickname}`} className={styles.removePlayer} type="button">
                      <Icons.X size={15} /> <span>Remove</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyLineup}>
              <div>
                <span><Icons.Users size={25} /></span>
                <strong>The room is open.</strong>
                <p>Share the code to fill the lobby.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </RoomBackdrop>
  );
}

function LobbyRule({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <small>{label}</small>
      <strong>{value}</strong>
    </span>
  );
}

function GameTop({ room, label, right }: { room: GameRoom; label: string; right?: React.ReactNode }) {
  return (
    <header className={styles.gameTop}>
      <Brand compact />
      <div className={styles.gameTopCenter}>
        <p>{label}</p>
        <strong>{room.code}</strong>
      </div>
      <div className={styles.gameTopRight}>{right}</div>
    </header>
  );
}

function TimerRing({ remainingMs, timeLimitMs }: { remainingMs: number; timeLimitMs: number }) {
  const seconds = Math.ceil(remainingMs / 1000);
  const percent = Math.max(0, Math.min(100, (remainingMs / timeLimitMs) * 100));
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (percent / 100) * circumference;
  const critical = percent < 25;

  return (
    <div className={`${styles.timer} ${critical ? styles.timerCritical : ""}`} aria-label={`${seconds} seconds remaining`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle className={styles.timerTrack} cx="32" cy="32" r={radius} fill="none" strokeWidth="5" />
        <circle
          className={styles.timerProgress}
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          strokeLinecap="round"
          strokeWidth="5"
          style={{ strokeDasharray: circumference, strokeDashoffset: dashOffset } as CSSProperties}
        />
      </svg>
      <AnimatedNumber value={seconds} suffix="s" duration={120} className={styles.timerNumber} />
    </div>
  );
}

function QuestionScreen({
  room,
  question,
  quizLength,
  isHost,
  me,
  remainingMs,
  answer,
  reveal,
  pause,
  end,
}: {
  room: GameRoom;
  question: QuizQuestion;
  quizLength: number;
  isHost: boolean;
  me?: Player;
  remainingMs: number;
  answer: (index: number) => void;
  reveal: () => void;
  pause: () => void;
  end: () => void;
}) {
  const selected = me ? room.answers[me.id]?.choiceIndex : undefined;
  const percent = Math.max(0, (remainingMs / (room.settings.timePerQuestion * 1000)) * 100);
  const ranked = sortPlayers(room.players).slice(0, 3);
  const wildTwist = room.settings.mode === "wild" ? wildTwistFor(room.currentQuestion, quizLength) : null;
  return (
    <RoomBackdrop>
      <GameTop
        room={room}
        label={MODE_INFO[room.settings.mode].label}
        right={
          <span className={styles.lockedCount}>
            <Icons.Check size={15} /> <AnimatedNumber value={Object.keys(room.answers).length} duration={140} />/{room.players.length} locked
          </span>
        }
      />
      <div className={styles.questionLayout}>
        <section className={styles.questionStage}>
          <div className={styles.roundProgress}>
            <span>{String(room.currentQuestion + 1).padStart(2, "0")} / {String(quizLength).padStart(2, "0")}</span>
            <div role="progressbar" aria-label="Time remaining" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
              <i className={percent < 25 ? styles.progressCritical : ""} style={{ width: `${percent}%` }} />
            </div>
            <TimerRing remainingMs={remainingMs} timeLimitMs={room.settings.timePerQuestion * 1000} />
          </div>
          <div className={styles.gameChips}>
            <span><Icons.Shield size={14} /> Roast Guard {room.settings.roastGuard ? "on" : "off"}</span>
            <span><Icons.Zap size={14} /> Streak scoring live</span>
            {wildTwist && (
              <span className={styles.wildChip}>
                <Icons.Jester size={14} /> Wild twist active: {wildTwist.label}
              </span>
            )}
          </div>
          <div className={styles.promptBlock}>
            <p>Question {room.currentQuestion + 1}</p>
            <h1>{question.prompt}</h1>
          </div>
          <div className={styles.answerGrid}>
            {question.choices.map((choice, index) => (
              <button
                disabled={!me || selected !== undefined}
                onClick={() => answer(index)}
                key={choice}
                className={`${styles.answerButton} ${answerStyles[index]} ${selected === index ? styles.answerSelected : ""} ${selected !== undefined && selected !== index ? styles.answerDimmed : ""}`}
                type="button"
                aria-pressed={selected === index}
              >
                <span className={styles.answerLetter}>{String.fromCharCode(65 + index)}</span>
                <span className={styles.answerText}>{choice}</span>
                {selected === index && <span className={styles.answerState}><Icons.Check size={16} /> Locked</span>}
              </button>
            ))}
          </div>
          {selected !== undefined && <p className={styles.lockToast} role="status"><Icons.BadgeCheck size={18} /> Answer locked. The room is catching up.</p>}
          {!me && !isHost && <p className={styles.lockToast} role="status"><Icons.Eye size={18} /> You are watching this round.</p>}
          {isHost && <HostBar><button onClick={pause}><Icons.Clock size={16} /> Pause</button><button onClick={end}><Icons.X size={16} /> End game</button><button onClick={reveal} className="primary"><Icons.Eye size={16} /> Reveal now</button></HostBar>}
        </section>
        <aside className={styles.gameSidebar}>
          <div className={styles.miniBoard}>
            <div className={styles.sidebarHeading}><span>Live standings</span><Icons.Trophy size={18} /></div>
            <ol>
            {ranked.map((player, index) => (
              <li key={player.id}>
                <span>{index + 1}</span>
                <strong>{player.nickname}</strong>
                {player.bot && <em>BOT</em>}
                <span>
                  <AnimatedNumber value={player.score} duration={300} />
                </span>
              </li>
            ))}
            </ol>
          </div>
          <ReactionDock className={styles.gameReactions} playerName={me?.nickname ?? "Player"} compact />
        </aside>
      </div>
    </RoomBackdrop>
  );
}

function RevealScreen({ room, question, isHost, me, leaderboard }: { room: GameRoom; question: QuizQuestion; isHost: boolean; me?: Player; leaderboard: () => void }) {
  const answer = me ? room.answers[me.id] : undefined;
  const correct = answer?.choiceIndex === question.correctIndex;
  const streakProgress = me ? Math.min(100, Math.max(8, me.streak * 20)) : 0;
  return (
    <RoomBackdrop>
      <GameTop room={room} label="Answer reveal" right={<span className={styles.guardStatus}><Icons.Shield size={15} /> Guard {room.settings.roastGuard ? "on" : "off"}</span>} />
      <div className={styles.revealPage}>
        <header className={styles.revealHeader}>
          <TinyPill color={correct ? "mint" : "orange"}>{isHost ? "Results are in" : correct ? "Correct answer" : "Plot twist"}</TinyPill>
          <h1>{question.prompt}</h1>
        </header>
        <div className={styles.revealGrid}>
          {question.choices.map((choice, index) => {
            const isCorrectAnswer = index === question.correctIndex;
            const isPlayersAnswer = answer?.choiceIndex === index;
            return (
              <div key={choice} className={`${styles.revealChoice} ${isCorrectAnswer ? styles.correctChoice : styles.wrongChoice} ${isPlayersAnswer ? styles.playersChoice : ""}`}>
                <span className={styles.revealLetter}>{String.fromCharCode(65 + index)}</span>
                <strong>{choice}</strong>
                <span className={styles.revealState}>
                  {isCorrectAnswer ? <><Icons.Check size={16} /> Correct answer</> : <><Icons.X size={15} /> Not this one</>}
                </span>
                {isPlayersAnswer && <em>Your answer</em>}
              </div>
            );
          })}
        </div>
        {question.explanation && (
          <div className={styles.explanation}>
            <Icons.Brain size={19} /><p><strong>Quick fact</strong>{question.explanation}</p>
          </div>
        )}
        {me && (
          <section className={`${styles.personalResult} ${correct ? styles.resultCorrect : styles.resultWrong}`} aria-label="Your round result">
            <div className={styles.resultHeadline}>
              <span>{correct ? <Icons.BadgeCheck size={24} /> : <Icons.Jester size={24} />}</span>
              <p>&quot;{me.lastMessage}&quot;</p>
            </div>
            <dl className={styles.resultStats}>
              <div><dt>Points</dt><dd>+<AnimatedNumber value={me.lastGain} duration={360} /></dd></div>
              <div><dt>Streak</dt><dd><AnimatedNumber value={me.streak} suffix="x" duration={240} /></dd></div>
              <div><dt>Total</dt><dd><AnimatedNumber value={me.score} duration={520} /></dd></div>
            </dl>
            <div className={styles.streakMeter}>
              <div>
                <span>Streak charge</span>
                <strong>{Math.min(me.streak, 5)}/5</strong>
              </div>
              <div role="progressbar" aria-label="Streak charge" aria-valuemin={0} aria-valuemax={5} aria-valuenow={Math.min(me.streak, 5)}>
                <i
                  key={`streak-${me.streak}`}
                  style={{ width: `${streakProgress}%` }}
                />
              </div>
            </div>
          </section>
        )}
        {isHost && <HostBar><span>Everyone sees this same reveal.</span><button onClick={leaderboard} className="primary"><Icons.Trophy size={16} /> Show leaderboard</button></HostBar>}
      </div>
    </RoomBackdrop>
  );
}

function Leaderboard({ room, quizLength, isHost, next, end }: { room: GameRoom; quizLength: number; isHost: boolean; next: () => void; end: () => void }) {
  const ranked = sortPlayers(room.players);
  return (
    <RoomBackdrop>
      <GameTop room={room} label="Live standings" />
      <div className={styles.leaderboardPage}>
        <header className={styles.boardHeader}>
          <TinyPill color="violet">After question {room.currentQuestion + 1}</TinyPill>
          <h1>The room is shifting.</h1>
          <p>Current scores after {room.currentQuestion + 1} of {quizLength} questions.</p>
        </header>
        <ol className={styles.scoreboard} aria-label="Current leaderboard">
          {ranked.map((player, index) => (
            <li key={player.id} className={index === 0 ? styles.firstPlace : ""} style={{ animationDelay: `${index * 70}ms` }}>
              <span className={styles.rank}>{index === 0 ? <Icons.Trophy size={20} /> : index + 1}<small>Rank {index + 1}</small></span>
              <span className={styles.boardAvatar} style={{ background: `${avatarFor(player.avatarId).color}20` }} aria-hidden="true">{avatarFor(player.avatarId).emoji}</span>
              <span className={styles.boardIdentity}><strong>{player.nickname} {player.bot && <em>BOT</em>}</strong><small>{player.lastMessage}</small></span>
              {player.lastGain > 0 && (
                <span className={styles.roundGain}><small>This round</small>+<AnimatedNumber value={player.lastGain} duration={260} /></span>
              )}
              <span className={styles.totalScore}><AnimatedNumber value={player.score} duration={440} /><small>points</small></span>
            </li>
          ))}
        </ol>
        {isHost ? <HostBar><button onClick={end}><Icons.X size={16} /> End game</button><button onClick={next} className="primary">{room.currentQuestion >= quizLength - 1 ? <><Icons.Trophy size={16} /> Final results</> : <>Next question <Icons.ArrowRight size={16} /></>}</button></HostBar> : <p className={styles.hostWaiting}><Icons.Clock size={17} /> Catch your breath. The host has the next move.</p>}
      </div>
    </RoomBackdrop>
  );
}

function Paused({ isHost, resumeGame, endGame }: { isHost: boolean; resumeGame: () => void; endGame: () => void }) {
  return (
    <RoomBackdrop>
      <AppNav minimal />
      <div className={styles.pausedPage}>
        <div className={styles.pausedCard}>
          <span className={styles.pauseIcon}><Icons.Clock size={32} /></span>
          <p>Game paused</p>
          <h1>Intermission.</h1>
          <span>Hydrate. Regroup. Pretend you knew the last one.</span>
          {isHost ? (
            <div className={styles.pauseActions}>
              <button onClick={endGame}><Icons.X size={17} /> End game</button>
              <button onClick={resumeGame}><Icons.Play size={17} /> Resume game</button>
            </div>
          ) : (
            <div className={styles.hostWaiting} role="status"><Icons.Clock size={17} /> Waiting for the host to resume.</div>
          )}
        </div>
      </div>
    </RoomBackdrop>
  );
}

function FinalScreen({ room, isHost, quizTitle }: { room: GameRoom; isHost: boolean; quizTitle: string }) {
  const ranked = sortPlayers(room.players);
  const podium = [ranked[1], ranked[0], ranked[2]];
  const podiumRanks = [2, 1, 3];
  const awardLabels = ["Fastest Answer", "Biggest Comeback", "Hottest Streak"];
  return (
    <RoomBackdrop>
      <GameTop room={room} label="Final results" />
      <div className={styles.finalPage}>
        <div className={styles.celebration} aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => (
            <i
              key={index}
              style={{
                "--spark-left": `${7 + index * 7.7}%`,
                "--spark-delay": `${index * 45}ms`,
                "--spark-drift": `${(index - 5) * 4}px`,
              } as CSSProperties}
            />
          ))}
        </div>
        <header className={styles.finalHeader}>
          <MascotReaction reaction="celebration" decorative className={styles.finalMascot} sizes="112px" />
          <div>
            <TinyPill color="orange">{quizTitle} complete</TinyPill>
            <h1>The room has <span>spoken.</span></h1>
            <p>Final scores are locked for this game.</p>
          </div>
        </header>
        {ranked.length > 0 ? (
          <>
            <ol className={styles.podium} aria-label="Top three players">
              {podium.map((player, index) => player ? (
                <li key={player.id} value={podiumRanks[index]} className={podiumRanks[index] === 1 ? styles.champion : ""}>
                  <span className={styles.podiumAvatar} style={{ background: `${avatarFor(player.avatarId).color}20` }} aria-hidden="true">{avatarFor(player.avatarId).emoji}</span>
                  <strong>{player.nickname}</strong>
                  {player.bot && <em>BOT</em>}
                  <div>
                    <span className={styles.podiumRank}>{podiumRanks[index] === 1 ? <Icons.Trophy size={22} /> : podiumRanks[index]}<small>Place {podiumRanks[index]}</small></span>
                    <span className={styles.podiumScore}><AnimatedNumber value={player.score} duration={540} /><small>points</small></span>
                  </div>
                </li>
              ) : <li key={index} className={styles.emptyPodium} />)}
            </ol>
            <section className={styles.awards} aria-labelledby="awards-title">
              <h2 id="awards-title">Room awards</h2>
              <div>
              {ranked.slice(0, 3).map((player, index) => {
                const badge = playerBadge(player, index);
                return (
                  <article key={player.id}>
                    <span><Icons.Sparkles size={16} /> {awardLabels[index] ?? badge.label}</span>
                    <strong>{badge.label}</strong>
                    <small>{player.nickname} · <AnimatedNumber value={player.correctCount} duration={220} /> correct · best streak <AnimatedNumber value={player.bestStreak} suffix="x" duration={220} /></small>
                  </article>
                );
              })}
              </div>
            </section>
          </>
        ) : (
          <p className={styles.emptyFinal}>No players finished this round. The room remains unroasted.</p>
        )}
        <div className={styles.finalActions}>
          <Link href="/"><Icons.Home size={17} /> Back home</Link>
          {isHost && <Link href="/host"><Icons.Play size={17} /> Host another game</Link>}
        </div>
        <p className={styles.finalNote}>Screenshot it. The scoreboard remembers.</p>
      </div>
    </RoomBackdrop>
  );
}

function HostBar({ children }: { children: React.ReactNode }) {
  return <div className={styles.hostBar} aria-label="Host controls">{children}</div>;
}
