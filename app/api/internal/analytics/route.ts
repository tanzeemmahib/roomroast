import { handleAnalyticsDashboardRequest } from "@/lib/analytics/server-handler";
import {
  loadAnalyticsDashboardWithServiceRole,
} from "@/lib/analytics/service-role-dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleAnalyticsDashboardRequest(request, {
    loadDashboard: loadAnalyticsDashboardWithServiceRole,
  });
}
