import { createSupabaseServiceRoleClient } from "../auth/server-service-client";

type AnalyticsServiceEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  NODE_ENV?: string;
};

export async function loadAnalyticsDashboardWithServiceRole(
  input: { from: string; to: string },
  environment: AnalyticsServiceEnvironment = process.env,
) {
  const client = createSupabaseServiceRoleClient(environment);
  if (!client) return null;
  const { data, error } = await client.rpc(
    "roomroast_get_analytics_dashboard",
    {
      p_from: input.from,
      p_to: input.to,
    },
  );
  return error ? null : data;
}
