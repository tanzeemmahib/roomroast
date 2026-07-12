"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getQuiz } from "@/lib/storage";
import { broadcastTransientRoomEvent, makeId, subscribeTransientRoomEvent } from "@/lib/storage";
import type { GameRoom } from "@/lib/types";
import type { DisplayedReaction, GameReactionEvent, ReactionId } from "@/lib/reactions/reaction-types";
import {
  clearsReactionCooldown,
  isReactionPhase,
  REACTION_COOLDOWN_MS,
  REACTION_LIFETIME_MS,
  safeReactionDisplayName,
  validateGameReactionEvent,
} from "@/lib/reactions/reaction-validation";

const REACTION_EVENT_TYPE = "game-reaction";

export function useGameReactions({
  room,
  playerId,
  connected,
}: {
  room: GameRoom | null;
  playerId: string;
  connected: boolean;
}) {
  const [reactions, setReactions] = useState<DisplayedReaction[]>([]);
  const [coolingDown, setCoolingDown] = useState(false);
  const cooldownUntil = useRef(0);
  const seenIds = useRef(new Set<string>());
  const lastAcceptedByPlayer = useRef(new Map<string, number>());
  const removalTimers = useRef(new Map<string, number>());
  const cooldownTimer = useRef<number | null>(null);

  const currentRoundId = useMemo(() => {
    if (!room) return null;
    return getQuiz(room.settings.quizId)?.questions[room.currentQuestion]?.id ?? null;
  }, [room]);
  const currentPlayer = room?.players.find((player) => player.id === playerId && !player.bot);
  const available = Boolean(
    room && currentRoundId && currentPlayer && connected && isReactionPhase(room.phase),
  );
  const clearReactionRefs = useCallback(() => {
    removalTimers.current.forEach((timer) => window.clearTimeout(timer));
    removalTimers.current.clear();
    seenIds.current.clear();
    lastAcceptedByPlayer.current.clear();
    if (cooldownTimer.current !== null) window.clearTimeout(cooldownTimer.current);
    cooldownTimer.current = null;
  }, []);

  useEffect(() => {
    clearReactionRefs();
    const stateTimer = window.setTimeout(() => {
      cooldownUntil.current = 0;
      setCoolingDown(false);
      setReactions([]);
    }, 0);
    return () => window.clearTimeout(stateTimer);
  }, [room?.code, currentRoundId, clearReactionRefs]);

  useEffect(() => () => clearReactionRefs(), [clearReactionRefs]);

  useEffect(() => {
    if (!room || !currentRoundId || !connected || !isReactionPhase(room.phase)) return;
    return subscribeTransientRoomEvent(room.code, REACTION_EVENT_TYPE, (payload) => {
      if (!validateGameReactionEvent(payload, {
        roomId: room.code,
        roundId: currentRoundId,
        phase: room.phase,
        players: room.players,
      })) return;

      const event = payload as GameReactionEvent;
      if (seenIds.current.has(event.eventId)) return;
      const lastAcceptedAt = lastAcceptedByPlayer.current.get(event.senderPlayerId) ?? 0;
      if (!clearsReactionCooldown(lastAcceptedAt, event.createdAt)) return;

      seenIds.current.add(event.eventId);
      lastAcceptedByPlayer.current.set(event.senderPlayerId, event.createdAt);
      const displayed: DisplayedReaction = { ...event, slot: (seenIds.current.size - 1) % 4 as 0 | 1 | 2 | 3 };
      setReactions((current) => [...current, displayed].slice(-4));
      const timer = window.setTimeout(() => {
        removalTimers.current.delete(event.eventId);
        setReactions((current) => current.filter((reaction) => reaction.eventId !== event.eventId));
      }, REACTION_LIFETIME_MS);
      removalTimers.current.set(event.eventId, timer);
    });
  }, [room, currentRoundId, connected]);

  const sendReaction = useCallback((reactionId: ReactionId) => {
    if (!room || !currentRoundId || !currentPlayer || !connected || !isReactionPhase(room.phase)) return false;
    const now = Date.now();
    if (now < cooldownUntil.current) return false;

    const event: GameReactionEvent = {
      eventId: makeId("reaction"),
      roomId: room.code,
      roundId: currentRoundId,
      senderPlayerId: currentPlayer.id,
      senderDisplayName: safeReactionDisplayName(currentPlayer.nickname),
      reactionId,
      createdAt: now,
    };
    cooldownUntil.current = now + REACTION_COOLDOWN_MS;
    setCoolingDown(true);
    broadcastTransientRoomEvent(room.code, REACTION_EVENT_TYPE, event);
    if (cooldownTimer.current !== null) window.clearTimeout(cooldownTimer.current);
    cooldownTimer.current = window.setTimeout(() => {
      cooldownTimer.current = null;
      setCoolingDown(false);
    }, REACTION_COOLDOWN_MS);
    return true;
  }, [room, currentRoundId, currentPlayer, connected]);

  const visibleReactions = room && currentRoundId && connected && isReactionPhase(room.phase)
    ? reactions.filter((reaction) => reaction.roomId === room.code && reaction.roundId === currentRoundId).slice(-4)
    : [];

  return {
    available,
    coolingDown,
    currentRoundId,
    reactions: visibleReactions,
    sendReaction,
  };
}
