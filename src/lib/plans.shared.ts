export type PlanFeatures = {
  ai_growth: boolean;
  whatsapp: boolean;
  relatorios_avancados: boolean;
  multi_unidade: boolean;
  white_label: boolean;
};

export type AppPlan = {
  id: string;
  nome: string;
  descricao: string;
  valor_mensal: number;
  valor_anual: number;
  checkout_url_mensal: string;
  checkout_url_anual: string;
  recursos: string;
  max_profissionais: number;
  max_servicos: number;
  max_usuarios_equipe: number;
  features: PlanFeatures;
};

export const DEFAULT_PLAN_FEATURES: PlanFeatures = {
  ai_growth: true,
  whatsapp: true,
  relatorios_avancados: true,
  multi_unidade: true,
  white_label: true,
};

export const DEFAULT_APP_PLANS: AppPlan[] = [
  {
    id: "starter",
    nome: "Starter",
    descricao: "Para começar",
    valor_mensal: 49,
    valor_anual: 470,
    checkout_url_mensal: "",
    checkout_url_anual: "",
    recursos: "Agenda\nClientes\nServiços",
    max_profissionais: 2,
    max_servicos: 10,
    max_usuarios_equipe: 2,
    features: { ai_growth: false, whatsapp: false, relatorios_avancados: false, multi_unidade: false, white_label: false },
  },
  {
    id: "pro",
    nome: "Pro",
    descricao: "Mais popular",
    valor_mensal: 99,
    valor_anual: 950,
    checkout_url_mensal: "",
    checkout_url_anual: "",
    recursos: "Tudo do Starter\nFinanceiro\nRelatórios\nWhatsApp",
    max_profissionais: 8,
    max_servicos: 50,
    max_usuarios_equipe: 5,
    features: { ai_growth: false, whatsapp: true, relatorios_avancados: true, multi_unidade: false, white_label: false },
  },
  {
    id: "premium",
    nome: "Premium",
    descricao: "Para crescer",
    valor_mensal: 199,
    valor_anual: 1900,
    checkout_url_mensal: "",
    checkout_url_anual: "",
    recursos: "Tudo do Pro\nIA Growth\nMulti-unidade\nSuporte prioritário",
    max_profissionais: 0,
    max_servicos: 0,
    max_usuarios_equipe: 0,
    features: { ai_growth: true, whatsapp: true, relatorios_avancados: true, multi_unidade: true, white_label: true },
  },
];

export const KNOWN_PLAN_IDS = ["starter", "pro", "premium"] as const;
export type KnownPlanId = (typeof KNOWN_PLAN_IDS)[number];

export function normalizeAppPlan(raw: unknown): AppPlan {
  const p = raw as Record<string, unknown>;
  return {
    id: String(p.id ?? ""),
    nome: String(p.nome ?? ""),
    descricao: String(p.descricao ?? ""),
    valor_mensal: Number(p.valor_mensal ?? 0),
    valor_anual: Number(p.valor_anual ?? 0),
    checkout_url_mensal: String(p.checkout_url_mensal ?? ""),
    checkout_url_anual: String(p.checkout_url_anual ?? ""),
    recursos: String(p.recursos ?? ""),
    max_profissionais: Number(p.max_profissionais ?? 0) || 0,
    max_servicos: Number(p.max_servicos ?? 0) || 0,
    max_usuarios_equipe: Number(p.max_usuarios_equipe ?? 0) || 0,
    features: { ...DEFAULT_PLAN_FEATURES, ...((p.features as PlanFeatures) ?? {}) },
  };
}

export function planTier(planId: string): number {
  const idx = KNOWN_PLAN_IDS.indexOf(planId as KnownPlanId);
  return idx === -1 ? 0 : idx;
}

export function getCheckoutUrl(plan: AppPlan, ciclo: "mensal" | "anual"): string {
  return (ciclo === "anual" ? plan.checkout_url_anual : plan.checkout_url_mensal).trim();
}

export function planDisplayPrice(plan: AppPlan, ciclo: "mensal" | "anual"): { main: number; suffix: string; note?: string } {
  if (ciclo === "anual") {
    const monthly = plan.valor_anual > 0 ? Math.round((plan.valor_anual / 12) * 100) / 100 : 0;
    return { main: monthly, suffix: "/mês", note: `R$ ${plan.valor_anual} cobrado anualmente` };
  }
  return { main: plan.valor_mensal, suffix: "/mês" };
}

export function monthlyBillingValue(plan: AppPlan, ciclo: "mensal" | "anual"): number {
  if (ciclo === "anual" && plan.valor_anual > 0) {
    return Math.round((plan.valor_anual / 12) * 100) / 100;
  }
  return plan.valor_mensal;
}

export function limitLabel(value: number): string {
  return value <= 0 ? "Ilimitado" : String(value);
}

export function limitFeatureLabel(value: number, noun: string): string {
  const label = noun.charAt(0).toUpperCase() + noun.slice(1);
  if (value <= 0) return `${label} ilimitados`;
  return `Até ${value} ${noun}`;
}

/** Linhas exibidas na landing e no painel de upgrade (limites numéricos + recursos do plano). */
export function buildPlanFeatureLines(plan: AppPlan): string[] {
  const lines = [
    limitFeatureLabel(plan.max_profissionais, "profissionais"),
    limitFeatureLabel(plan.max_servicos, "serviços"),
  ];
  if (plan.max_usuarios_equipe > 0) {
    lines.push(limitFeatureLabel(plan.max_usuarios_equipe, "usuários da equipe"));
  }
  const resources = plan.recursos ? plan.recursos.split("\n").filter(Boolean) : [];
  const limitPattern = /profissionais|serviços|usuários/i;
  return [...lines, ...resources.filter((r) => !limitPattern.test(r))];
}
