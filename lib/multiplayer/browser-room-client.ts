import { supabase } from "../supabase";
import { createMultiplayerRoomClient, type MultiplayerRpcAdapter } from "./room-client";

function createBrowserAdapter(): MultiplayerRpcAdapter | null {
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

export const multiplayerRoomClient = createMultiplayerRoomClient(createBrowserAdapter());
