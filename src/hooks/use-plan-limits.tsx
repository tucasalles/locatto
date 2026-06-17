import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getPublicPlans } from "@/lib/plans.functions";
import { useCurrentCompany } from "./use-current-company";

// supabase used for count queries below

export type PlanFeatures = {
  ai_growth?: boolean;
  whatsapp?: boolean;
  relatorios_avancados?: boolean;
  multi_unidade?: boolean;
  white_label?: boolean;
};

export type PlanLimits = {
  planId: string;
  planName: string;
  max_profissionais: number; // 0 = ilimitado
  max_servicos: number;
  max_usuarios_equipe: number;
  features: PlanFeatures;
};

const DEFAULT: PlanLimits = {
  planId: "",
  planName: "",
  max_profissionais: 0,
  max_servicos: 0,
  max_usuarios_equipe: 0,
  features: {
    ai_growth: true,
    whatsapp: true,
    relatorios_avancados: true,
    multi_unidade: true,
    white_label: true,
  },
};

export function usePlanLimits() {
  const { data: company } = useCurrentCompany();
  const planId = (company as any)?.plano as string | undefined;
  const cid = company?.id;
  const getPlansFn = useServerFn(getPublicPlans);

  const { data: limits } = useQuery({
    queryKey: ["plan-limits", planId],
    enabled: !!planId,
    queryFn: async (): Promise<PlanLimits> => {
      const plans = await getPlansFn();
      const p = plans?.find((x: any) => x.id === planId);
      if (!p) return { ...DEFAULT, planId: planId ?? "" };
      const pAny = p as any;
      return {
        planId: pAny.id,
        planName: pAny.nome ?? pAny.id,
        max_profissionais: Number(pAny.max_profissionais ?? 0) || 0,
        max_servicos: Number(pAny.max_servicos ?? 0) || 0,
        max_usuarios_equipe: Number(pAny.max_usuarios_equipe ?? 0) || 0,
        features: { ...DEFAULT.features, ...(pAny.features ?? {}) },
      };
    },
  });

  const { data: counts } = useQuery({
    queryKey: ["plan-counts", cid],
    enabled: !!cid,
    queryFn: async () => {
      const [prof, serv, team] = await Promise.all([
        supabase.from("professional").select("id", { count: "exact", head: true }).eq("company_id", cid!),
        supabase.from("service").select("id", { count: "exact", head: true }).eq("company_id", cid!),
        supabase.from("company_user").select("id", { count: "exact", head: true }).eq("company_id", cid!),
      ]);
      return {
        profissionais: prof.count ?? 0,
        servicos: serv.count ?? 0,
        equipe: team.count ?? 0,
      };
    },
  });

  const L = limits ?? DEFAULT;
  const C = counts ?? { profissionais: 0, servicos: 0, equipe: 0 };

  const within = (max: number, cur: number) => max <= 0 || cur < max;

  return {
    limits: L,
    counts: C,
    canCreate: {
      profissional: within(L.max_profissionais, C.profissionais),
      servico: within(L.max_servicos, C.servicos),
      equipe: within(L.max_usuarios_equipe, C.equipe),
    },
    hasFeature: (key: keyof PlanFeatures) => L.features[key] !== false,
  };
}
