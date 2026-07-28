import {
  validateAIGameMasterOutput,
  type AIGameMasterJob,
} from "./contracts";
import { safeGameMasterFallback } from "./fallback";
import {
  AIGameMasterProviderError,
  type AIGameMasterProvider,
} from "./provider";
import type {
  AIGameMasterJobFailure,
  AIGameMasterRepository,
} from "./repository";

export type AIGameMasterProcessResult =
  | { status: "idle" }
  | { status: "produced"; jobId: string }
  | { status: "retry_scheduled"; jobId: string }
  | { status: "fallback"; jobId: string }
  | { status: "failed" };

function providerFailure(error: unknown): {
  failure: AIGameMasterJobFailure;
  retryable: boolean;
} {
  if (!(error instanceof AIGameMasterProviderError)) {
    return { failure: "provider", retryable: true };
  }
  switch (error.kind) {
    case "timeout":
    case "aborted":
      return { failure: "timeout", retryable: true };
    case "rate_limit":
      return { failure: "rate_limit", retryable: true };
    case "invalid_output":
      return { failure: "invalid_output", retryable: false };
    case "provider":
      return { failure: "provider", retryable: true };
  }
}

async function reject(
  repository: AIGameMasterRepository,
  workerId: string,
  job: AIGameMasterJob,
  failure: AIGameMasterJobFailure,
  retryable: boolean,
) {
  const result = await repository.reject({
    jobId: job.jobId,
    workerId,
    failure,
    retryable,
    fallbackText: safeGameMasterFallback(job.eventKind),
  });
  if (!result) return { status: "failed" } as const;
  return result.retryScheduled
    ? { status: "retry_scheduled", jobId: job.jobId } as const
    : { status: "fallback", jobId: job.jobId } as const;
}

export async function processOneAIGameMasterJob(input: {
  repository: AIGameMasterRepository;
  providerFactory: () => AIGameMasterProvider;
  workerId: string;
  signal?: AbortSignal;
  now?: () => number;
}): Promise<AIGameMasterProcessResult> {
  let job: AIGameMasterJob | null;
  try {
    job = await input.repository.claim(input.workerId);
  } catch {
    return { status: "failed" };
  }
  if (!job) return { status: "idle" };
  const startedAt = input.now?.() ?? Date.now();
  try {
    const raw = await input.providerFactory().generate({
      job,
      signal: input.signal,
    });
    const validated = validateAIGameMasterOutput(raw);
    if (!validated.ok) {
      return await reject(
        input.repository,
        input.workerId,
        job,
        validated.reason,
        false,
      );
    }
    const latencyMs = Math.max(
      0,
      Math.min(60_000, (input.now?.() ?? Date.now()) - startedAt),
    );
    const completed = await input.repository.complete({
      jobId: job.jobId,
      workerId: input.workerId,
      text: validated.value.commentary,
      tone: validated.value.tone,
      latencyMs,
    });
    return completed
      ? { status: "produced", jobId: job.jobId }
      : { status: "failed" };
  } catch (error) {
    const failure = providerFailure(error);
    try {
      return await reject(
        input.repository,
        input.workerId,
        job,
        failure.failure,
        failure.retryable,
      );
    } catch {
      return { status: "failed" };
    }
  }
}
