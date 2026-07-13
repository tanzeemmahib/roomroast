import type { AIQuizDraft, AIQuizGenerationRequest } from "./contracts";
import { validateGeneratedQuiz } from "./content-validation";
import { QuizProviderError, type QuizGenerationProvider } from "./openai-provider";

export async function generateValidatedQuizDraft({
  request,
  provider,
  signal,
}: {
  request: AIQuizGenerationRequest;
  provider: QuizGenerationProvider;
  signal?: AbortSignal;
}): Promise<AIQuizDraft> {
  const firstDraft = await provider.generate({ request, signal });
  const firstValidation = validateGeneratedQuiz(firstDraft, request);
  if (firstValidation.ok) return firstValidation.value;

  const repairedDraft = await provider.generate({
    request,
    signal,
    repair: {
      failures: firstValidation.failures,
      previousDraft: firstDraft,
    },
  });
  const repairedValidation = validateGeneratedQuiz(repairedDraft, request);
  if (repairedValidation.ok) return repairedValidation.value;
  throw new QuizProviderError("invalid_output");
}
