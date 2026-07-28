import type { ReplayEvent } from "./contracts";

export type ReplayPlayer = {
  id: string;
  displayName: string;
  avatarId: string;
  connected: boolean;
  left: boolean;
  score: number;
  correctCount: number;
  totalResponseMs: number;
};

export type ReplayAnswer = {
  playerId: string;
  choiceIndex: number;
  responseMs: number;
  acceptedAt: string;
  correct: boolean | null;
  pointsAwarded: number | null;
};

export type ReplayReaction = {
  eventId: string;
  playerId: string;
  reactionId: string;
  serverTimestamp: string;
};

export type ReplayMarker = {
  eventId: string;
  eventType: ReplayEvent["eventType"];
  actorId: string | null;
  serverTimestamp: string;
};

export type ReplayRound = {
  id: string;
  questionIndex: number;
  prompt: string | null;
  choices: string[];
  startedAt: string;
  answerDeadline: string;
  correctAnswerIndex: number | null;
  answers: ReplayAnswer[];
  resolvedAt: string | null;
};

export type ReplayState = {
  replayId: string;
  quizTitle: string;
  phase: "lobby" | "question" | "reveal" | "completed";
  totalQuestions: number;
  players: ReplayPlayer[];
  currentRound: ReplayRound | null;
  reactions: ReplayReaction[];
  markers: ReplayMarker[];
  leaderboard: string[];
  lastSequence: number;
};

export class ReplayReducerError extends Error {
  readonly code:
    | "REPLAY_SEQUENCE_INVALID"
    | "REPLAY_ID_MISMATCH"
    | "REPLAY_EVENT_ORDER_INVALID"
    | "REPLAY_EVENT_METADATA_INVALID";

  constructor(code: ReplayReducerError["code"]) {
    super(code);
    this.name = "ReplayReducerError";
    this.code = code;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, maximum: number) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximum
    ? value
    : null;
}

function integer(value: unknown, minimum = 0, maximum = 10_000_000) {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
    ? value
    : null;
}

function metadataError(): never {
  throw new ReplayReducerError("REPLAY_EVENT_METADATA_INVALID");
}

function orderingError(): never {
  throw new ReplayReducerError("REPLAY_EVENT_ORDER_INVALID");
}

function findPlayer(state: ReplayState, playerId: string) {
  const index = state.players.findIndex((player) => player.id === playerId);
  if (index < 0) orderingError();
  return index;
}

function updatePlayer(
  state: ReplayState,
  playerId: string,
  update: (player: ReplayPlayer) => ReplayPlayer,
) {
  const index = findPlayer(state, playerId);
  const players = [...state.players];
  players[index] = update(players[index]!);
  return players;
}

export function initialReplayState(
  replayId: string,
  quizTitle: string,
): ReplayState {
  return {
    replayId,
    quizTitle,
    phase: "lobby",
    totalQuestions: 0,
    players: [],
    currentRound: null,
    reactions: [],
    markers: [],
    leaderboard: [],
    lastSequence: 0,
  };
}

function marker(state: ReplayState, event: ReplayEvent) {
  return [
    ...state.markers,
    {
      eventId: event.eventId,
      eventType: event.eventType,
      actorId: event.actorId,
      serverTimestamp: event.serverTimestamp,
    },
  ].slice(-500);
}

