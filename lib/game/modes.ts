import type { GameMode } from "@/lib/types";

export type GameModeCategory = "casual" | "competitive" | "chaos";

export type GameModeConfig = {
  id: GameMode;
  name: string;
  tagline: string;
  description: string;
  icon: string;
  accent: string;
  category: GameModeCategory;
  rules: string[];
  modifiers: string[];
  scoringModel: string;
  availableForGuest: boolean;
  badges?: string[];
};

export const GAME_MODES: GameModeConfig[] = [
  {
    id: "classic",
    name: "Classic Roast",
    tagline: "Fast quiz, clean scoring, friendly burn.",
    description: "The default party quiz loop: answer fast, build streaks, and get school-safe roast feedback after each reveal.",
    icon: "CR",
    accent: "#ff7a35",
    category: "casual",
    rules: ["10 question default", "Correct answer earns base points", "Safe roast after wrong answers"],
    modifiers: ["Speed bonus", "Streak bonus after 3 correct"],
    scoringModel: "650 base plus speed and streak bonuses",
    availableForGuest: true,
    badges: ["recommended"],
  },
  {
    id: "wild",
    name: "Wild Mode",
    tagline: "The score table starts throwing elbows.",
    description: "Every round can trigger a twist: double points, last-laugh comeback math, or jester bonus chaos.",
    icon: "WM",
    accent: "#b879ff",
    category: "chaos",
    rules: ["One twist per round", "Score flips can change standings", "Roast Guard remains available"],
    modifiers: ["Double Trouble", "Last Laugh", "Jester Round", "Emoji Storm"],
    scoringModel: "Classic scoring with round-level twist multipliers",
    availableForGuest: true,
    badges: ["wild"],
  },
  {
    id: "speed",
    name: "Speed Burn",
    tagline: "Hesitation is expensive.",
    description: "Shorter timers and heavier speed bonuses turn every answer into a reflex check.",
    icon: "SB",
    accent: "#35d7dc",
    category: "competitive",
    rules: ["Short timer recommended", "Fast answers pay more", "Streaks compound pressure"],
    modifiers: ["Higher speed bonus", "Fast-lock reward"],
    scoringModel: "650 base plus up to 700 speed points",
    availableForGuest: true,
  },
  {
    id: "teams",
    name: "Team Roast",
    tagline: "Win together, roast together.",
    description: "Players split into squads, scores aggregate by team, and the final summary crowns the sharpest table.",
    icon: "TR",
    accent: "#4ea5ff",
    category: "casual",
    rules: ["Players are grouped into teams", "Team score aggregates players", "Team streaks appear in summaries"],
    modifiers: ["Team streak", "Shared comeback"],
    scoringModel: "Player scores roll into team totals",
    availableForGuest: true,
  },
  {
    id: "survival",
    name: "Survival",
    tagline: "Wrong answers cost lives.",
    description: "Each miss removes a life. Last player standing gets the room-wide bragging rights.",
    icon: "SV",
    accent: "#fb7185",
    category: "competitive",
    rules: ["Start with 3 lives", "Wrong answer removes one life", "Last player standing wins"],
    modifiers: ["Sudden death", "Clutch save"],
    scoringModel: "Classic score plus life-state ranking",
    availableForGuest: true,
  },
  {
    id: "guard",
    name: "Roast Guard",
    tagline: "Friendly fire only.",
    description: "A softer school-safe mode with cleaner feedback, gentler roasts, and no targeted toxicity.",
    icon: "RG",
    accent: "#49dec2",
    category: "casual",
    rules: ["Soft roasts only", "No toxic phrases", "Cleaner messages after reveals"],
    modifiers: ["Kindness filter", "Positive recovery line"],
    scoringModel: "Classic score with gentler feedback tone",
    availableForGuest: true,
  },
  {
    id: "chaos",
    name: "Chaos Deck",
    tagline: "Power cards enter the chat.",
    description: "Random cards can shield an answer, freeze a timer, swap score pressure, or spike a streak bonus.",
    icon: "CD",
    accent: "#facc15",
    category: "chaos",
    rules: ["Draw random power cards", "Cards alter one round", "Card feed appears in room"],
    modifiers: ["Freeze Timer", "Shield Answer", "Swap Score", "Bonus Streak", "Clown Card"],
    scoringModel: "Classic score with card-triggered bonuses",
    availableForGuest: true,
    badges: ["wild"],
  },
  {
    id: "comeback",
    name: "Comeback Mode",
    tagline: "Behind does not mean cooked.",
    description: "Players lower on the board get meaningful comeback math without making the leader feel robbed.",
    icon: "CM",
    accent: "#9b7cff",
    category: "competitive",
    rules: ["Rank-aware scoring", "Trailing players can catch up", "Leaderboard stays volatile"],
    modifiers: ["Comeback bonus", "Last-laugh pressure"],
    scoringModel: "Classic score plus rank-based bonus",
    availableForGuest: true,
  },
  {
    id: "friendly",
    name: "Friendly Fire",
    tagline: "Extra jokes, softer edges.",
    description: "More roast prompts and banter beats, while staying inside the school-safe guardrails.",
    icon: "FF",
    accent: "#fb923c",
    category: "casual",
    rules: ["More round feedback", "Soft banter defaults", "Great for classrooms"],
    modifiers: ["Extra streak hype", "Friendly roast prompt"],
    scoringModel: "Classic score with stronger streak reward",
    availableForGuest: true,
  },
];

export const GAME_MODE_BY_ID = Object.fromEntries(GAME_MODES.map((mode) => [mode.id, mode])) as Record<GameMode, GameModeConfig>;

export const MODE_INFO = Object.fromEntries(
  GAME_MODES.map((mode) => [
    mode.id,
    {
      label: mode.name,
      icon: mode.icon,
      description: mode.description,
    },
  ]),
) as Record<GameMode, { label: string; icon: string; description: string }>;
