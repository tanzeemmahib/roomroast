import { supabase } from "../supabase";
import { createVoiceClient, type VoiceRpcAdapter } from "./client";

function createBrowserVoiceAdapter(): VoiceRpcAdapter | null {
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

export const browserVoiceClient = createVoiceClient(createBrowserVoiceAdapter());
