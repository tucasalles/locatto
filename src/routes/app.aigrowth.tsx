import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentCompany } from "@/hooks/use-current-company";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sparkles, Users, UserCheck, Calendar as CalendarIcon, TrendingUp,
  Crown, Activity, Send, Copy, MessageCircle, ArrowRight,
} from "lucide-react";
import { formatBRL } from "@/lib/format";
import { publicBaseUrl } from "@/lib/site-meta";
import { toast } from "sonner";
import { subDays, startOfMonth, startOfDay, format, subMonths, startOfMonth as som } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from "recharts";
import { runRecallNow, updateRecallDays } from "@/lib/recall.functions";
import { usePlanLimits } from "@/hooks/use-plan-limits";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";

export const Route = createFileRoute("/app/aigrowth")({ component: AIPage });

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function buildRecallMessage(customerName: string, dias: number, companyName: string) {
  return `Oi ${customerName}, faz ${dias} dias desde seu último corte na ${companyName}. Quer agendar? Responda aqui.`;
}

function buildWeakDayMessage(diaFraco: string, companyName: string, slug?: string | null) {
  const link = slug ? `${publicBaseUrl()}/agendar/${slug}` : "seu link de agendamento";
  return `🔥 Promo na ${companyName}! ${diaFraco} com horários disponíveis — venha garantir o seu. Agende aqui: ${link}`;
}

function copyText(text: string) {
  navigator.clipboard.writeText(text);
  toast.success("Mensagem copiada!");
}

