import assert from "node:assert/strict";
import test from "node:test";

import { HERO_PREVIEW_CARD_IDS, HOME_CTA_ROUTES } from "../lib/home-contract";
import {
  INTRO_MAX_VISUAL_DURATION_MS,
  getIntroFactIndex,
  hasCompletedIntro,
  markIntroComplete,
  shouldFinishIntro,
  shouldReplayIntro,
} from "../lib/loading";
import { LANDING_DEMO_CODE, normalizeRoomCode, validateRoomCode } from "../lib/room-code";
import { isSupabasePublicKey, isValidSupabaseConfig } from "../lib/supabase-config";
import {
  DEFAULT_ROOM_THEME,
  THEME_STORAGE_KEY,
  readThemePreference,
  saveThemePreference,
} from "../lib/theme";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

test("room codes normalize spaces and hyphens without truncating", () => {
  assert.equal(normalizeRoomCode(" ab-c 12 3 "), "ABC123");
  assert.equal(normalizeRoomCode("RR-482"), "RR482");
  assert.equal(normalizeRoomCode("ABC1234"), "ABC1234");
});

test("room-code validation accepts supported formats and rejects unsafe input", () => {
  assert.deepEqual(validateRoomCode("abc-123"), { code: "ABC123", valid: true, error: null });
  assert.deepEqual(validateRoomCode("RR-482"), { code: "RR482", valid: true, error: null });
  assert.equal(validateRoomCode("ABC1234").error, "invalid-length");
  assert.equal(validateRoomCode("AB!123").error, "invalid-characters");
  assert.equal(validateRoomCode("  ").error, "empty");
  assert.equal(LANDING_DEMO_CODE, "RR482");
});

test("theme preferences persist and fall back deterministically", () => {
  const storage = memoryStorage();
  assert.equal(readThemePreference(storage), DEFAULT_ROOM_THEME);
  saveThemePreference("void-pulse", storage);
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "void-pulse");
  assert.equal(readThemePreference(storage), "void-pulse");
  storage.setItem(THEME_STORAGE_KEY, "unknown-theme");
  assert.equal(readThemePreference(storage), DEFAULT_ROOM_THEME);
});

test("theme and intro storage helpers survive unavailable storage", () => {
  const unavailable = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  assert.equal(readThemePreference(unavailable), DEFAULT_ROOM_THEME);
  assert.doesNotThrow(() => saveThemePreference("acid-lab", unavailable));
  assert.equal(hasCompletedIntro(unavailable), false);
  assert.equal(markIntroComplete(unavailable), false);
});

test("loading completion has a real bounded fallback", () => {
  assert.equal(shouldFinishIntro({ elapsedMs: 899, assetsReady: true }), false);
  assert.equal(shouldFinishIntro({ elapsedMs: 900, assetsReady: true }), true);
  assert.equal(shouldFinishIntro({ elapsedMs: 2099, assetsReady: false }), false);
  assert.equal(shouldFinishIntro({ elapsedMs: 2100, assetsReady: false }), true);
  assert.equal(INTRO_MAX_VISUAL_DURATION_MS <= 3500, true);
});

test("loading fact and replay controls are deterministic", () => {
  const storage = memoryStorage();
  const first = getIntroFactIndex(storage, 5, "2026-07-11");
  const second = getIntroFactIndex(storage, 5, "2030-01-01");
  assert.equal(first, second);
  assert.equal(first >= 0 && first < 5, true);
  assert.equal(shouldReplayIntro("?replayIntro=1", true), true);
  assert.equal(shouldReplayIntro("?replayIntro=1", false), false);
});

test("intro completion persists when storage is available", () => {
  const storage = memoryStorage();
  assert.equal(hasCompletedIntro(storage), false);
  assert.equal(markIntroComplete(storage), true);
  assert.equal(hasCompletedIntro(storage), true);
});

test("Supabase accepts current publishable keys and legacy anon JWTs only", () => {
  const publishable = `sb_publishable_${"a".repeat(24)}`;
  const legacy = `${"a".repeat(30)}.${"b".repeat(30)}.${"c".repeat(30)}`;
  assert.equal(isSupabasePublicKey(publishable), true);
  assert.equal(isSupabasePublicKey(legacy), true);
  assert.equal(isSupabasePublicKey(`sb_secret_${"a".repeat(30)}`), false);
  assert.equal(isValidSupabaseConfig("https://example.supabase.co", publishable), true);
  assert.equal(isValidSupabaseConfig("https://example.com", publishable), false);
});

test("Supabase accepts exact local loopback URLs only outside production", () => {
  const publishable = `sb_publishable_${"a".repeat(24)}`;
  const localUrls = [
    "http://127.0.0.1:54321",
    "http://localhost:54321",
    "http://[::1]:54321",
  ];

  for (const url of localUrls) {
    assert.equal(isValidSupabaseConfig(url, publishable, "development"), true);
    assert.equal(isValidSupabaseConfig(url, publishable, "test"), true);
    assert.equal(isValidSupabaseConfig(url, publishable, "production"), false);
  }

  for (const url of [
    "http://supabase.internal:54321",
    "http://127.0.0.1",
    "http://127.0.0.1:54321/rest/v1",
    "http://user:password@127.0.0.1:54321",
    "https://127.0.0.1:54321",
  ]) {
    assert.equal(isValidSupabaseConfig(url, publishable, "development"), false);
  }
});

test("home contract exposes exactly three previews and working primary routes", () => {
  assert.deepEqual([...HERO_PREVIEW_CARD_IDS], ["live-quiz", "live-room", "leaderboard"]);
  assert.equal(new Set(HERO_PREVIEW_CARD_IDS).size, 3);
  assert.deepEqual(HOME_CTA_ROUTES, { host: "/host", join: "/join" });
});
