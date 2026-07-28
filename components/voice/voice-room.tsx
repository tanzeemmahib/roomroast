"use client";

import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { Icons } from "@/components/ui/icons";
import { createAudioLevelMonitor, type AudioLevelMonitor } from "@/lib/voice/audio-level-monitor";
import {
  listVoiceMicrophones,
  requestVoiceMicrophone,
} from "@/lib/voice/media-devices";
import {
  DEFAULT_VOICE_PREFERENCES,
  PUSH_TO_TALK_KEYS,
  readVoicePreferences,
  type VoicePreferences,
  writeVoicePreferences,
} from "@/lib/voice/preferences";
import { shouldHandlePushToTalk } from "@/lib/voice/push-to-talk";
import { RemoteVoiceAudio } from "./remote-audio";
import { useVoiceSession } from "./use-voice-session";

function phaseLabel(phase: ReturnType<typeof useVoiceSession>["phase"]) {
  switch (phase) {
    case "loading":
      return "Checking voice";
    case "requesting-permission":
      return "Waiting for microphone";
    case "joining":
      return "Joining voice";
    case "connected":
      return "Voice connected";
    case "degraded":
      return "Voice degraded";
    case "reconnecting":
      return "Voice reconnecting";
    case "leaving":
      return "Leaving voice";
    case "failed":
      return "Voice unavailable";
    default:
      return "Voice chat";
  }
}

function qualityLabel(
  quality: "good" | "fair" | "poor" | "reconnecting" | "unknown" | undefined,
) {
  switch (quality) {
    case "good":
      return "Good";
    case "fair":
      return "Fair";
    case "poor":
      return "Poor";
    case "reconnecting":
      return "Reconnecting";
    default:
      return "Connecting";
  }
}

