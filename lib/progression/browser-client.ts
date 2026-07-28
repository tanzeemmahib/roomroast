import { supabase } from "../supabase";
import {
  createProgressionClient,
  type ProgressionRpcAdapter,
} from "./client";

function createBrowserAdapter(): ProgressionRpcAdapter | null {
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

export const browserProgressionClient = createProgressionClient(
  createBrowserAdapter(),
);
