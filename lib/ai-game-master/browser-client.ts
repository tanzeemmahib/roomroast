import { supabase } from "../supabase";
import {
  createAIGameMasterClient,
  type AIGameMasterRpcAdapter,
} from "./client";

function createBrowserAdapter(): AIGameMasterRpcAdapter | null {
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

export const browserAIGameMasterClient = createAIGameMasterClient(
  createBrowserAdapter(),
);
