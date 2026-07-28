import type { AIGameMasterEventKind } from "./contracts";

export function safeGameMasterFallback(eventKind: AIGameMasterEventKind) {
  switch (eventKind) {
    case "lobby.welcome":
      return "The room is warming up. Bring your best guesses.";
    case "game.started":
      return "Game on. Keep it quick, kind, and confidently questionable.";
    case "round.started":
      return "New round, fresh chance. Trust the facts—or your luck.";
    case "round.completed":
      return "Answers are in. The scoreboard has opinions.";
    case "game.completed":
      return "That is the match. Respectfully, the leaderboard has spoken.";
  }
}
