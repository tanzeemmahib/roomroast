"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PageShell, FieldLabel, inputClass } from "@/components/page-shell";
import { TinyPill } from "@/components/brand";
import { Icons } from "@/components/ui/icons";
import { AVATARS } from "@/lib/quiz-data";
import {
  LANDING_DEMO_CODE,
  ensureLandingDemoRoom,
  getRoom,
  getSessionId,
  joinRoom,
  validateRoomCode,
} from "@/lib/storage";

type JoinState = "idle" | "joining" | "joined" | "error";

export default function JoinPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [avatarId, setAvatarId] = useState(AVATARS[0].id);
  const [error, setError] = useState("");
  const [state, setState] = useState<JoinState>("idle");

  useEffect(() => {
    const queryCode = new URLSearchParams(window.location.search).get("code");
    if (!queryCode) return;
    const timer = window.setTimeout(() => setCode(queryCode.toUpperCase()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const codeValidation = useMemo(() => validateRoomCode(code), [code]);
  const cleanCode = codeValidation.code;
  const codeLooksValid = codeValidation.valid;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setState("idle");

    if (codeValidation.error === "empty") {
      setError("Add the room code before entering the chaos.");
      setState("error");
      return;
    }
    if (codeValidation.error === "invalid-characters") {
      setError("Use only letters, numbers, spaces, or hyphens in the room code.");
      setState("error");
      return;
    }
    if (!codeValidation.valid) {
      setError("Use a six-character room code or RR-482 demo format.");
      setState("error");
      return;
    }
    if (!nickname.trim()) {
      setError("Pick a name before entering the chaos.");
      setState("error");
      return;
    }
    if (nickname.trim().length < 2) {
      setError("Give the room at least two characters to chant.");
      setState("error");
      return;
    }
    if (cleanCode === LANDING_DEMO_CODE) ensureLandingDemoRoom();
    if (!getRoom(cleanCode)) {
      setError("Room not found. Check the code and try again.");
      setState("error");
      return;
    }

    setState("joining");
    window.setTimeout(() => {
      const result = joinRoom(cleanCode, {
        id: getSessionId("player", cleanCode),
        nickname: nickname.trim().slice(0, 18),
        avatarId,
      });
      if (result.error) {
        setError(result.error);
        setState("error");
        return;
      }
      setState("joined");
      window.setTimeout(() => router.push(`/room/${cleanCode}`), 260);
    }, 320);
  }

  return (
    <PageShell>
      <div className="mx-auto grid max-w-5xl gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section className="animate-slide-up">
          <TinyPill color="mint">Player check-in</TinyPill>
          <h1 className="display-font mt-5 text-5xl font-black leading-none sm:text-7xl">
            ENTER THE <span className="text-teal-300">ROOM.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/60">
            Bring a code, a display name, and just enough confidence to lock your answer.
          </p>

          <form onSubmit={submit} className="mt-8 rounded-[28px] border border-white/12 bg-[#0d101a] p-5 shadow-[0_22px_70px_rgba(0,0,0,.32)] sm:p-7" noValidate>
            <div className="mb-6 rounded-[22px] border border-teal-300/18 bg-teal-300/8 p-4 text-sm leading-relaxed text-teal-50/76">
              Demo mode uses this browser for room sync. Open the invite in another tab to simulate multiplayer.
            </div>

            <label className="block">
              <FieldLabel>Room code</FieldLabel>
              <input
                autoFocus
                inputMode="text"
                maxLength={12}
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="RR-482 or ABC123"
                aria-invalid={Boolean(error && !codeLooksValid)}
                className={`${inputClass} mono-font text-center text-2xl font-black uppercase tracking-[.18em] sm:text-3xl`}
              />
              <span className="mt-2 block text-xs font-bold text-white/34">
                Accepted formats: six characters or RR-482 style.
              </span>
            </label>

            <label className="mt-6 block">
              <FieldLabel>Display name</FieldLabel>
              <input
                maxLength={18}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                placeholder="Nora, Theo, Mina..."
                className={inputClass}
              />
            </label>

            <fieldset className="mt-6">
              <legend>
                <FieldLabel>Choose your marker</FieldLabel>
              </legend>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {AVATARS.map((avatar) => (
                  <button
                    type="button"
                    key={avatar.id}
                    onClick={() => setAvatarId(avatar.id)}
                    aria-pressed={avatarId === avatar.id}
                    className={`focus-ring group relative aspect-square rounded-[18px] border text-2xl transition hover:-translate-y-1 ${
                      avatarId === avatar.id
                        ? "border-teal-200/70 bg-teal-300/14 shadow-[0_8px_24px_rgba(0,0,0,.25)]"
                        : "border-white/10 bg-white/[.035]"
                    }`}
                    title={avatar.label}
                  >
                    <span>{avatar.emoji}</span>
                    {avatarId === avatar.id && (
                      <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-teal-300 text-[10px] text-black">
                        <Icons.Check size={12} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </fieldset>

            {error && (
              <div role="alert" className="animate-shake mt-5 rounded-[18px] border border-red-300/28 bg-red-400/10 p-4 text-sm font-semibold text-red-100">
                {error}
              </div>
            )}

            {state === "joined" && (
              <div role="status" className="mt-5 rounded-[18px] border border-teal-300/28 bg-teal-300/10 p-4 text-sm font-black text-teal-100">
                Joined. Sending you to the room...
              </div>
            )}

            <button
              type="submit"
              disabled={state === "joining" || state === "joined"}
              className="glow-button focus-ring mt-7 flex min-h-16 w-full items-center justify-center gap-3 rounded-[18px] bg-gradient-to-r from-teal-300 to-cyan-300 text-lg font-black text-[#041512] shadow-[0_14px_34px_rgba(45,212,191,.14)] disabled:cursor-wait disabled:opacity-55"
            >
              {state === "joining" ? "Joining..." : state === "joined" ? "Joined" : "Join the room"}
              <Icons.ArrowRight size={19} />
            </button>
          </form>
        </section>

        <aside className="rounded-[28px] border border-white/12 bg-[#11131d] p-5 shadow-[0_22px_70px_rgba(0,0,0,.28)]">
          <p className="text-xs font-black uppercase tracking-[.18em] text-teal-200">Live room checklist</p>
          <div className="mt-5 space-y-3">
            {[
              ["Room code", cleanCode || "Waiting"],
              ["Display name", nickname.trim() || "Needed"],
              ["Avatar", AVATARS.find((avatar) => avatar.id === avatarId)?.label ?? "Selected"],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-4 rounded-[16px] border border-white/8 bg-white/[.035] px-4 py-3">
                <span className="text-xs font-black uppercase tracking-[.14em] text-white/35">{label}</span>
                <strong className="text-right text-sm text-white">{value}</strong>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-[22px] border border-orange-300/18 bg-orange-400/8 p-4">
            <strong className="block text-sm text-orange-100">Answer locked means locked.</strong>
            <p className="mt-2 text-sm leading-relaxed text-white/52">
              Once the timer starts, pick fast. Streaks pay out, but wild guesses can still become legendary.
            </p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
