"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TinyPill } from "@/components/brand";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import {
  joinFailureCategory,
  reconnectFailureCategory,
} from "@/lib/analytics/categories";
import { recordBrowserTelemetry } from "@/lib/analytics/browser-telemetry";
import {
  normalizeProductionRoomCode,
  PRODUCTION_ROOM_CODE_PATTERN,
} from "@/lib/multiplayer/lifecycle-validation";
import { multiplayerRoomClient } from "@/lib/multiplayer/browser-room-client";
import { multiplayerErrorMessage } from "@/lib/multiplayer/room-client";
import {
  clearMultiplayerReconnectHint,
  createMultiplayerClientSessionId,
  getBrowserReconnectStorage,
  readMultiplayerReconnectHint,
  writeMultiplayerReconnectHint,
} from "@/lib/multiplayer/reconnect-storage";
import { createSubmissionGate } from "@/lib/multiplayer/submission-gate";
import { AVATARS } from "@/lib/quiz-data";
import {
  LANDING_DEMO_CODE,
  ensureLandingDemoRoom,
  getSessionId,
  joinRoom,
  validateRoomCode,
} from "@/lib/storage";
import styles from "./join.module.css";

type JoinState = "idle" | "joining" | "joined" | "error";
type ErrorField = "code" | "nickname" | "room" | null;

function displayRoomCode(code: string) {
  return /^RR\d{3}$/.test(code) ? `RR-${code.slice(2)}` : code;
}

