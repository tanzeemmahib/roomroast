import type { VoiceQualitySample } from "./quality";

type StatsRecord = Record<string, unknown>;

function boundedMetric(value: unknown, multiplier = 1) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value * multiplier
    : null;
}

export function voiceQualitySampleFromStats(
  records: readonly StatsRecord[],
): VoiceQualitySample {
  const selectedPair = records.find(
    (record) =>
      record.type === "candidate-pair" &&
      record.state === "succeeded" &&
      (record.nominated === true || record.selected === true),
  );
  const inbound = records.find(
    (record) => record.type === "inbound-rtp" && record.kind === "audio",
  );
  const remoteInbound = records.find(
    (record) =>
      record.type === "remote-inbound-rtp" && record.kind === "audio",
  );
  const received = boundedMetric(inbound?.packetsReceived) ?? 0;
  const lost = boundedMetric(inbound?.packetsLost) ?? 0;
  const total = received + lost;

  return {
    roundTripTimeMs:
      boundedMetric(selectedPair?.currentRoundTripTime, 1_000) ??
      boundedMetric(remoteInbound?.roundTripTime, 1_000),
    jitterMs: boundedMetric(inbound?.jitter, 1_000),
    packetLossPercent: total > 0 ? (lost / total) * 100 : null,
    candidatePairConnected: Boolean(selectedPair),
  };
}
