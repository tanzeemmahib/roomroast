import { supabase } from "../supabase";
import type { LobbyRealtimeTransport } from "./lobby-realtime";

const authenticatedSupabaseClient = supabase;

export const browserLobbyRealtimeTransport: LobbyRealtimeTransport | null = authenticatedSupabaseClient
  ? {
      subscribe(input) {
        const client = authenticatedSupabaseClient;
        const channel = client
          .channel(input.channelName)
          .on(
            "postgres_changes",
            {
              event: input.event,
              schema: input.schema,
              table: input.table,
              filter: input.filter,
            },
            (payload) => input.onPayload(payload.new),
          )
          .subscribe((status) => input.onStatus(status));
        let removed = false;
        return {
          unsubscribe() {
            if (removed) return;
            removed = true;
            void client.removeChannel(channel);
          },
        };
      },
    }
  : null;
