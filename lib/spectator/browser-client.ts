import { supabase } from "../supabase";
import { createSpectatorClient, type SpectatorRpcAdapter } from "./client";

function createBrowserAdapter(): SpectatorRpcAdapter | null {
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

export const browserSpectatorClient = createSpectatorClient(
  createBrowserAdapter(),
);
