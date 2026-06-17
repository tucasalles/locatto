import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DEFAULT_APP_PLANS, monthlyBillingValue, normalizeAppPlan, type AppPlan } from "@/lib/plans.shared";

async function loadPlansFromConfig(): Promise<AppPlan[]> {
  const { data, error } = await supabaseAdmin.from("app_config").select("system_settings").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  const plans = (data?.system_settings as { plans?: unknown[] } | null)?.plans;
  if (!plans?.length) return DEFAULT_APP_PLANS;
  return plans.map(normalizeAppPlan).filter((p) => p.id);
}

const UpdatePlanSchema = z.object({
  company_id: z.string().uuid(),
  plano: z.enum(["starter", "pro", "premium"]),
  ciclo: z.enum(["mensal", "anual"]).default("mensal"),
  status_cobranca: z.enum(["trial", "ativo", "inadimplente", "suspenso", "cancelado"]).optional(),
});

export const updateCompanyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdatePlanSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: adminErr } = await context.supabase.rpc("is_super_admin");
    if (adminErr) throw new Error(adminErr.message);
    if (!isAdmin) throw new Error("Apenas super admin pode alterar o plano da barbearia.");

    const catalog = await loadPlansFromConfig();
    const plan = catalog.find((p) => p.id === data.plano);
    if (!plan) throw new Error(`Plano "${data.plano}" não encontrado no catálogo.`);

    const patch: Record<string, unknown> = {
      plano: data.plano,
      ciclo: data.ciclo,
      valor_mensal: monthlyBillingValue(plan, data.ciclo),
    };
    if (data.status_cobranca) patch.status_cobranca = data.status_cobranca;

    const { data: updated, error } = await supabaseAdmin
      .from("company")
      .update(patch)
      .eq("id", data.company_id)
      .select("id, plano, ciclo, valor_mensal, status_cobranca")
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });
