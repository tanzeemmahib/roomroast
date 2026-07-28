import { supabase } from "../supabase";
import { createAnalyticsClient, type AnalyticsHttpAdapter } from "./client";

function createBrowserAdapter(): AnalyticsHttpAdapter | null {
  const client = supabase;
  if (!client) return null;
  return {
    async getAccessToken() {
      const { data, error } = await client.auth.getSession();
      return { accessToken: data.session?.access_token ?? null, error };
    },
    fetch(input, init) {
      return window.fetch(input, init);
    },
  };
}

export const browserAnalyticsClient = createAnalyticsClient(
  createBrowserAdapter(),
);
