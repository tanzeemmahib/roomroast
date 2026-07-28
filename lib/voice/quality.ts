export type VoiceQuality = "good" | "fair" | "poor" | "reconnecting" | "unknown";

export type VoiceQualitySample = {
  roundTripTimeMs: number | null;
  jitterMs: number | null;
  packetLossPercent: number | null;
  candidatePairConnected: boolean;
};

export function classifyVoiceQuality(
  sample: VoiceQualitySample,
  reconnecting = false,
): VoiceQuality {
  if (reconnecting || !sample.candidatePairConnected) return "reconnecting";
  const values = [sample.roundTripTimeMs, sample.jitterMs, sample.packetLossPercent];
  if (values.every((value) => value === null)) return "unknown";
  if (
    (sample.roundTripTimeMs ?? 0) > 400 ||
    (sample.jitterMs ?? 0) > 60 ||
    (sample.packetLossPercent ?? 0) > 8
  ) return "poor";
  if (
    (sample.roundTripTimeMs ?? 0) > 180 ||
    (sample.jitterMs ?? 0) > 30 ||
    (sample.packetLossPercent ?? 0) > 3
  ) return "fair";
  return "good";
}
