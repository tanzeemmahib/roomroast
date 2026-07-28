import { supabase } from "../supabase";
import type { VoiceSignallingTransport } from "./realtime";

const client = supabase;

export const browserVoiceSignallingTransport: VoiceSignallingTransport | null = client
  ? {
      subscribe(input) {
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