export function VoiceRoom({
  code,
  children,
}: {
  code: string;
  children: ReactNode;
}) {
  const voice = useVoiceSession(code);
  const {
    join,
    phase,
    self,
    setCaptureEnabled,
    switchMicrophone,
  } = voice;
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(true);
  const [pushToTalkHeld, setPushToTalkHeld] = useState(false);
  const [preferences, setPreferences] = useState<VoicePreferences>(() =>
    typeof window === "undefined"
      ? DEFAULT_VOICE_PREFERENCES
      : readVoicePreferences(window.localStorage)
  );
  const [localVolumes, setLocalVolumes] = useState<Record<string, number>>({});
  const [locallyMuted, setLocallyMuted] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState(false);
  const [testLevel, setTestLevel] = useState(0);
  const [testError, setTestError] = useState("");
  const testStreamRef = useRef<MediaStream | null>(null);
  const testMonitorRef = useRef<AudioLevelMonitor | null>(null);
  const testTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(
    null,
  );

  const savePreferences = useCallback((next: VoicePreferences) => {
    setPreferences(next);
    writeVoicePreferences(
      typeof window === "undefined" ? null : window.localStorage,
      next,
    );
  }, []);

  const stopMicrophoneTest = useCallback(() => {
    if (testTimerRef.current) {
      globalThis.clearTimeout(testTimerRef.current);
      testTimerRef.current = null;
    }
    testMonitorRef.current?.stop();
    testMonitorRef.current = null;
    testStreamRef.current?.getTracks().forEach((track) => track.stop());
    testStreamRef.current = null;
    setTesting(false);
    setTestLevel(0);
  }, []);

  useEffect(() => () => {
    if (testTimerRef.current) globalThis.clearTimeout(testTimerRef.current);
    testMonitorRef.current?.stop();
    testStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const startMicrophoneTest = useCallback(async () => {
    stopMicrophoneTest();
    setTestError("");
    if (phase === "connected") {
      setTesting(true);
      testTimerRef.current = globalThis.setTimeout(
        () => setTesting(false),
        8_000,
      );
      return;
    }
    const result = await requestVoiceMicrophone(
      preferences.microphoneDeviceId ?? undefined,
    );
    if (!result.ok) {
      setTestError(
        result.error.reason === "permission-denied"
          ? "Microphone permission was denied."
          : "That microphone could not be tested.",
      );
      return;
    }
    testStreamRef.current = result.stream;
    setTesting(true);
    testMonitorRef.current = createAudioLevelMonitor(
      result.stream,
      (snapshot) => setTestLevel(snapshot.smoothedLevel),
    );
    const microphones = await listVoiceMicrophones();
    if (
      !preferences.microphoneDeviceId &&
      microphones.length > 0
    ) {
      savePreferences({
        ...preferences,
        microphoneDeviceId: microphones[0].deviceId || null,
      });
    }
    testTimerRef.current = globalThis.setTimeout(stopMicrophoneTest, 8_000);
  }, [
    preferences,
    savePreferences,
    stopMicrophoneTest,
    phase,
  ]);

  const hostMuted = self?.hostMuted ?? false;
  const captureEnabled =
    phase === "connected" &&
    !muted &&
    !hostMuted &&
    (!preferences.pushToTalk || pushToTalkHeld);

  useEffect(() => {
    setCaptureEnabled(captureEnabled);
  }, [captureEnabled, setCaptureEnabled]);

  useEffect(() => {
    if (!preferences.pushToTalk || muted || hostMuted) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldHandlePushToTalk(event, preferences.pushToTalkKey)) return;
      event.preventDefault();
      setPushToTalkHeld(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== preferences.pushToTalkKey.code) return;
      setPushToTalkHeld(false);
    };
    const onBlur = () => setPushToTalkHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    hostMuted,
    muted,
    preferences.pushToTalk,
    preferences.pushToTalkKey,
  ]);

  const joinVoice = useCallback(async () => {
    stopMicrophoneTest();
    setMuted(true);
    await join(preferences.microphoneDeviceId ?? undefined);
  }, [join, preferences.microphoneDeviceId, stopMicrophoneTest]);

  const changeMicrophone = useCallback(async (deviceId: string) => {
    const next = { ...preferences, microphoneDeviceId: deviceId || null };
    savePreferences(next);
    if (phase === "connected") {
      await switchMicrophone(deviceId);
    }
  }, [phase, preferences, savePreferences, switchMicrophone]);

  const handlePushPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPushToTalkHeld(true);
  };
  const releasePushToTalk = () => setPushToTalkHeld(false);

  const participantCount = voice.serverState?.participants.length ?? 0;
  const isJoined = Boolean(voice.serverState?.session);
  const busy = [
    "requesting-permission",
    "joining",
    "leaving",
  ].includes(voice.phase);
  const meterLevel = testing && voice.phase === "connected"
    ? voice.localLevel
    : testLevel;

  return (
    <>
      {children}
      <aside
        className="fixed bottom-4 right-4 z-[70] flex max-h-[calc(100vh-2rem)] w-[min(23rem,calc(100vw-2rem))] flex-col items-end"
        aria-label="Room voice chat"
      >
        {open ? (
          <section className="w-full overflow-hidden rounded-3xl border border-white/15 bg-[#120d1d]/95 shadow-2xl shadow-black/50 backdrop-blur-xl">
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Icons.Volume size={18} />
                  <h2 className="font-black text-white">Room voice</h2>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white/60">
                    {participantCount}/6
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/55" aria-live="polite">
                  {phaseLabel(voice.phase)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="focus-ring grid h-10 w-10 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Collapse voice controls"
              >
                <Icons.X size={18} />
              </button>
            </header>

            <div className="max-h-[calc(100vh-8rem)] space-y-4 overflow-y-auto p-4">
              {voice.serverState?.isHost ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                  <div>
                    <p className="text-sm font-bold text-white">Voice access</p>
                    <p className="text-xs text-white/50">
                      Players choose whether to join.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void voice.setEnabled(!voice.serverState?.enabled)
                    }
                    className={`focus-ring min-h-10 rounded-xl px-3 text-xs font-black ${
                      voice.serverState.enabled
                        ? "bg-emerald-400 text-emerald-950"
                        : "bg-white/10 text-white"
                    }`}
                  >
                    {voice.serverState.enabled ? "Enabled" : "Enable"}
                  </button>
                </div>
              ) : null}

              {voice.serverState && !voice.serverState.enabled ? (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/65">
                  Voice is off for this room. The host can enable it without
                  interrupting the game.
                </div>
              ) : null}

              {voice.error ? (
                <div
                  className="rounded-2xl border border-orange-300/20 bg-orange-300/10 p-3 text-sm text-orange-100"
                  role="status"
                >
                  {voice.error}
                </div>
              ) : null}

              {voice.serverState?.enabled && !isJoined ? (
                <button
                  type="button"
                  onClick={() => void joinVoice()}
                  disabled={busy || voice.serverState.restricted}
                  className="glow-button focus-ring min-h-12 w-full rounded-2xl bg-gradient-to-r from-orange-500 to-yellow-300 px-4 font-black text-[#1b0d08] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy ? phaseLabel(voice.phase) : "Join voice"}
                </button>
              ) : null}

              {isJoined ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <span
                      className={`grid h-10 w-10 place-items-center rounded-full border ${
                        voice.localSpeaking && captureEnabled
                          ? "border-emerald-300 bg-emerald-300/20 text-emerald-200"
                          : "border-white/10 bg-white/5 text-white/55"
                      }`}
                      aria-hidden="true"
                    >
                      <Icons.Volume size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black text-white">
                        {voice.self?.nickname ?? "You"}{" "}
                        <span className="text-xs font-medium text-white/45">
                          (you)
                        </span>
                      </p>
                      <p className="text-xs text-white/50">
                        {hostMuted
                          ? "Muted by host"
                          : captureEnabled
                            ? "Microphone live"
                            : preferences.pushToTalk && !muted
                              ? `Hold ${preferences.pushToTalkKey.label} to talk`
                              : "Microphone muted"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMuted((value) => !value)}
                      disabled={hostMuted}
                      className="focus-ring grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-white disabled:opacity-40"
                      aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                      aria-pressed={muted}
                    >
                      {muted ? (
                        <Icons.VolumeOff size={17} />
                      ) : (
                        <Icons.Volume size={17} />
                      )}
                    </button>
                  </div>

                  {preferences.pushToTalk && !muted && !hostMuted ? (
                    <button
                      type="button"
                      onPointerDown={handlePushPointerDown}
                      onPointerUp={releasePushToTalk}
                      onPointerCancel={releasePushToTalk}
                      onPointerLeave={releasePushToTalk}
                      className={`focus-ring min-h-14 w-full touch-none rounded-2xl border px-4 font-black transition ${
                        pushToTalkHeld
                          ? "border-emerald-300 bg-emerald-300 text-emerald-950"
                          : "border-white/15 bg-white/5 text-white"
                      }`}
                      aria-pressed={pushToTalkHeld}
                    >
                      {pushToTalkHeld
                        ? "Talking now"
                        : `Hold to talk · ${preferences.pushToTalkKey.label}`}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void voice.leave()}
                    disabled={busy}
                    className="focus-ring min-h-11 w-full rounded-xl border border-white/10 text-sm font-bold text-white/65 hover:bg-white/5 hover:text-white disabled:opacity-45"
                  >
                    Leave voice
                  </button>
                </div>
              ) : null}

              {voice.remoteMedia.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-white/40">
                    Participants
                  </p>
                  {voice.remoteMedia.map(({ participant, stream, peer }) => {
                    const volume =
                      localVolumes[participant.voiceSessionId] ?? 1;
                    const locallySilent =
                      locallyMuted[participant.voiceSessionId] ?? false;
                    return (
                      <div
                        key={participant.voiceSessionId}
                        className={`rounded-2xl border p-3 ${
                          peer?.speaking
                            ? "border-emerald-300/50 bg-emerald-300/10"
                            : "border-white/10 bg-white/5"
                        }`}
                      >
                        {stream ? (
                          <RemoteVoiceAudio
                            stream={stream}
                            volume={volume}
                            muted={locallySilent}
                          />
                        ) : null}
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-1 h-2.5 w-2.5 rounded-full ${
                              peer?.speaking
                                ? "bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,.8)]"
                                : peer?.quality === "poor"
                                  ? "bg-orange-400"
                                  : "bg-white/25"
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-white">
                              {participant.nickname}
                              {participant.isHost ? (
                                <span className="ml-2 text-[10px] uppercase text-orange-300">
                                  Host
                                </span>
                              ) : null}
                            </p>
                            <p className="text-xs text-white/45">
                              {participant.hostMuted
                                ? "Host muted"
                                : qualityLabel(peer?.quality)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setLocallyMuted((current) => ({
                                ...current,
                                [participant.voiceSessionId]: !locallySilent,
                              }))
                            }
                            className="focus-ring grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-white/65"
                            aria-label={
                              locallySilent
                                ? `Hear ${participant.nickname}`
                                : `Mute ${participant.nickname} locally`
                            }
                          >
                            {locallySilent ? (
                              <Icons.VolumeOff size={15} />
                            ) : (
                              <Icons.Volume size={15} />
                            )}
                          </button>
                        </div>
                        <label className="mt-2 flex items-center gap-2 text-[11px] text-white/45">
                          Volume
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={volume}
                            onChange={(event) =>
                              setLocalVolumes((current) => ({
                                ...current,
                                [participant.voiceSessionId]: Number(
                                  event.target.value,
                                ),
                              }))
                            }
                            className="min-w-0 flex-1 accent-orange-400"
                            aria-label={`${participant.nickname} volume`}
                          />
                        </label>
                        {voice.serverState?.isHost &&
                        !participant.isHost ? (
                          <div className="mt-2 flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void voice.moderate(
                                  participant.playerId,
                                  participant.hostMuted ? "unmute" : "mute",
                                )
                              }
                              className="focus-ring min-h-9 flex-1 rounded-lg bg-white/10 px-2 text-[11px] font-bold text-white/65"
                            >
                              {participant.hostMuted
                                ? "Allow mic"
                                : "Host mute"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void voice.moderate(
                                  participant.playerId,
                                  "remove",
                                )
                              }
                              className="focus-ring min-h-9 flex-1 rounded-lg border border-red-300/20 px-2 text-[11px] font-bold text-red-200"
                            >
                              Remove
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <details className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <summary className="focus-ring cursor-pointer text-sm font-bold text-white/70">
                  Microphone & push-to-talk
                </summary>
                <div className="mt-3 space-y-3">
                  <label className="block text-xs font-bold text-white/55">
                    Microphone
                    <select
                      value={preferences.microphoneDeviceId ?? ""}
                      onChange={(event) =>
                        void changeMicrophone(event.target.value)
                      }
                      className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-[#1c1529] px-3 text-sm text-white"
                    >
                      <option value="">System default</option>
                      {voice.devices.map((device, index) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label || `Microphone ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-white/65">
                        Push-to-talk
                      </p>
                      <p className="text-[11px] text-white/40">
                        Keyboard and touch controls
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        savePreferences({
                          ...preferences,
                          pushToTalk: !preferences.pushToTalk,
                        })
                      }
                      className={`focus-ring min-h-10 rounded-xl px-3 text-xs font-black ${
                        preferences.pushToTalk
                          ? "bg-emerald-300 text-emerald-950"
                          : "bg-white/10 text-white"
                      }`}
                      aria-pressed={preferences.pushToTalk}
                    >
                      {preferences.pushToTalk ? "On" : "Off"}
                    </button>
                  </div>
                  {preferences.pushToTalk ? (
                    <label className="block text-xs font-bold text-white/55">
                      Keyboard key
                      <select
                        value={preferences.pushToTalkKey.code}
                        onChange={(event) => {
                          const key = PUSH_TO_TALK_KEYS.find(
                            (candidate) =>
                              candidate.code === event.target.value,
                          );
                          if (key) {
                            savePreferences({
                              ...preferences,
                              pushToTalkKey: key,
                            });
                          }
                        }}
                        className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-[#1c1529] px-3 text-sm text-white"
                      >
                        {PUSH_TO_TALK_KEYS.map((key) => (
                          <option key={key.code} value={key.code}>
                            {key.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      testing
                        ? stopMicrophoneTest()
                        : void startMicrophoneTest()
                    }
                    className="focus-ring min-h-11 w-full rounded-xl bg-white/10 text-sm font-bold text-white"
                  >
                    {testing ? "Stop microphone test" : "Test microphone"}
                  </button>
                  {testing ? (
                    <div
                      className="h-2 overflow-hidden rounded-full bg-white/10"
                      role="meter"
                      aria-label="Microphone input level"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(meterLevel * 100)}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-yellow-300 transition-[width]"
                        style={{
                          width: `${Math.min(100, Math.max(2, meterLevel * 400))}%`,
                        }}
                      />
                    </div>
                  ) : null}
                  {testError ? (
                    <p className="text-xs text-orange-200" role="status">
                      {testError}
                    </p>
                  ) : null}
                </div>
              </details>

              <p className="text-[11px] leading-relaxed text-white/35">
                Audio travels directly between room members and is never
                recorded. Voice is optional; gameplay continues if it fails.
              </p>
            </div>
          </section>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="glow-button focus-ring flex min-h-12 items-center gap-2 rounded-full border border-white/15 bg-[#171021]/95 px-4 font-black text-white shadow-xl shadow-black/40 backdrop-blur-xl"
            aria-label={`Open voice controls. ${phaseLabel(voice.phase)}`}
          >
            {muted || !isJoined ? (
              <Icons.VolumeOff size={17} />
            ) : (
              <Icons.Volume size={17} />
            )}
            <span>Voice</span>
            {participantCount > 0 ? (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs">
                {participantCount}
              </span>
            ) : null}
            {voice.phase === "degraded" ||
            voice.phase === "reconnecting" ||
            voice.phase === "failed" ? (
              <span
                className="h-2 w-2 rounded-full bg-orange-400"
                aria-hidden="true"
              />
            ) : null}
          </button>
        )}
      </aside>
    </>
  );
}