function AIPage() {
  const { data: company } = useCurrentCompany();
  const cid = company?.id;
  const qc = useQueryClient();
  const recallFn = useServerFn(runRecallNow);
  const updateDaysFn = useServerFn(updateRecallDays);
  const { hasFeature, limits } = usePlanLimits();

  const [recallDias, setRecallDias] = useState<number>(30);
  useEffect(() => { if (company?.recall_dias) setRecallDias(company.recall_dias); }, [company]);

  if (!hasFeature("ai_growth")) {
    return (
      <div>
        <PageHeader title="AI Growth" description="Inteligência para crescer sua barbearia" />
        <Card className="mt-6 max-w-2xl mx-auto">
          <CardContent className="py-12 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-muted flex items-center justify-center">
              <Lock className="w-6 h-6 text-muted-foreground" />
            </div>
            <h2 className="text-xl font-bold">Recurso bloqueado no plano {limits.planName || "atual"}</h2>
            <p className="text-sm text-muted-foreground">
              AI Growth identifica clientes inativos, oportunidades de receita e cria campanhas automáticas de recall. Disponível em planos superiores.
            </p>
            <Link to="/app/configuracoes" hash="planos-upgrade">
              <Button className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90">Ver planos</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }


  // ===== DATA =====
  const data = useQuery({
    queryKey: ["aig-real", cid],
    enabled: !!cid,
    refetchInterval: 60_000,
    queryFn: async () => {
      const now = new Date();
      const cutoff45 = subDays(now, 45).toISOString();
      const cutoff30 = subDays(now, 30).toISOString();
      const cutoff180 = subDays(now, 180).toISOString();
      const monthStart = startOfMonth(now).toISOString();

      const [
        sumidosRes,
        last30Res,
        revenueRes,
        topServicesRes,
        vipRes,
        prosRes,
        recallSentRes,
        recallRecoveredRes,
      ] = await Promise.all([
        // Cliente sumido (>45 dias)
        supabase.from("customer").select("id, name, phone, email, last_appointment_at")
          .eq("company_id", cid!).not("last_appointment_at", "is", null)
          .lt("last_appointment_at", cutoff45)
          .order("last_appointment_at", { ascending: true }),
        // Appointments últimos 30 dias (para ocupação por profissional e dia fraco)
        supabase.from("appointment")
          .select("scheduled_at, professional_id, professional_name, service_id, service_name, price, status, customer_id")
          .eq("company_id", cid!).gte("scheduled_at", cutoff30)
          .neq("status", "cancelado"),
        // Faturamento últimos 6 meses
        supabase.from("appointment")
          .select("scheduled_at, price")
          .eq("company_id", cid!)
          .gte("scheduled_at", cutoff180)
          .in("status", ["concluido", "confirmado", "em_andamento", "agendado"]),
        // Top serviços do mês
        supabase.from("appointment")
          .select("service_name, price, status")
          .eq("company_id", cid!).gte("scheduled_at", monthStart)
          .neq("status", "cancelado"),
        // VIP — top 10 por valor gasto (concluídos)
        supabase.from("appointment")
          .select("customer_id, customer_name, price")
          .eq("company_id", cid!).eq("status", "concluido"),
        supabase.from("professional").select("id, name").eq("company_id", cid!).eq("active", true),
        // Recall mês: clientes contactados
        supabase.from("customer").select("id", { count: "exact", head: true })
          .eq("company_id", cid!).gte("last_recall_at", monthStart),
        // Recall mês: recuperados
        supabase.from("customer").select("id", { count: "exact", head: true })
          .eq("company_id", cid!).gte("recovered_at", monthStart),
      ]);

      const sumidos = sumidosRes.data ?? [];
      const last30 = last30Res.data ?? [];
      const revenue = revenueRes.data ?? [];
      const monthApts = topServicesRes.data ?? [];
      const allCompleted = vipRes.data ?? [];
      const pros = prosRes.data ?? [];

      // Ocupação por profissional (assumindo 8h/dia x 22 dias úteis x 30 min/atendimento = 352 slots)
      const SLOTS_30D = 22 * 16; // 16 slots de 30min em 8h
      const proAgg = new Map<string, { name: string; count: number }>();
      last30.forEach((a: any) => {
        if (!a.professional_id) return;
        const cur = proAgg.get(a.professional_id) ?? { name: a.professional_name ?? "—", count: 0 };
        cur.count += 1;
        proAgg.set(a.professional_id, cur);
      });
      const proOcc = Array.from(proAgg.values())
        .map((p) => ({ ...p, ocupacao: Math.min(1, p.count / SLOTS_30D) }))
        .sort((a, b) => b.ocupacao - a.ocupacao);
      const topPro = proOcc[0];

      // Dia fraco
      const weekdayCount = [0, 0, 0, 0, 0, 0, 0];
      last30.forEach((a: any) => {
        const d = new Date(a.scheduled_at).getDay();
        weekdayCount[d] += 1;
      });
      // Ignora dias com 0 (provavelmente fechado)
      let weakestIdx = -1;
      let weakest = Infinity;
      weekdayCount.forEach((c, i) => { if (c > 0 && c < weakest) { weakest = c; weakestIdx = i; } });
      const diaFraco = weakestIdx >= 0 ? WEEKDAYS[weakestIdx] : null;

      // Receita 6 meses
      const buckets = new Map<string, number>();
      for (let i = 5; i >= 0; i--) {
        const m = som(subMonths(now, i));
        buckets.set(format(m, "yyyy-MM"), 0);
      }
      revenue.forEach((r: any) => {
        const k = format(new Date(r.scheduled_at), "yyyy-MM");
        if (buckets.has(k)) buckets.set(k, (buckets.get(k) ?? 0) + Number(r.price ?? 0));
      });
      const revenueSeries = Array.from(buckets.entries()).map(([k, v]) => ({
        mes: format(new Date(k + "-01"), "MMM", { locale: ptBR }),
        valor: v,
      }));

      // Top 5 serviços do mês
      const svcAgg = new Map<string, { count: number; total: number }>();
      monthApts.forEach((a: any) => {
        const k = a.service_name ?? "—";
        const cur = svcAgg.get(k) ?? { count: 0, total: 0 };
        cur.count += 1;
        cur.total += Number(a.price ?? 0);
        svcAgg.set(k, cur);
      });
      const topServices = Array.from(svcAgg.entries())
        .map(([nome, v]) => ({ nome, ...v }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5);

      // VIPs
      const cAgg = new Map<string, { name: string; total: number; visits: number }>();
      allCompleted.forEach((a: any) => {
        if (!a.customer_id) return;
        const cur = cAgg.get(a.customer_id) ?? { name: a.customer_name ?? "—", total: 0, visits: 0 };
        cur.total += Number(a.price ?? 0);
        cur.visits += 1;
        cAgg.set(a.customer_id, cur);
      });
      const vips = Array.from(cAgg.values()).sort((a, b) => b.total - a.total).slice(0, 10);

      return {
        sumidos,
        topPro,
        diaFraco,
        revenueSeries,
        topServices,
        vips,
        prosCount: pros.length,
        recallSent: recallSentRes.count ?? 0,
        recallRecovered: recallRecoveredRes.count ?? 0,
      };
    },
  });

  const recall = useMutation({
    mutationFn: (ids?: string[]) => recallFn({ data: { companyId: cid!, customerIds: ids } }),
    onSuccess: (r: any) => {
      const sent = r?.sent ?? 0;
      const queued = r?.queued ?? 0;
      if (sent > 0) {
        toast.success(`${sent} mensagem(ns) enviada(s) via WhatsApp/e-mail`);
      } else if (queued > 0) {
        toast.warning(`${queued} mensagem(ns) enfileirada(s), mas nenhuma foi enviada. Verifique o WhatsApp em Configurações.`);
      } else {
        toast.info("Nenhum cliente elegível para campanha no momento.");
      }
      qc.invalidateQueries({ queryKey: ["aig-real", cid] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const saveDays = useMutation({
    mutationFn: (d: number) => updateDaysFn({ data: { companyId: cid!, dias: d } }),
    onSuccess: () => { toast.success("Intervalo atualizado"); qc.invalidateQueries({ queryKey: ["current-company"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const d = data.data;
  const taxaRecuperacao = d && d.recallSent > 0 ? Math.round((d.recallRecovered / d.recallSent) * 100) : 0;
  const companyName = company?.nome_fantasia || company?.name || "sua barbearia";
  const ticketMedio = d?.topServices?.[0] ? d.topServices[0].total / Math.max(1, d.topServices[0].count) : 50;
  const impactEstimate = (d?.sumidos.length ?? 0) * ticketMedio * 0.3;
  const sampleRecallMsg = d?.sumidos[0]
    ? buildRecallMessage(
        d.sumidos[0].name,
        Math.max(
          45,
          Math.floor(
            (Date.now() - new Date(d.sumidos[0].last_appointment_at).getTime()) / 86400_000,
          ),
        ),
        companyName,
      )
    : buildRecallMessage("cliente", 45, companyName);
  const weakDayMsg = d?.diaFraco
    ? buildWeakDayMessage(d.diaFraco, companyName, company?.slug)
    : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Growth"
        description="Oportunidades calculadas a partir dos dados reais da sua barbearia."
      />

      <Card className="text-white border-0" style={{ background: "linear-gradient(135deg, var(--brand), #2C5870)" }}>
        <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm opacity-80">Oportunidade estimada este mês</p>
              <p className="text-2xl sm:text-3xl font-black">{formatBRL(impactEstimate)}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            className="w-full sm:w-auto shrink-0"
            disabled={recall.isPending || !d?.sumidos.length}
            onClick={() => recall.mutate(d!.sumidos.map((c: any) => c.id))}
          >
            {recall.isPending ? "Disparando…" : "Executar todas as ações"}
          </Button>
        </CardContent>
      </Card>

      {/* Retention metrics */}
      <div className="grid md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center"><Send className="w-5 h-5 text-amber-700" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Contactados este mês</p>
              <p className="text-2xl font-bold">{d?.recallSent ?? "—"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center"><UserCheck className="w-5 h-5 text-emerald-700" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Recuperados este mês</p>
              <p className="text-2xl font-bold">{d?.recallRecovered ?? "—"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--brand)]/10 flex items-center justify-center"><Activity className="w-5 h-5 text-[var(--brand)]" /></div>
            <div>
              <p className="text-xs text-muted-foreground">Taxa de recuperação</p>
              <p className="text-2xl font-bold">{taxaRecuperacao}%</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recall config */}
      <Card>
        <CardContent className="p-5 flex flex-wrap items-end gap-3">
          <div>
            <Label className="text-xs">Intervalo ideal entre cortes (dias)</Label>
            <Input
              type="number" min={7} max={180} className="w-28"
              value={recallDias} onChange={(e) => setRecallDias(Number(e.target.value) || 30)}
            />
          </div>
          <Button variant="outline" onClick={() => saveDays.mutate(recallDias)} disabled={saveDays.isPending}>
            Salvar intervalo
          </Button>
          <p className="text-xs text-muted-foreground ml-2">
            A campanha automática roda todo dia às 9h e contacta quem está sem voltar há mais de {recallDias} dias (cooldown de 15 dias por cliente).
          </p>
        </CardContent>
      </Card>

      {/* 3 opportunity cards */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Card 1 — Cliente sumido */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-start gap-3 space-y-0">
            <div className="w-10 h-10 rounded-lg bg-rose-100 flex items-center justify-center shrink-0"><Users className="w-5 h-5 text-rose-700" /></div>
            <div className="flex-1">
              <CardTitle className="text-base">Cliente sumido</CardTitle>
              <Badge className="bg-rose-100 text-rose-700 border-0 mt-1">alta</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">
              Você tem <b>{d?.sumidos.length ?? 0}</b> cliente(s) que não voltam há mais de 45 dias.
              Disparar campanha de retorno pode recuperar até <b>{formatBRL(impactEstimate)}</b>.
            </p>

            {(d?.sumidos ?? []).length > 0 && (
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-[10px] uppercase text-muted-foreground font-semibold mb-2">
                  Clientes ({d!.sumidos.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {d!.sumidos.slice(0, 6).map((c: any) => (
                    <span key={c.id} className="text-xs px-2 py-0.5 rounded-full bg-background border">{c.name}</span>
                  ))}
                  {d!.sumidos.length > 6 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-background border">+{d!.sumidos.length - 6}</span>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50/50 p-3">
              <p className="text-[10px] uppercase text-emerald-700 font-semibold mb-1 flex items-center gap-1">
                <MessageCircle className="w-3 h-3" /> Mensagem WhatsApp (clique para copiar)
              </p>
              <p className="text-sm text-foreground/80 italic leading-relaxed">"{sampleRecallMsg}"</p>
              <Button size="sm" variant="ghost" className="mt-2 h-7 text-xs text-emerald-700 hover:bg-emerald-100" onClick={() => copyText(sampleRecallMsg)}>
                <Copy className="w-3 h-3 mr-1" /> Copiar mensagem
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t">
              <div>
                <p className="text-[10px] uppercase text-muted-foreground">Impacto estimado</p>
                <p className="font-bold text-[var(--brand)]">+{formatBRL(impactEstimate)}</p>
              </div>
              <Button
                size="sm" className="w-full sm:w-auto bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white"
                disabled={recall.isPending || !d?.sumidos.length}
                onClick={() => recall.mutate(d!.sumidos.map((c: any) => c.id))}
              >
                {recall.isPending ? "Disparando…" : `Disparar campanha (${d?.sumidos.length ?? 0})`} <ArrowRight className="w-3 h-3 ml-1" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Card 2 — Profissional cheio */}
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-start gap-3 space-y-0">
            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center shrink-0"><TrendingUp className="w-5 h-5 text-amber-700" /></div>
            <div className="flex-1">
              <CardTitle className="text-base">Profissional cheio</CardTitle>
              <Badge className="bg-amber-100 text-amber-700 border-0 mt-1">media</Badge>
            </div>
          </CardHeader>
          <CardContent>
            {d?.topPro ? (
              <p className="text-sm">
                <b>{d.topPro.name}</b> está com <b>{Math.round(d.topPro.ocupacao * 100)}%</b> de ocupação nos últimos 30 dias.
                {d.topServices[0] ? <> Sugira aumentar o preço do serviço <b>{d.topServices[0].nome}</b>.</> : null}
              </p>
            ) : <p className="text-sm text-muted-foreground">Sem dados de profissional ainda.</p>}
            <p className="text-xs text-muted-foreground mt-3">Insight operacional — ajuste manual em Serviços ou Agenda.</p>
          </CardContent>
        </Card>

        {/* Card 3 — Dia fraco */}
        <Card className="overflow-hidden lg:col-span-2">
          <CardHeader className="flex flex-row items-start gap-3 space-y-0">
            <div className="w-10 h-10 rounded-lg bg-sky-100 flex items-center justify-center shrink-0"><CalendarIcon className="w-5 h-5 text-sky-700" /></div>
            <div className="flex-1">
              <CardTitle className="text-base">Dia fraco</CardTitle>
              <Badge className="bg-sky-100 text-sky-700 border-0 mt-1">baixa</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {d?.diaFraco ? (
              <>
                <p className="text-sm">
                  <b>{d.diaFraco}</b> é seu pior dia nos últimos 30 dias. Crie uma promoção pra puxar movimento.
                </p>
                <div className="rounded-lg border-l-4 border-emerald-500 bg-emerald-50/50 p-3">
                  <p className="text-[10px] uppercase text-emerald-700 font-semibold mb-1 flex items-center gap-1">
                    <MessageCircle className="w-3 h-3" /> Sugestão de mensagem (copiar e enviar)
                  </p>
                  <p className="text-sm text-foreground/80 italic leading-relaxed">"{weakDayMsg}"</p>
                  <Button size="sm" variant="ghost" className="mt-2 h-7 text-xs text-emerald-700 hover:bg-emerald-100" onClick={() => copyText(weakDayMsg)}>
                    <Copy className="w-3 h-3 mr-1" /> Copiar mensagem
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Disparo automático de promoções por horário ainda não está ativo — use a mensagem acima manualmente.</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Ainda não há agendamentos suficientes para identificar.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Revenue chart */}
      <Card>
        <CardHeader><CardTitle className="text-base">Faturamento — últimos 6 meses</CardTitle></CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d?.revenueSeries ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
              <XAxis dataKey="mes" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `R$${Math.round(v / 100) / 10}k`} />
              <Tooltip formatter={(v: any) => formatBRL(Number(v))} />
              <Bar dataKey="valor" fill="var(--brand)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Top services + VIPs */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base">Top 5 serviços do mês</CardTitle></CardHeader>
          <CardContent>
            {(d?.topServices ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem agendamentos este mês.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d!.topServices.map((s, i) => (
                  <li key={s.nome} className="flex items-center justify-between border-b last:border-0 pb-2 last:pb-0">
                    <span><b className="text-muted-foreground mr-2">{i + 1}.</b>{s.nome}</span>
                    <span className="font-semibold text-[var(--brand)]">{formatBRL(s.total)} <span className="text-xs text-muted-foreground font-normal">({s.count}x)</span></span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Crown className="w-4 h-4 text-amber-500" /> Top 10 clientes VIP</CardTitle></CardHeader>
          <CardContent>
            {(d?.vips ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem atendimentos concluídos ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d!.vips.map((v, i) => (
                  <li key={v.name + i} className="flex items-center justify-between border-b last:border-0 pb-2 last:pb-0">
                    <span><b className="text-muted-foreground mr-2">{i + 1}.</b>{v.name} <span className="text-xs text-muted-foreground">· {v.visits} visita(s)</span></span>
                    <span className="font-semibold text-[var(--brand)]">{formatBRL(v.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
