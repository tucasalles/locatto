import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_APP_PLANS, normalizeAppPlan, type AppPlan } from "@/lib/plans.shared";

export type PublicPlan = AppPlan;

async function loadAppPlans(): Promise<AppPlan[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("app_config").select("system_settings").limit(1).maybeSingle();
  if (error) throw error;
  const plans = (data?.system_settings as { plans?: unknown[] } | null)?.plans;
  if (!plans?.length) return DEFAULT_APP_PLANS;
  return plans.map(normalizeAppPlan).filter((p) => p.id);
}

export const getAppPlans = createServerFn({ method: "GET" }).handler(async (): Promise<AppPlan[]> => {
  try {
    return await loadAppPlans();
  } catch (err) {
    console.error("[getAppPlans]", err);
    return DEFAULT_APP_PLANS;
  }
});

export const getPublicPlans = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await loadAppPlans();
  } catch (err) {
    console.error("[getPublicPlans]", err);
    return null;
  }
});