export default function JoinPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const navigationTimerRef = useRef<number | null>(null);
  const [code, setCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [avatarId, setAvatarId] = useState(AVATARS[0].id);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<ErrorField>(null);
  const [state, setState] = useState<JoinState>("idle");
  const submitGate = useRef(createSubmissionGate()).current;
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const queryCode = new URLSearchParams(window.location.search).get("code");
    if (!queryCode) {
      return () => {
        mounted.current = false;
      };
    }
    const timer = window.setTimeout(() => setCode(queryCode.toUpperCase()), 0);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => () => {
    if (navigationTimerRef.current) window.clearTimeout(navigationTimerRef.current);
  }, []);

  const codeValidation = useMemo(() => validateRoomCode(code), [code]);
  const cleanCode = codeValidation.code;
  const codeLooksValid = codeValidation.valid;
  const selectedAvatar = AVATARS.find((avatar) => avatar.id === avatarId) ?? AVATARS[0];

  function clearError() {
    if (state === "error") setState("idle");
    setError("");
    setErrorField(null);
  }

  function setJoinError(message: string, field: ErrorField) {
    setError(message);
    setErrorField(field);
    setState("error");
    window.requestAnimationFrame(() => {
      if (field === "nickname") nameInputRef.current?.focus();
      if (field === "code" || field === "room") codeInputRef.current?.focus();
    });
  }

  function validateCodeStep() {
    clearError();
    if (codeValidation.error === "empty") {
      setJoinError("Enter the room code from your host.", "code");
      return false;
    }
    if (codeValidation.error === "invalid-characters") {
      setJoinError("Use only letters, numbers, spaces, or hyphens in the room code.", "code");
      return false;
    }
    if (!codeValidation.valid) {
      setJoinError("Use a six-character room code or the RR-482 demo format.", "code");
      return false;
    }
    setCode(displayRoomCode(cleanCode));
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
    return true;
  }

  async function pasteCode() {
    clearError();
    try {
      if (!navigator.clipboard?.readText) throw new Error("Clipboard API unavailable");
      const pasted = await navigator.clipboard.readText();
      if (!pasted.trim()) {
        setJoinError("Your clipboard is empty. Copy the room code, then try again.", "code");
        return;
      }
      setCode(pasted.trim().toUpperCase());
      window.requestAnimationFrame(() => codeInputRef.current?.focus());
    } catch {
      setJoinError("Clipboard access is unavailable. Paste the code into the field with Ctrl+V or Cmd+V.", "code");
    }
  }

  function useDemoCode() {
    ensureLandingDemoRoom();
    setCode("RR-482");
    clearError();
    window.requestAnimationFrame(() => nameInputRef.current?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    clearError();

    if (!validateCodeStep()) return;
    if (!nickname.trim()) {
      setJoinError("Pick a display name before entering the room.", "nickname");
      return;
    }
    if (nickname.trim().length < 2) {
      setJoinError("Your display name needs at least two characters.", "nickname");
      return;
    }

    await submitGate.run(async () => {
      setState("joining");

      if (cleanCode === LANDING_DEMO_CODE) {
        if (!ensureLandingDemoRoom()) {
          setJoinError("The local demo room could not be opened in this browser.", "room");
          return;
        }
        const result = joinRoom(cleanCode, {
          id: getSessionId("player", cleanCode),
          nickname: nickname.trim().slice(0, 18),
          avatarId,
        });
        if (result.error) {
          setJoinError(result.error, "room");
          return;
        }
        setState("joined");
        navigationTimerRef.current = window.setTimeout(() => router.push(`/room/${cleanCode}?demo=1`), 260);
        return;
      }

      const productionCode = normalizeProductionRoomCode(cleanCode);
      if (!PRODUCTION_ROOM_CODE_PATTERN.test(productionCode)) {
        setJoinError("That code is not a valid real multiplayer room code.", "code");
        return;
      }
      if (authLoading || !user || user.provider !== "supabase") {
        setJoinError("Sign in with your RoomRoast account to join a real multiplayer room.", "room");
        return;
      }

      const reconnectStorage = getBrowserReconnectStorage();
      const existingHint = readMultiplayerReconnectHint(productionCode, reconnectStorage);
      let clientSessionId = existingHint?.clientSessionId ?? createMultiplayerClientSessionId();

      if (existingHint) {
        const reconnect = await multiplayerRoomClient.reconnectPlayer({
          roomCode: productionCode,
          clientSessionId,
        });
        if (!mounted.current) return;
        if (!reconnect.ok) {
          void recordBrowserTelemetry({
            eventType: "reconnect.failed",
            category: reconnectFailureCategory(reconnect.error.code),
            roomCode: productionCode,
          });
          setJoinError(multiplayerErrorMessage(reconnect.error), "room");
          return;
        }
        if (reconnect.data?.actor.playerId) {
          writeMultiplayerReconnectHint({
            roomCode: reconnect.data.room.code,
            clientSessionId: reconnect.data.actor.clientSessionId,
          }, reconnectStorage);
          setState("joined");
          navigationTimerRef.current = window.setTimeout(
            () => router.push(`/room/${reconnect.data!.room.code}`),
            260,
          );
          return;
        }
        clearMultiplayerReconnectHint(productionCode, reconnectStorage);
        clientSessionId = createMultiplayerClientSessionId();
      }

      const lookup = await multiplayerRoomClient.lookupRoom(productionCode);
      if (!mounted.current) return;
      if (!lookup.ok) {
        void recordBrowserTelemetry({
          eventType: "join.failed",
          category: joinFailureCategory(lookup.error.code),
          roomCode: productionCode,
        });
        setJoinError(multiplayerErrorMessage(lookup.error), "room");
        return;
      }
      if (!lookup.data) {
        void recordBrowserTelemetry({
          eventType: "join.failed",
          category: "not_found",
          roomCode: productionCode,
        });
        setJoinError("Room not found. Check the code and try again.", "room");
        return;
      }
      if (!lookup.data.joinable) {
        void recordBrowserTelemetry({
          eventType: "join.failed",
          category: lookup.data.joinStatus === "full"
            ? "full"
            : lookup.data.joinStatus === "started"
              ? "started"
              : "closed",
          roomCode: productionCode,
        });
        setJoinError(
          lookup.data.joinStatus === "full"
            ? "That room is already full."
            : lookup.data.joinStatus === "started"
              ? "That room has already started."
              : "That room is closed.",
          "room",
        );
        return;
      }

      const joined = await multiplayerRoomClient.joinRoom({
        roomCode: lookup.data.code,
        clientSessionId,
        displayName: nickname.trim().slice(0, 18),
        avatarId,
      });
      if (!mounted.current) return;
      if (!joined.ok) {
        void recordBrowserTelemetry({
          eventType: "join.failed",
          category: joinFailureCategory(joined.error.code),
          roomCode: productionCode,
        });
        setJoinError(multiplayerErrorMessage(joined.error), "room");
        return;
      }
      if (!joined.data.actor.playerId) {
        void recordBrowserTelemetry({
          eventType: "join.failed",
          category: "unknown",
          roomCode: productionCode,
        });
        setJoinError("The room joined, but your participant identity could not be verified.", "room");
        return;
      }

      writeMultiplayerReconnectHint({
        roomCode: joined.data.room.code,
        clientSessionId: joined.data.actor.clientSessionId,
      }, reconnectStorage);
      setState("joined");
      navigationTimerRef.current = window.setTimeout(
        () => router.push(`/room/${joined.data.room.code}`),
        260,
      );
    });
  }

  const status = codeStatus(codeValidation.error, cleanCode, codeLooksValid);

  return (
    <PageShell>
      <div className={styles.layout}>
        <section className={styles.main} aria-label="Player check-in">
          <header className={styles.hero}>
            <TinyPill color="mint">Player check-in</TinyPill>
            <h1>One code. <span>You’re in.</span></h1>
            <p>Start with the invite code. We’ll ask for your player marker only when the destination is ready.</p>
          </header>

          <form onSubmit={submit} className={styles.joinCard} noValidate>
            <section className={styles.codeStep} aria-labelledby="join-code-title">
              <div className={styles.stepHeader}>
                <span className={styles.stepNumber}>01</span>
                <div><h2 id="join-code-title">Enter room code</h2><p>Spaces and hyphens are normalized safely.</p></div>
              </div>

              <label htmlFor="room-code" className={styles.label}>Room code</label>
              <div className={styles.codeField}>
                <Icons.Key size={21} aria-hidden="true" />
                <input
                  ref={codeInputRef}
                  id="room-code"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="text"
                  maxLength={12}
                  value={code}
                  onChange={(event) => { setCode(event.target.value.toUpperCase()); clearError(); }}
                  onBlur={() => { if (codeLooksValid) setCode(displayRoomCode(cleanCode)); }}
                  onPaste={() => clearError()}
                  placeholder="RR-482 or ABC123"
                  aria-invalid={errorField === "code" || errorField === "room"}
                  aria-describedby="room-code-help room-code-status"
                />
                <button type="button" onClick={pasteCode} className={styles.pasteButton} aria-label="Paste room code from clipboard">
                  <Icons.Copy size={17} /> <span>Paste</span>
                </button>
              </div>
              <p id="room-code-help" className={styles.fieldHelp}>Accepted: six letters or numbers, plus the RR-482 demo format.</p>
              <div id="room-code-status" className={`${styles.codeStatus} ${codeLooksValid ? styles.statusReady : ""}`} role="status">
                {codeLooksValid ? <Icons.BadgeCheck size={17} /> : status.kind === "error" ? <Icons.AlertCircle size={17} /> : <Icons.Clock size={17} />}
                <span>{status.message}</span>
              </div>

              {!codeLooksValid && (
                <button type="button" onClick={validateCodeStep} className={styles.codeContinue}>
                  Continue with code <Icons.ArrowRight size={17} />
                </button>
              )}
            </section>

            {codeLooksValid && (
              <section className={styles.identityStep} aria-labelledby="join-identity-title">
                <div className={styles.divider}><span>Code ready</span></div>
                <div className={styles.stepHeader}>
                  <span className={styles.stepNumber}>02</span>
                  <div><h2 id="join-identity-title">Choose your player marker</h2><p>This name and avatar appear on the live scoreboard.</p></div>
                </div>

                <label htmlFor="display-name" className={styles.label}>Display name</label>
                <div className={styles.nameField}>
                  <Icons.User size={20} aria-hidden="true" />
                  <input
                    ref={nameInputRef}
                    id="display-name"
                    maxLength={18}
                    autoComplete="nickname"
                    value={nickname}
                    onChange={(event) => { setNickname(event.target.value); clearError(); }}
                    placeholder="Nora, Theo, Mina…"
                    aria-invalid={errorField === "nickname"}
                    aria-describedby="display-name-help"
                  />
                </div>
                <p id="display-name-help" className={styles.fieldHelp}>2–18 characters. Use the name your friends know.</p>

                <fieldset className={styles.avatarFieldset}>
                  <legend>Avatar marker</legend>
                  <div className={styles.avatarGrid}>
                    {AVATARS.map((avatar) => {
                      const active = avatarId === avatar.id;
                      return (
                        <button
                          type="button"
                          key={avatar.id}
                          onClick={() => setAvatarId(avatar.id)}
                          aria-pressed={active}
                          aria-label={`${avatar.label}${active ? ", selected" : ""}`}
                          className={active ? styles.avatarActive : ""}
                        >
                          <span aria-hidden="true">{avatar.emoji}</span>
                          <small>{avatar.label}</small>
                          {active && <i aria-hidden="true"><Icons.Check size={12} /></i>}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </section>
            )}

            {error && (
              <div role="alert" className={styles.errorPanel}>
                <Icons.AlertCircle size={21} aria-hidden="true" />
                <div><strong>We couldn’t join that room.</strong><p>{error}</p></div>
                <div className={styles.recoveryActions}>
                  <button type="button" onClick={useDemoCode}><Icons.Play size={15} /> Use demo RR-482</button>
                  <Link href="/host"><Icons.Monitor size={15} /> Host instead</Link>
                </div>
              </div>
            )}

            {codeLooksValid && (
              <div className={styles.submitArea}>
                <div className={styles.readySummary}>
                  <span className={styles.avatarPreview} aria-hidden="true">{selectedAvatar.emoji}</span>
                  <span><small>Joining as</small><strong>{nickname.trim() || "Add your name"}</strong></span>
                </div>
                <button type="submit" disabled={state === "joining" || state === "joined"} className={styles.joinButton}>
                  {state === "joining" ? <><Icons.Loader className={styles.spinner} size={19} /> Joining room</> : state === "joined" ? <><Icons.Check size={19} /> Joined</> : <>Join the room <Icons.ArrowRight size={19} /></>}
                </button>
                <p className={styles.demoDisclosure}>RR-482 is a same-browser demo with labelled bots. Production codes use the signed-in secure lobby.</p>
              </div>
            )}

            {state === "joined" && <div role="status" className={styles.joinedStatus}><Icons.BadgeCheck size={18} /> Joined. Opening the room…</div>}
          </form>
        </section>

        <aside className={styles.sideCard} aria-labelledby="join-side-title">
          <div className={styles.sideIcon}><Icons.Users size={22} /></div>
          <span>Need a different route?</span>
          <h2 id="join-side-title">Start your own room.</h2>
          <p>No invite code? Pick a quiz, tune the rules, and share a new lobby with the group.</p>
          <Link href="/host" className={styles.hostLink}>Host a game instead <Icons.ArrowRight size={17} /></Link>
          <div className={styles.sideChecklist}>
            <div><Icons.Check size={16} /><span><strong>Code first</strong><small>Demo or signed-in live room</small></span></div>
            <div><Icons.Shield size={16} /><span><strong>Roast Guard</strong><small>Host-controlled safety</small></span></div>
            <div><Icons.Wifi size={16} /><span><strong>Live lobby</strong><small>Server-backed production sync</small></span></div>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}

function codeStatus(error: "empty" | "invalid-characters" | "invalid-length" | null, cleanCode: string, valid: boolean) {
  if (valid) return { kind: "ready", message: `Code ready: ${displayRoomCode(cleanCode)}` };
  if (error === "invalid-characters") return { kind: "error", message: "Unsupported character detected. Use letters, numbers, spaces, or hyphens." };
  if (error === "invalid-length") return { kind: "progress", message: `${Math.min(cleanCode.length, 6)} of 6 characters entered.` };
  return { kind: "progress", message: "Waiting for a room code." };
}
