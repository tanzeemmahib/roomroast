export type RoomTheme =
  | "inferno"
  | "void-pulse"
  | "frost-byte"
  | "acid-lab"
  | "royal-chaos";

export type RoomThemeDefinition = {
  id: RoomTheme;
  name: string;
  shortName: string;
  description: string;
  motif: string;
  colors: readonly [string, string, string];
};

export const DEFAULT_ROOM_THEME: RoomTheme = "inferno";
export const THEME_STORAGE_KEY = "roomroast:theme:v1";

export const ROOM_THEMES: readonly RoomThemeDefinition[] = [
  {
    id: "inferno",
    name: "Inferno",
    shortName: "INFERNO",
    description: "Ember orange, warm white, and charcoal built for the main event.",
    motif: "EMBER / COMPETITIVE",
    colors: ["#ff6a24", "#ffb15e", "#09090d"],
  },
  {
    id: "void-pulse",
    name: "Void Pulse",
    shortName: "VOID PULSE",
    description: "Electric violet with a controlled cyan signal over deep navy.",
    motif: "SIGNAL / FUTURE",
    colors: ["#9c6cff", "#37d7e7", "#060817"],
  },
  {
    id: "frost-byte",
    name: "Frost Byte",
    shortName: "FROST BYTE",
    description: "Crisp ice-blue lines and low-glow midnight surfaces.",
    motif: "CRISP / FOCUSED",
    colors: ["#68c9ff", "#e9f8ff", "#071321"],
  },
  {
    id: "acid-lab",
    name: "Acid Lab",
    shortName: "ACID LAB",
    description: "Acid lime, black glass, and a measured violet reaction.",
    motif: "ARCADE / EXPERIMENTAL",
    colors: ["#b9f641", "#a879ff", "#080b08"],
  },
  {
    id: "royal-chaos",
    name: "Royal Chaos",
    shortName: "ROYAL CHAOS",
    description: "Muted gold and ivory staged against theatrical burgundy.",
    motif: "THEATRICAL / BOLD",
    colors: ["#d8ae58", "#fff3d7", "#18080d"],
  },
] as const;

export type ThemeStorage = Pick<Storage, "getItem" | "setItem">;

export function isRoomTheme(value: unknown): value is RoomTheme {
  return ROOM_THEMES.some((theme) => theme.id === value);
}

export function normalizeRoomTheme(value: unknown): RoomTheme {
  return isRoomTheme(value) ? value : DEFAULT_ROOM_THEME;
}

export function readThemePreference(storage?: ThemeStorage | null): RoomTheme {
  if (!storage) return DEFAULT_ROOM_THEME;
  try {
    return normalizeRoomTheme(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_ROOM_THEME;
  }
}

export function saveThemePreference(theme: RoomTheme, storage?: ThemeStorage | null) {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable in privacy modes. The in-memory theme still works.
  }
}

export function themeDefinition(theme: RoomTheme) {
  return ROOM_THEMES.find((candidate) => candidate.id === theme) ?? ROOM_THEMES[0];
}
