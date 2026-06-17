import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAppPlans } from "@/lib/plans.functions";
import {
  getCheckoutUrl,
  planDisplayPrice,
  planTier,
  buildPlanFeatureLines,
  type AppPlan,
} from "@/lib/plans.shared";
import { formatBRL } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, ExternalLink, Sparkles } from "lucide-react";

export function PlanUpgradePanel({
  currentPlanId,
  currentCiclo = "mensal",
}: {
  currentPlanId?: string;
  currentCiclo?: "mensal" | "anual";
}) {
  const getPlansFn = useServerFn(getAppPlans);
  const [billing, setBilling] = useState<"mensal" | "anual">(currentCiclo === "anual" ? "anual" : "mensal");

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ["app-plans-catalog"],
    queryFn: () => getPlansFn(),
  });

  if (isLoading) {
    return (
      <Card id="planos-upgrade">
        <CardContent className="p-6 text-sm text-muted-foreground">Carregando planos…</CardContent>
      </Card>
    );
  }

  return (
    <Card id="planos-upgrade">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--brand)]" />
          Migrar ou assinar plano
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Escolha um plano e finalize no checkout configurado pela plataforma. Após o pagamento, o super admin ou o webhook do gateway pode ativar o novo plano.
        </p>
        <div className="inline-flex items-center gap-1 mt-3 p-1 rounded-full border border-border bg-muted/40 w-fit">
          <button
            type="button"
            onClick={() => setBilling("mensal")}
            className={`px-4 py-1.5 text-sm font-semibold rounded-full transition ${
              billing === "mensal" ? "bg-[var(--brand)] text-white shadow-sm" : "text-muted-foreground"
            }`}
          >
            Mensal
          </button>
          <button
            type="button"
            onClick={() => setBilling("anual")}
            className={`px-4 py-1.5 text-sm font-semibold rounded-full transition flex items-center gap-2 ${
              billing === "anual" ? "bg-[var(--brand)] text-white shadow-sm" : "text-muted-foreground"
            }`}
          >
            Anual
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                billing === "anual" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-700"
              }`}
            >
              economia
            </span>
          </button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              billing={billing}
              isCurrent={plan.id === currentPlanId}
              isUpgrade={planTier(plan.id) > planTier(currentPlanId ?? "")}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PlanCard({
  plan,
  billing,
  isCurrent,
  isUpgrade,
}: {
  plan: AppPlan;
  billing: "mensal" | "anual";
  isCurrent: boolean;
  isUpgrade: boolean;
}) {
  const price = planDisplayPrice(plan, billing);
  const checkoutUrl = getCheckoutUrl(plan, billing);
  const hasCheckout = checkoutUrl.length > 0;
  const featureLines = buildPlanFeatureLines(plan);

  return (
    <div
      className={`rounded-xl border p-4 flex flex-col gap-3 ${
        isCurrent ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/20 bg-[var(--brand)]/5" : "bg-card"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{plan.nome}</h3>
          <p className="text-xs text-muted-foreground">{plan.descricao}</p>
        </div>
        {isCurrent && <Badge className="bg-[var(--brand)] text-white shrink-0">Atual</Badge>}
        {!isCurrent && isUpgrade && (
          <Badge variant="outline" className="shrink-0 border-emerald-300 text-emerald-700">
            Upgrade
          </Badge>
        )}
      </div>

      <div>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-black">{formatBRL(price.main)}</span>
          <span className="text-sm text-muted-foreground">{price.suffix}</span>
        </div>
        {price.note && <p className="text-[11px] text-muted-foreground mt-0.5">{price.note}</p>}
      </div>

      <ul className="text-xs space-y-1 text-muted-foreground flex-1">
        {featureLines.map((line) => (
          <li key={line} className="flex items-start gap-1.5 text-foreground/80">
            <Check className="w-3 h-3 mt-0.5 shrink-0 text-emerald-600" />
            {line}
          </li>
        ))}
      </ul>

      {isCurrent ? (
        <Button variant="outline" disabled className="w-full">
          Plano atual
        </Button>
      ) : hasCheckout ? (
        <a href={checkoutUrl} target="_blank" rel="noreferrer" className="block">
          <Button className="w-full bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90">
            {isUpgrade ? "Fazer upgrade" : "Assinar"} <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
          </Button>
        </a>
      ) : (
        <Button variant="outline" disabled className="w-full text-muted-foreground">
          Checkout não configurado
        </Button>
      )}
    </div>
  );
}
