import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_APP_PLANS, normalizeAppPlan } from "@/lib/plans.shared";

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 50);
}

async function planHasMultiUnidade(plano: string | null | undefined) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("app_config").select("system_settings").limit(1).maybeSingle();
  const raw = (data?.system_settings as { plans?: unknown[] } | null)?.plans;
  const plans = raw?.length ? raw.map(normalizeAppPlan).filter((p) => p.id) : DEFAULT_APP_PLANS;
  const plan = plans.find((p) => p.id === plano);
  return plan?.features?.multi_unidade === true;
}

export const listUserCompanies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("company")
      .select("id, name, nome_fantasia, slug, parent_company_id, onboarding_concluido, plano, status_cobranca")
      .order("nome_fantasia");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createCompanyUnit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        source_company_id: z.string().uuid(),
        nome_fantasia: z.string().trim().min(2).max(120),
        slug: z.string().trim().max(60).optional(),
        telefone_comercial: z.string().trim().max(30).optional(),
        whatsapp: z.string().trim().max(30).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    const email = (context.claims as { email?: string })?.email ?? "";
    const nome = (context.claims as { user_metadata?: { nome?: string } })?.user_metadata?.nome ?? email;

    const { data: access, error: accessErr } = await context.supabase.rpc("has_company_access", {
      _company_id: data.source_company_id,
    });
    if (accessErr) throw new Error(accessErr.message);
    if (!access) throw new Error("Sem acesso à barbearia de origem.");

    const { data: source, error: srcErr } = await context.supabase
      .from("company")
      .select(
        "id, parent_company_id, plano, ciclo, valor_mensal, status_cobranca, trial_ate, primary_color, email_contato",
      )
      .eq("id", data.source_company_id)
      .maybeSingle();
    if (srcErr) throw new Error(srcErr.message);
    if (!source) throw new Error("Barbearia não encontrada.");

    const canMulti = await planHasMultiUnidade(source.plano);
    if (!canMulti) {
      throw new Error("Multi-unidade disponível no plano Premium. Faça upgrade em Configurações → Cobrança.");
    }

    const rootId = source.parent_company_id ?? source.id;
    const slug = slugify(data.slug || data.nome_fantasia);
    if (!slug) throw new Error("Informe um nome válido para gerar o link público.");

    const { data: slugTaken } = await context.supabase
      .from("company")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    if (slugTaken) throw new Error(`O link /agendar/${slug} já está em uso. Escolha outro nome ou slug.`);

    const { count: unitCount } = await context.supabase
      .from("company")
      .select("id", { count: "exact", head: true })
      .or(`id.eq.${rootId},parent_company_id.eq.${rootId}`);
    if ((unitCount ?? 0) >= 20) {
      throw new Error("Limite de 20 unidades por rede atingido. Fale com o suporte.");
    }

    const { data: created, error: insErr } = await context.supabase
      .from("company")
      .insert({
        name: data.nome_fantasia,
        nome_fantasia: data.nome_fantasia,
        slug,
        telefone_comercial: data.telefone_comercial || null,
        whatsapp: data.whatsapp || null,
        email_contato: source.email_contato,
        parent_company_id: rootId,
        created_by: userId,
        plano: source.plano,
        ciclo: source.ciclo,
        valor_mensal: source.valor_mensal,
        status_cobranca: source.status_cobranca,
        trial_ate: source.trial_ate,
        primary_color: source.primary_color ?? "#1B3A4B",
        onboarding_concluido: false,
        onboarding_step: 0,
      })
      .select("id, nome_fantasia, slug")
      .single();
    if (insErr) throw new Error(insErr.message);

    const { error: linkErr } = await context.supabase.from("company_user").insert({
      company_id: created.id,
      user_id: userId,
      email,
      nome: nome || "Owner",
      role: "owner",
      ativo: true,
      convite_aceito: true,
    });
    if (linkErr) throw new Error(linkErr.message);

    return created;
  });
