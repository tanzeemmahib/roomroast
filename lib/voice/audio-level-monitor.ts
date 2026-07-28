import { updateAudioActivity, type AudioActivityState } from "./audio-activity";

export type AudioLevelSnapshot = AudioActivityState & {
  measuredAt: number;
};

export type AudioLevelMonitor = {
  stop(): void;
};

export function createAudioLevelMonitor(
  stream: MediaStream,
  onLevel: (snapshot: AudioLevelSnapshot) => void,
): AudioLevelMonitor {
  const AudioContextConstructor =
    globalThis.AudioContext ??
    (
      globalThis as typeof globalThis & {
        webkitAudioContext?: typeof AudioContext;
      }
    ).webkitAudioContext;
  if (!AudioContextConstructor || stream.getAudioTracks().length === 0) {
    return { stop() {} };
  }

  const context = new AudioContextConstructor();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let state: AudioActivityState = { smoothedLevel: 0, speaking: false };
  let stopped = false;
  let lastPublishedLevel = 0;

  void context.resume().catch(() => undefined);
  const interval = globalThis.setInterval(() => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(samples);
    let squaredTotal = 0;
    for (const sample of samples) squaredTotal += sample * sample;
    const rms = Math.sqrt(squaredTotal / samples.length);
    const next = updateAudioActivity(state, rms);
    const speakingChanged = next.speaking !== state.speaking;
    state = next;
    if (
      speakingChanged ||
      Math.abs(state.smoothedLevel - lastPublishedLevel) >= 0.025
    ) {
      lastPublishedLevel = state.smoothedLevel;
      onLevel({ ...state, measuredAt: Date.now() });
    }
  }, 125);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      globalThis.clearInterval(interval);
      source.disconnect();
      analyser.disconnect();
      void context.close().catch(() => undefined);
    },
  };
}
