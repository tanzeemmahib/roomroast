import { supabase } from "../supabase";
import {
  createAnalyticsTelemetryClient,
  type AnalyticsTelemetryAdapter,
} from "./telemetry-client";
import type {
  ClientAnalyticsEvent,
  ClientAnalyticsEventType,
} from "./contracts";

function createBrowserAdapter(): AnalyticsTelemetryAdapter | null {
  const client = supabase;
  if (!client) return null;
  return {
    async getAuthenticatedUserId() {
      const { data, error } = await client.auth.getSession();
      return { userId: data.session?.user.id ?? null, error };
    },
    async rpc(name, args) {
      const { data, error } = await client.rpc(name, args);
      return { data, error };
    },
  };
}

const client = createAnalyticsTelemetryClient(createBrowserAdapter());

export function recordBrowserTelemetry(input: {
  eventType: ClientAnalyticsEventType;
  category: string;
  roomCode?: string;
  durationMs?: number;
}) {
  const event: ClientAnalyticsEvent = {
    eventId: crypto.randomUUID(),
    ...input,
  };
  return client.record(event);
}
