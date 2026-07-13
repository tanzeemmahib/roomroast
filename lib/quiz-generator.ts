import { DEMO_QUIZZES } from "./quiz-data";
import type { Difficulty, Quiz, QuizQuestion } from "./types";
import { seededShuffle, stringSeed } from "./utils";

export type QuizTone = "Chill" | "Spicy" | "Menace" | "Teacher Mode";
export type GeneratorOptions = { topic: string; difficulty: Difficulty; questionCount: number; tone: QuizTone };

const aliases: Record<string, string[]> = {
  Science: ["science", "space", "planet", "biology", "chemistry", "physics", "animal"],
  History: ["history", "ancient", "war", "empire", "civilization"],
  Geography: ["geography", "world", "country", "capital", "map", "travel"],
  "Movies & TV": ["movie", "film", "tv", "television", "cinema", "show"],
  Sports: ["sport", "soccer", "football", "tennis", "basketball", "baseball"],
  Music: ["music", "song", "band", "instrument", "artist"],
  "Video Games": ["game", "gaming", "nintendo", "minecraft", "pokemon"],
  "Internet Culture": ["internet", "meme", "social media", "web", "online"],
  "Computer Science": ["computer", "coding", "programming", "software", "algorithm", "tech"],
  "Business & Money": ["business", "money", "finance", "market", "economics"],
  Food: ["food", "cooking", "cuisine", "snack", "restaurant"],
  Nature: ["nature", "wildlife", "plant", "ocean", "forest"],
};

function detectCategories(topic: string) {
  const normalized = topic.toLowerCase();
  const matches = Object.entries(aliases)
    .filter(([, words]) => words.some((word) => normalized.includes(word)))
    .map(([category]) => category);
  return matches.length ? matches : ["General Knowledge", "Random Trivia"];
}

function tonePrompt(prompt: string, tone: QuizTone, index: number) {
  if (tone === "Spicy") return index % 2 ? prompt : `No pressure, but... ${prompt}`;
  if (tone === "Menace") return index % 2 ? `Rapid-fire: ${prompt}` : `${prompt} Choose with unreasonable confidence.`;
  if (tone === "Teacher Mode") return `Knowledge check: ${prompt}`;
  return prompt;
}

function makeGeneratorId(prefix: string) {
  return `${prefix}_${globalThis.crypto.randomUUID()}`;
}

// Explicit development/test fallback. Production generation never calls this
// unless the server has verified AI_QUIZ_MOCK_FALLBACK in a non-production env.
export function generateMockQuiz(options: GeneratorOptions): Quiz {
  const seed = Math.abs(stringSeed(`${options.topic}-${options.difficulty}-${options.tone}`));
  const categories = detectCategories(options.topic);
  const primary = DEMO_QUIZZES.flatMap((quiz) => (categories.includes(quiz.category) ? quiz.questions : []));
  const fallback = DEMO_QUIZZES.flatMap((quiz) => quiz.questions);
  const pool = primary.length >= options.questionCount ? primary : [...primary, ...fallback.filter((question) => !primary.includes(question))];
  const questions = seededShuffle(pool, seed)
    .slice(0, options.questionCount)
    .map<QuizQuestion>((question, index) => ({
      ...question,
      id: makeGeneratorId("q"),
      prompt: tonePrompt(question.prompt, options.tone, index),
      timeLimit: options.difficulty === "Easy" ? 18 : options.difficulty === "Hard" ? 12 : 15,
    }));
  const topic = options.topic.trim().replace(/\s+/g, " ");
  return {
    id: makeGeneratorId("quiz"),
    title: `${topic} ${options.tone === "Menace" ? "Chaos" : options.tone === "Teacher Mode" ? "Study Set" : "Challenge"}`,
    description: `A ${options.difficulty.toLowerCase()} ${options.tone.toLowerCase()} quiz inspired by ${topic}, generated locally and ready to customize.`,
    category: categories[0] ?? "General Knowledge",
    difficulty: options.difficulty,
    emoji: "AI",
    accent: "#35d7dc",
    builtIn: false,
    questions,
  };
}
