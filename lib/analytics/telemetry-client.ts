import {
  parseClientAnalyticsReceipt,
  validateClientAnalyticsEvent,
  type ClientAnalyticsEvent,
  type ClientAnalyticsReceipt,
} from "./contracts";

export type AnalyticsTelemetryAdapter = {
  getAuthenticatedUserId(): Promise<{ userId: string | null; error: unknown }>;
  rpc(name: string, args: object): Promise<{ data: unknown; error: unknown }>;
};

export type AnalyticsTelemetryResult =
  | { ok: true; data: ClientAnalyticsReceipt }
  | {
      ok: false;
      error: "invalid" | "unauthenticated" | "network" | "rejected";
    };

export function createAnalyticsTelemetryClient(
  adapter: AnalyticsTelemetryAdapter | null,
) {
  return {
    async record(
      event: ClientAnalyticsEvent,
    ): Promise<AnalyticsTelemetryResult> {
      const validated = validateClientAnalyticsEvent(event);
      if (!validated) return { ok: false, error: "invalid" };
      if (!adapter) return { ok: false, error: "network" };
      try {
        const auth = await adapter.getAuthenticatedUserId();
        if (auth.error) return { ok: false, error: "network" };
        if (!auth.userId) return { ok: false, error: "unauthenticated" };
        const response = await adapter.rpc(
          "roomroast_record_client_analytics",
          {
            p_event_id: validated.eventId,
            p_event_type: validated.eventType,
            p_category: validated.category,
            p_room_code: validated.roomCode ?? null,
            p_duration_ms: validated.durationMs ?? null,
          },
        );
        if (response.error) return { ok: false, error: "rejected" };
        const receipt = parseClientAnalyticsReceipt(response.data);
        return receipt
          ? { ok: true, data: receipt }
          : { ok: false, error: "rejected" };
      } catch {
        return { ok: false, error: "network" };
      }
    },
  };
}