export function applyReplayEvent(
  state: ReplayState,
  event: ReplayEvent,
): ReplayState {
  if (event.replayId !== state.replayId) {
    throw new ReplayReducerError("REPLAY_ID_MISMATCH");
  }
  if (event.serverSequence !== state.lastSequence + 1) {
    throw new ReplayReducerError("REPLAY_SEQUENCE_INVALID");
  }
  if (event.serverSequence === 1 && event.eventType !== "room.created") {
    orderingError();
  }

  let next: ReplayState = { ...state, lastSequence: event.serverSequence };
  const meta = record(event.metadata);
  if (!meta) metadataError();

  switch (event.eventType) {
    case "room.created": {
      if (state.lastSequence !== 0 || state.players.length > 0) orderingError();
      const title = text(meta.quizTitle, 120);
      if (!title) metadataError();
      next = { ...next, quizTitle: title };
      break;
    }
    case "player.joined": {
      const playerId = text(meta.playerId, 64);
      const displayName = text(meta.displayName, 18);
      const avatarId = text(meta.avatarId, 40);
      if (
        !playerId ||
        !displayName ||
        !avatarId ||
        event.actorId !== playerId ||
        state.players.some((player) => player.id === playerId)
      ) metadataError();
      next = {
        ...next,
        players: [...state.players, {
          id: playerId,
          displayName,
          avatarId,
          connected: true,
          left: false,
          score: 0,
          correctCount: 0,
          totalResponseMs: 0,
        }],
      };
      break;
    }
    case "player.reconnected":
    case "player.disconnected":
    case "player.left":
    case "player.removed": {
      const playerId = event.actorId ?? text(meta.playerId, 64);
      if (!playerId) metadataError();
      next = {
        ...next,
        players: updatePlayer(state, playerId, (player) => ({
          ...player,
          connected: event.eventType === "player.reconnected",
          left:
            event.eventType === "player.left" ||
            event.eventType === "player.removed",
        })),
        markers: marker(state, event),
      };
      break;
    }
    case "game.started": {
      const totalQuestions = integer(meta.totalQuestions, 1, 100);
      if (state.phase !== "lobby" || totalQuestions === null) orderingError();
      next = { ...next, totalQuestions };
      break;
    }
    case "round.started": {
      const questionIndex = integer(meta.questionIndex, 0, 99);
      const startedAt = text(meta.questionStartedAt, 40);
      const deadline = text(meta.answerDeadline, 40);
      if (
        !event.roundId ||
        questionIndex === null ||
        !startedAt ||
        !deadline ||
        (state.phase !== "lobby" && state.phase !== "reveal") ||
        (
          state.currentRound &&
          questionIndex !== state.currentRound.questionIndex + 1
        )
      ) orderingError();
      next = {
        ...next,
        phase: "question",
        currentRound: {
          id: event.roundId,
          questionIndex,
          prompt: null,
          choices: [],
          startedAt,
          answerDeadline: deadline,
          correctAnswerIndex: null,
          answers: [],
          resolvedAt: null,
        },
        reactions: [],
      };
      break;
    }
    case "question.presented": {
      const questionIndex = integer(meta.questionIndex, 0, 99);
      const prompt = text(meta.prompt, 1_000);
      const choices = Array.isArray(meta.choices) &&
        meta.choices.length >= 2 &&
        meta.choices.length <= 6 &&
        meta.choices.every((choice) => text(choice, 300))
        ? meta.choices as string[]
        : null;
      if (
        state.phase !== "question" ||
        !state.currentRound ||
        state.currentRound.id !== event.roundId ||
        state.currentRound.questionIndex !== questionIndex ||
        state.currentRound.prompt !== null ||
        !prompt ||
        !choices
      ) orderingError();
      next = {
        ...next,
        currentRound: { ...state.currentRound, prompt, choices: [...choices] },
      };
      break;
    }
    case "answer.accepted": {
      const choiceIndex = integer(meta.choiceIndex, 0, 5);
      const responseMs = integer(meta.responseMs, 0, 3_600_000);
      const answeredAt = text(meta.answeredAt, 40);
      if (
        state.phase !== "question" ||
        !state.currentRound ||
        state.currentRound.id !== event.roundId ||
        !event.actorId ||
        choiceIndex === null ||
        responseMs === null ||
        !answeredAt ||
        !state.currentRound.prompt ||
        choiceIndex >= state.currentRound.choices.length ||
        state.currentRound.answers.some(
          (answer) => answer.playerId === event.actorId,
        )
      ) orderingError();
      findPlayer(state, event.actorId);
      next = {
        ...next,
        currentRound: {
          ...state.currentRound,
          answers: [...state.currentRound.answers, {
            playerId: event.actorId,
            choiceIndex,
            responseMs,
            acceptedAt: answeredAt,
            correct: null,
            pointsAwarded: null,
          }],
        },
      };
      break;
    }
    case "score.changed":
      // Scores are applied from the canonical round result so playback does not
      // visually reveal correctness before the reveal transition.
      if (!event.actorId) metadataError();
      findPlayer(state, event.actorId);
      break;
    case "round.completed": {
      const questionIndex = integer(meta.questionIndex, 0, 99);
      const correctAnswerIndex = integer(meta.correctAnswerIndex, 0, 5);
      const resolvedAt = text(meta.resolvedAt, 40);
      if (
        state.phase !== "question" ||
        !state.currentRound ||
        state.currentRound.id !== event.roundId ||
        state.currentRound.questionIndex !== questionIndex ||
        correctAnswerIndex === null ||
        correctAnswerIndex >= state.currentRound.choices.length ||
        !resolvedAt ||
        !Array.isArray(meta.results)
      ) orderingError();
      let players = state.players;
      const answers = state.currentRound.answers.map((answer) => ({ ...answer }));
      const seen = new Set<string>();
      for (const rawResult of meta.results) {
        const result = record(rawResult);
        const playerId = result ? text(result.playerId, 64) : null;
        const scoreAfter = result ? integer(result.scoreAfter) : null;
        const pointsAwarded = result ? integer(result.pointsAwarded) : null;
        const responseMs = result ? integer(result.responseMs, 0, 3_600_000) : null;
        if (
          !result ||
          !playerId ||
          scoreAfter === null ||
          pointsAwarded === null ||
          responseMs === null ||
          typeof result.isCorrect !== "boolean" ||
          seen.has(playerId)
        ) metadataError();
        seen.add(playerId);
        const playerIndex = findPlayer({ ...state, players }, playerId);
        const player = players[playerIndex]!;
        players = [...players];
        players[playerIndex] = {
          ...player,
          score: scoreAfter,
          correctCount: player.correctCount + (result.isCorrect ? 1 : 0),
          totalResponseMs: player.totalResponseMs + responseMs,
        };
        const answer = answers.find((item) => item.playerId === playerId);
        if (answer) {
          answer.correct = result.isCorrect;
          answer.pointsAwarded = pointsAwarded;
        }
      }
      next = {
        ...next,
        phase: "reveal",
        players,
        currentRound: {
          ...state.currentRound,
          correctAnswerIndex,
          resolvedAt,
          answers,
        },
      };
      break;
    }
    case "reaction.added": {
      const reactionId = text(meta.reactionId, 40);
      if (!event.actorId || !reactionId || !state.currentRound) metadataError();
      findPlayer(state, event.actorId);
      next = {
        ...next,
        reactions: [...state.reactions, {
          eventId: event.eventId,
          playerId: event.actorId,
          reactionId,
          serverTimestamp: event.serverTimestamp,
        }].slice(-100),
      };
      break;
    }
    case "game.completed": {
      if (state.phase !== "reveal" || !Array.isArray(meta.leaderboard)) {
        orderingError();
      }
      const leaderboard: string[] = [];
      let players = state.players;
      for (const rawEntry of meta.leaderboard) {
        const entry = record(rawEntry);
        const playerId = entry ? text(entry.playerId, 64) : null;
        const score = entry ? integer(entry.score) : null;
        const correctCount = entry ? integer(entry.correctCount, 0, 100) : null;
        const totalResponseMs = entry
          ? integer(entry.totalResponseMs, 0, 100_000_000)
          : null;
        if (
          !entry ||
          !playerId ||
          score === null ||
          correctCount === null ||
          totalResponseMs === null ||
          leaderboard.includes(playerId)
        ) metadataError();
        const playerIndex = findPlayer({ ...state, players }, playerId);
        players = [...players];
        players[playerIndex] = {
          ...players[playerIndex]!,
          score,
          correctCount,
          totalResponseMs,
        };
        leaderboard.push(playerId);
      }
      next = { ...next, phase: "completed", players, leaderboard };
      break;
    }
    case "voice.join.requested":
    case "voice.joined":
    case "voice.left":
    case "voice.muted":
    case "voice.reconnect.started":
    case "voice.reconnect.succeeded":
    case "voice.connection.degraded":
    case "voice.participant.removed":
    case "spectator.joined":
    case "spectator.left":
    case "achievement.unlocked":
    case "experience.awarded":
    case "ai.commentary.requested":
    case "ai.commentary.produced":
    case "ai.commentary.rejected":
    case "answer.rejected":
      next = { ...next, markers: marker(state, event) };
      break;
  }
  return next;
}

export function reduceReplayEvents(
  initial: ReplayState,
  events: readonly ReplayEvent[],
) {
  return events.reduce(applyReplayEvent, initial);
}
