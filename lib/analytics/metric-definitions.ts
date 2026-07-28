export const ANALYTICS_METRIC_DEFINITIONS = {
  gamesCreated:
    "Distinct production rooms whose server-created timestamp falls inside the selected UTC range.",
  gamesCompleted:
    "Distinct matches with a canonical game.completed event inside the selected UTC range.",
  completionRate:
    "Canonical completed matches divided by canonical started matches in the selected range. Cohorts are event-time based, not room-creation based.",
  averagePlayersPerGame:
    "Mean eligible non-bot player count in the first authoritative round of matches started in the range.",
  averageRoundsCompleted:
    "Mean canonical round.completed count among matches completed in the range.",
  medianAnswerTime:
    "Discrete median of trusted server responseMs values on accepted-answer events in the range.",
  reconnectionSuccessRate:
    "Canonical reconnect successes divided by canonical successes plus bounded authenticated reconnect-failure telemetry.",
  voiceJoinSuccessRate:
    "Canonical voice.joined events divided by canonical voice.join.requested events in the range.",
  spectatorConversion:
    "Canonical spectator joins are reported as usage. No conversion percentage is claimed until a defensible invitation denominator exists.",
  replayUsage:
    "Authenticated replay-open telemetry. Anonymous public-share opens are intentionally excluded.",
  returningPlayerRate:
    "Authenticated players joining in the range who also joined a different match during the preceding rolling 30 days, divided by authenticated players joining in the range.",
} as const;

export function percent(numerator: number, denominator: number) {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator < 0 ||
    denominator <= 0
  ) return 0;
  return Math.round((numerator / denominator) * 10_000) / 100;
}

export function dateRangeIsValid(from: Date, to: Date, now: Date) {
  const duration = to.getTime() - from.getTime();
  return (
    Number.isFinite(from.getTime()) &&
    Number.isFinite(to.getTime()) &&
    duration > 0 &&
    duration <= 366 * 24 * 60 * 60 * 1000 &&
    to.getTime() <= now.getTime() + 5 * 60 * 1000
  );
}
