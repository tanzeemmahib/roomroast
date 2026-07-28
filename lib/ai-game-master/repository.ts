import { createSupabaseServiceRoleClient } from "../auth/server-service-client";
import {
  parseAIGameMasterJob,
  type AIGameMasterJob,
  type AIGameMasterTone,
} from "./contracts";

export type AIGameMasterJobFailure =
  | "moderation"
  | "invalid_output"
  | "provider"
  | "timeout"
  | "rate_limit"
  | "disabled";

export type AIGameMasterRepository = {
  claim(workerId: string): Promise<AIGameMasterJob | null>;
  complete(input: {
    jobId: string;
    workerId: string;
    text: string;
    tone: AIGameMasterTone;
    latencyMs: number;
  }): Promise<boolean>;
  reject(input: {
    jobId: string;
    workerId: string;
    failure: AIGameMasterJobFailure;
    retryable: boolean;
    fallbackText: string;
  }): Promise<{ completed: boolean; retryScheduled: boolean } | null>;
};

export type AIGameMasterServiceRpcClient = {
  rpc(name: string, args: object): PromiseLike<{
    data: unknown;
    error: unknown;
  }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function createAIGameMasterRepository(
  client: AIGameMasterServiceRpcClient,
): AIGameMasterRepository {
  return {
    async claim(workerId) {
      const { data, error } = await client.rpc(
        "roomroast_claim_ai_commentary_job",
        { p_worker_id: workerId },
      );
      if (error) throw new Error("AI_GAME_MASTER_REPOSITORY_ERROR");
      if (data === null) return null;
      const job = parseAIGameMasterJob(data);
      if (!job) throw new Error("AI_GAME_MASTER_MALFORMED_JOB");
      return job;
    },
    async complete(input) {
      const { data, error } = await client.rpc(
        "roomroast_complete_ai_commentary_job",
        {
          p_job_id: input.jobId,
          p_worker_id: input.workerId,
          p_text: input.text,
          p_tone: input.tone,
          p_provider_latency_ms: input.latencyMs,
        },
      );
      return (
        !error &&
        isRecord(data) &&
        data.completed === true &&
        typeof data.commentaryId === "string" &&
        data.source === "provider"
      );
    },
    async reject(input) {
      const { data, error } = await client.rpc(
        "roomroast_reject_ai_commentary_job",
        {
          p_job_id: input.jobId,
          p_worker_id: input.workerId,
          p_failure_code: input.failure,
          p_retryable: input.retryable,
          p_fallback_text: input.fallbackText,
        },
      );
      if (
        error ||
        !isRecord(data) ||
        typeof data.completed !== "boolean" ||
        typeof data.retryScheduled !== "boolean" ||
        data.completed === data.retryScheduled
      ) return null;
      return {
        completed: data.completed,
        retryScheduled: data.retryScheduled,
      };
    },
  };
}

export function createDefaultAIGameMasterRepository() {
  const client = createSupabaseServiceRoleClient();
  return client ? createAIGameMasterRepository(client) : null;
}
