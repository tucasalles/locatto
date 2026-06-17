import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function getEvolutionConfig() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("app_config")
    .select("system_settings")
    .limit(1)
    .maybeSingle();
  const s = (data?.system_settings as any) ?? {};
  return {
    url: (s.evolution_api_url as string | undefined)?.replace(/\/+$/, ""),
    apiKey: s.evolution_api_key as string | undefined,
  };
}

async function evoFetch(path: string, init: RequestInit & { apiKey: string; baseUrl: string }) {
  const { apiKey, baseUrl, ...rest } = init;
  const res = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      apikey: apiKey,
      ...(rest.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

async function assertCompanyAccess(supabase: any, companyId: string) {
  const { data, error } = await supabase.rpc("has_company_access", { _company_id: companyId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Sem acesso a esta barbearia");
}

// --- Super admin: get/save Evolution config ---

export const getEvolutionSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin");
    if (!isAdmin) throw new Error("Apenas super admin");
    const cfg = await getEvolutionConfig();
    return { url: cfg.url ?? "", apiKey: cfg.apiKey ?? "" };
  });

export const saveEvolutionSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string; apiKey: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin");
    if (!isAdmin) throw new Error("Apenas super admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur } = await supabaseAdmin
      .from("app_config").select("id, system_settings").limit(1).maybeSingle();
    const newSettings = {
      ...((cur?.system_settings as any) ?? {}),
      evolution_api_url: data.url.trim(),
      evolution_api_key: data.apiKey.trim(),
    };
    if (cur?.id) {
      const { error } = await supabaseAdmin
        .from("app_config").update({ system_settings: newSettings }).eq("id", cur.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("app_config").insert({ app_name: "Barb Zap", system_settings: newSettings });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

// --- Tenant: create instance / get QR / status ---

export const createWhatsappInstance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const cfg = await getEvolutionConfig();
    if (!cfg.url || !cfg.apiKey) throw new Error("Evolution API não configurada pelo super admin");

    const instanceName = `barbearia-${data.companyId.slice(0, 8)}`;
    const r = await evoFetch("/instance/create", {
      method: "POST",
      baseUrl: cfg.url,
      apiKey: cfg.apiKey,
      body: JSON.stringify({
        instanceName,
        qrcode: true,
        integration: "WHATSAPP-BAILEYS",
      }),
    });
    // Treat already-exists as success
    if (!r.ok && r.status !== 403 && r.status !== 409) {
      const msg = r.json?.response?.message?.[0] || r.json?.message || JSON.stringify(r.json);
      if (!String(msg).toLowerCase().includes("already")) {
        throw new Error(`Falha ao criar instância (${r.status}): ${msg}`);
      }
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("company")
      .update({ whatsapp_instance_name: instanceName, whatsapp_connected: false })
      .eq("id", data.companyId);

    return { instanceName };
  });

export const getWhatsappQr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const cfg = await getEvolutionConfig();
    if (!cfg.url || !cfg.apiKey) throw new Error("Evolution API não configurada");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: comp } = await supabaseAdmin
      .from("company").select("whatsapp_instance_name").eq("id", data.companyId).maybeSingle();
    const instance = comp?.whatsapp_instance_name;
    if (!instance) throw new Error("Instância não criada. Clique em 'Criar instância'.");

    const r = await evoFetch(`/instance/connect/${encodeURIComponent(instance)}`, {
      method: "GET", baseUrl: cfg.url, apiKey: cfg.apiKey,
    });
    if (!r.ok) throw new Error(`Falha ao obter QR (${r.status})`);
    return {
      base64: r.json?.base64 ?? r.json?.qrcode?.base64 ?? null,
      code: r.json?.code ?? null,
    };
  });

export const getWhatsappStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { companyId: string }) => d)
  .handler(async ({ data, context }) => {
    await assertCompanyAccess(context.supabase, data.companyId);
    const cfg = await getEvolutionConfig();
    if (!cfg.url || !cfg.apiKey) return { state: "no_config", connected: false };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: comp } = await supabaseAdmin
      .from("company").select("whatsapp_instance_name, whatsapp_connected").eq("id", data.companyId).maybeSingle();
    const instance = comp?.whatsapp_instance_name;
    if (!instance) return { state: "no_instance", connected: false };

    const r = await evoFetch(`/instance/connectionState/${encodeURIComponent(instance)}`, {
      method: "GET", baseUrl: cfg.url, apiKey: cfg.apiKey,
    });
    const state = r.json?.instance?.state ?? r.json?.state ?? "unknown";
    const connected = state === "open";
    if (connected !== comp?.whatsapp_connected) {
      await supabaseAdmin
        .from("company").update({ whatsapp_connected: connected }).eq("id", data.companyId);
    }
    return { state, connected };
  });

// --- Manual trigger (super admin) to process queue now ---
export const triggerProcessNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_super_admin");
    if (!isAdmin) throw new Error("Apenas super admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pending } = await supabaseAdmin
      .from("scheduled_message")
      .select("id")
      .eq("status", "pendente")
      .lte("scheduled_for", new Date().toISOString());
    // Hit the public route on same origin via fetch
    const baseUrl = process.env.PUBLIC_BASE_URL || "";
    if (baseUrl) {
      await fetch(`${baseUrl}/api/public/hooks/process-reminders`, { method: "POST" });
    }
    return { queued: pending?.length ?? 0 };
  });
