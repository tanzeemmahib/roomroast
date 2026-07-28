export type AudioActivityState = {
  smoothedLevel: number;
  speaking: boolean;
};

export function updateAudioActivity(
  previous: AudioActivityState,
  rmsLevel: number,
  options: { smoothing?: number; threshold?: number; releaseThreshold?: number } = {},
): AudioActivityState {
  const smoothing = Math.min(0.98, Math.max(0, options.smoothing ?? 0.75));
  const threshold = Math.min(1, Math.max(0, options.threshold ?? 0.045));
  const releaseThreshold = Math.min(threshold, Math.max(0, options.releaseThreshold ?? threshold * 0.7));
  const boundedLevel = Math.min(1, Math.max(0, Number.isFinite(rmsLevel) ? rmsLevel : 0));
  const smoothedLevel = previous.smoothedLevel * smoothing + boundedLevel * (1 - smoothing);
  return {
    smoothedLevel,
    speaking: previous.speaking ? smoothedLevel >= releaseThreshold : smoothedLevel >= threshold,
  };
}
