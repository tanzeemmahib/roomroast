import type { RoastIntensity } from "./types";

export const HYPE_LINES = [
  "You cooked that.",
  "Clean answer.",
  "Certified brain blast.",
  "Fast hands, faster brain.",
  "That was dangerously clean.",
  "Your neurons just did a victory lap.",
  "Absolutely no crumbs left.",
];

export const ROAST_LINES: Record<RoastIntensity, string[]> = {
  mild: [
    "Bold choice. Incorrect, but bold.",
    "That answer took the scenic route.",
    "Your streak packed its bags.",
    "A beautiful guess. Factually adventurous.",
  ],
  medium: [
    "That answer had dial-up energy.",
    "You guessed like your Wi-Fi disconnected.",
    "The correct answer was right there doing jumping jacks.",
    "That guess was built different, just not correct.",
  ],
  spicy: [
    "Academic weapon? More like academic warning shot.",
    "That answer needs a software update.",
    "You brought confidence to a fact fight.",
    "The answer key just requested some personal space.",
  ],
};

export function feedbackMessage(correct: boolean, intensity: RoastIntensity, seed: number) {
  const pool = correct ? HYPE_LINES : ROAST_LINES[intensity];
  return pool[Math.abs(seed) % pool.length];
}
