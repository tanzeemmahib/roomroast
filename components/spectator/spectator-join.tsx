"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";

import { PageShell, FieldLabel, inputClass } from "@/components/page-shell";
import { Icons } from "@/components/ui/icons";
import { useAuth } from "@/hooks/useAuth";
import { spectatorFailureCategory } from "@/lib/analytics/categories";
import { recordBrowserTelemetry } from "@/lib/analytics/browser-telemetry";
import {
  normalizeProductionRoomCode,
  PRODUCTION_ROOM_CODE_PATTERN,
} from "@/lib/multiplayer/lifecycle-validation";
import { browserSpectatorClient } from "@/lib/spectator/browser-client";
import {
  spectatorErrorMessage,
  type SpectatorClientError,
} from "@/lib/spectator/client";

export function SpectatorJoin() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, mode } = useAuth();
  const [roomCode, setRoomCode] = useState(() =>
    normalizeProductionRoomCode(searchParams.get("code") ?? "")
  );
  const [displayNameOverride, setDisplayNameOverride] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<SpectatorClientError | null>(null);

  const displayName = displayNameOverride ?? user?.name.slice(0, 18) ?? "";

  const normalizedCode = useMemo(
    () => normalizeProductionRoomCode(roomCode),
    [roomCode],
  );
  const valid = (
    PRODUCTION_ROOM_CODE_PATTERN.test(normalizedCode) &&
    displayName.trim().length >= 2 &&
    displayName.trim().length <= 18
  );

  async function join(event: FormEvent) {
    event.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await browserSpectatorClient.join({
      roomCode: normalizedCode,
      clientSessionId: crypto.randomUUID(),
      displayName,
    });
    if (result.ok) {
      router.push(`/spectate/${normalizedCode}`);
      return;
    }
    void recordBrowserTelemetry({
      eventType: "spectator.join.failed",
      category: spectatorFailureCategory(result.error.code),
      roomCode: normalizedCode,
    });
    setError(result.error);
    setSubmitting(false);
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-xl pt-12 sm:pt-20">
        <div className="text-center">
          <span className="rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-xs font-black uppercase tracking-[.16em] text-violet-200">
            Read-only gallery
          </span>
          <h1 className="display-font mt-5 text-5xl font-black sm:text-6xl">
            WATCH THE ROAST.
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-white/55">
            Follow the live question, public reveal, scores, and match activity
            without joining as a player.
          </p>
        </div>

        <form
          onSubmit={join}
          className="glass mt-9 rounded-[2rem] p-6 sm:p-8"
        >
          <label>
            <FieldLabel>Room code</FieldLabel>
            <input
              className={inputClass}
              value={roomCode}
              onChange={(event) => {
                setRoomCode(event.target.value.toUpperCase());
                setError(null);
              }}
              placeholder="ABC234"
              autoComplete="off"
              maxLength={8}
              aria-describedby="spectator-code-help"
            />
          </label>
          <p id="spectator-code-help" className="mt-2 text-xs text-white/35">
            Spectating opens after the host starts a production multiplayer
            room.
          </p>

          <label className="mt-6 block">
            <FieldLabel>Spectator name</FieldLabel>
            <input
              className={inputClass}
              value={displayName}
              onChange={(event) => {
                setDisplayNameOverride(event.target.value);
                setError(null);
              }}
              placeholder="Your display name"
              autoComplete="nickname"
              maxLength={18}
            />
          </label>

          {error ? (
            <p
              role="alert"
              className="mt-5 rounded-2xl border border-red-300/20 bg-red-400/10 p-4 text-sm text-red-100"
            >
              {spectatorErrorMessage(error)}
            </p>
          ) : null}

          {!authLoading && (!user || mode !== "supabase") ? (
            <div className="mt-5 rounded-2xl border border-orange-300/20 bg-orange-400/10 p-4 text-sm text-orange-100">
              Production spectator rooms require a verified Supabase account.{" "}
              <Link
                href={`/login?next=${encodeURIComponent(`/spectate?code=${normalizedCode}`)}`}
                className="font-black underline"
              >
                Sign in
              </Link>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={
              authLoading ||
              !user ||
              mode !== "supabase" ||
              !valid ||
              submitting
            }
            className="glow-button focus-ring mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-400 to-orange-300 px-6 font-black text-[#160c1c] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? (
              <>
                <Icons.Loader className="animate-spin" size={18} /> Joining
                gallery...
              </>
            ) : (
              <>
                <Icons.Eye size={19} /> Spectate live
              </>
            )}
          </button>
        </form>
      </div>
    </PageShell>
  );
}
