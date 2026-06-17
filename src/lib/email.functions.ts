import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function readEmailSettings() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_config").select("system_settings").limit(1).maybeSingle();
  const s = (data?.system_settings as Record<string, unknown>) ?? {};
  return {
    apiKey: String(s.resend_api_key ?? "").trim(),
    from: String(s.email_from ?? "").trim() || "Barb Zap <noreply@barbzap.app.br>",
  };
}

async function assertCompanyAccess(supabase: any, companyId: string) {
  const { data, error } = await supabase.rpc("has_company_access", { _company_id: companyId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Sem acesso a esta barbearia");
}

export const getEmailNotificationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const settings = await readEmailSettings();
    return {
      configured: !!settings.apiKey,
      fromAddress: settings.from,
    };
  });

export const getEmailSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin");
    if (!isAdmin) throw new Error("Apenas super admin");
    const settings = await readEmailSettings();
    return { apiKey: settings.apiKey, from: settings.from };
  });

export const saveEmailSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { apiKey: string; from: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin");
    if (!isAdmin) throw new Error("Apenas super admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur } = await supabaseAdmin.from("app_config").select("id, system_settings").limit(1).maybeSingle();
    const newSettings = {
      ...((cur?.system_settings as Record<string, unknown>) ?? {}),
      resend_api_key: data.apiKey.trim(),
      email_from: data.from.trim() || "Barb Zap <noreply@barbzap.app.br>",
    };
    if (cur?.id) {
      const { error } = await supabaseAdmin.from("app_config").update({ system_settings: newSettings }).eq("id", cur.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("app_config")
        .insert({ app_name: "Barb Zap", system_settings: newSettings });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const sendTenantEmailTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: company, error } = await context.supabase
      .from("company")
      .select("nome_fantasia, name, email_contato")
      .eq("id", data.companyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const dest = company?.email_contato?.trim();
    if (!dest?.includes("@")) {
      throw new Error("Cadastre um email de contato na aba Empresa antes de testar.");
    }

    const settings = await readEmailSettings();
    if (!settings.apiKey) {
      throw new Error("O envio por email ainda não foi ativado na plataforma. Contate o suporte Barb Zap.");
    }

    const companyName = company?.nome_fantasia || company?.name || "Barbearia";
    const { data: fnData, error: fnErr } = await supabaseAdmin.functions.invoke("enviar-email", {
      body: {
        tipo: "confirmacao_agendamento",
        destinatario_email: dest,
        destinatario_nome: companyName,
        dados: {
          nome_barbearia: companyName,
          servico: "Corte (teste)",
          profissional: "Profissional (teste)",
          data_hora_formatada: "Hoje às 11:00",
          endereco: "Endereço da barbearia",
          mensagem_livre: "Este é um email de teste das notificações de agendamento.",
        },
      },
    });

    if (fnErr) throw new Error(fnErr.message ?? "Falha ao enviar email de teste");
    if ((fnData as { stub?: boolean })?.stub) {
      throw new Error("Provedor de email não respondeu corretamente. Verifique a chave Resend no painel master.");
    }
    return { ok: true, sentTo: dest };
  });
