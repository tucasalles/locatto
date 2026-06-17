import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertCompanyAccess(supabase: any, companyId: string) {
  const { data, error } = await supabase.rpc("has_company_access", { _company_id: companyId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Sem acesso a esta barbearia");
}

export const runRecallNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string; customerIds?: string[] }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const { runRecallCampaign } = await import("@/routes/api/public/hooks/run-recall");
    return runRecallCampaign(data.companyId, data.customerIds);
  });

export const updateRecallDays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string; dias: number }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const dias = Math.max(7, Math.min(180, Math.floor(data.dias)));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("company").update({ recall_dias: dias }).eq("id", data.companyId);
    if (error) throw new Error(error.message);
    return { ok: true, dias };
  });
