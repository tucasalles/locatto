import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mail, ExternalLink, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { sendBrandEmail } from "@/lib/email-client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getEvolutionSettings, saveEvolutionSettings, triggerProcessNow } from "@/lib/whatsapp.functions";
import { getEmailSettings, saveEmailSettings } from "@/lib/email.functions";
import { supabase } from "@/integrations/supabase/client";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/master/configuracoes")({ component: ConfigPage });

function ConfigPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" description="Integrações e infraestrutura da plataforma" />

      <PlansCard />

      <EvolutionCard />

      <EmailCard />
    </div>
  );
}

function EvolutionCard() {
  const qc = useQueryClient();
  const getFn = useServerFn(getEvolutionSettings);
  const saveFn = useServerFn(saveEvolutionSettings);
  const procFn = useServerFn(triggerProcessNow);
  const { data } = useQuery({ queryKey: ["evo-settings"], queryFn: () => getFn() });
  const [url, setUrl] = useState("");
  const [apiKey, setApiKey] = useState("");

  useEffect(() => {
    if (data) { setUrl(data.url ?? ""); setApiKey(data.apiKey ?? ""); }
  }, [data]);

  const save = useMutation({
    mutationFn: () => saveFn({ data: { url, apiKey } }),
    onSuccess: () => { toast.success("Configuração salva"); qc.invalidateQueries({ queryKey: ["evo-settings"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const runNow = useMutation({
    mutationFn: () => procFn(),
    onSuccess: (r: any) => toast.success(`Processamento disparado (${r?.queued ?? 0} pendentes)`),
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5" style={{ color: "#1B3A4B" }} />
          Evolution API (WhatsApp)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm max-w-2xl">
        <p className="text-muted-foreground text-xs">
          Configure os dados globais da Evolution API. Cada barbearia cria a própria instância em Configurações → WhatsApp.
        </p>
        <div>
          <Label>URL base da Evolution API</Label>
          <Input placeholder="https://evolution.seudominio.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div>
          <Label>API Key global</Label>
          <Input type="password" placeholder="••••••••" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button onClick={() => save.mutate()} disabled={save.isPending}
            className="bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white">
            {save.isPending ? "Salvando…" : "Salvar"}
          </Button>
          <Button variant="outline" onClick={() => runNow.mutate()} disabled={runNow.isPending}>
            Processar fila agora
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          A rotina automática roda a cada 5 minutos e dispara os lembretes pendentes (confirmação, 24h e 2h antes).
        </p>
      </CardContent>
    </Card>
  );
}

function EmailCard() {
  const qc = useQueryClient();
  const getFn = useServerFn(getEmailSettings);
  const saveFn = useServerFn(saveEmailSettings);
  const { data } = useQuery({ queryKey: ["email-settings"], queryFn: () => getFn() });
  const [apiKey, setApiKey] = useState("");
  const [from, setFrom] = useState("Barb Zap <noreply@barbzap.app.br>");
  const [testEmail, setTestEmail] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (data) {
      setApiKey(data.apiKey ?? "");
      setFrom(data.from ?? "Barb Zap <noreply@barbzap.app.br>");
    }
  }, [data]);

  const save = useMutation({
    mutationFn: () => saveFn({ data: { apiKey, from } }),
    onSuccess: () => { toast.success("Email configurado"); qc.invalidateQueries({ queryKey: ["email-settings"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const sendTest = async () => {
    if (!testEmail.includes("@")) return toast.error("Email inválido");
    if (!apiKey.trim()) return toast.error("Salve a chave Resend antes de testar");
    setSending(true);
    const ok = await sendBrandEmail({
      tipo: "confirmacao_agendamento",
      destinatario_email: testEmail,
      destinatario_nome: "Teste",
      dados: {
        nome_barbearia: "Barbearia Exemplo",
        servico: "Corte",
        profissional: "João",
        data_hora_formatada: "Hoje às 11:00",
        mensagem_livre: "Email de teste das notificações Barb Zap.",
      },
    });
    if (ok) toast.success("Email de teste enviado!");
    setSending(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="w-5 h-5" style={{ color: "#1B3A4B" }} />
          Email transacional (Resend)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm max-w-xl">
        <p className="text-muted-foreground">
          Usado como <b>backup</b> quando o WhatsApp não está conectado: confirmações de agendamento, convites e credenciais.
          As barbearias veem o status em Configurações → Notificações.
        </p>
        <div>
          <Label>Chave API Resend</Label>
          <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="re_..." />
        </div>
        <div>
          <Label>Remetente (from)</Label>
          <Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Barb Zap <noreply@seudominio.com>" />
          <p className="text-xs text-muted-foreground mt-1">Use um domínio verificado no Resend.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save.mutate()} disabled={save.isPending} className="bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white">
            {save.isPending ? "Salvando…" : "Salvar"}
          </Button>
          <a href="https://resend.com/signup" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline self-center">
            Criar conta Resend <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <div className="border-t pt-4">
          <Label>Testar envio</Label>
          <div className="flex gap-2 mt-1.5">
            <Input type="email" placeholder="voce@email.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
            <Button variant="outline" onClick={sendTest} disabled={sending}>{sending ? "Enviando…" : "Enviar teste"}</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

type PlanFeatures = {
  ai_growth: boolean;
  whatsapp: boolean;
  relatorios_avancados: boolean;
  multi_unidade: boolean;
  white_label: boolean;
};

type PlanConfig = {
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

const DEFAULT_FEATURES: PlanFeatures = { ai_growth: true, whatsapp: true, relatorios_avancados: true, multi_unidade: true, white_label: true };

const DEFAULT_PLANS: PlanConfig[] = [
  { id: "starter", nome: "Starter", descricao: "Para começar", valor_mensal: 49, valor_anual: 470, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Agenda\nClientes\nServiços", max_profissionais: 2, max_servicos: 10, max_usuarios_equipe: 2, features: { ai_growth: false, whatsapp: false, relatorios_avancados: false, multi_unidade: false, white_label: false } },
  { id: "pro", nome: "Pro", descricao: "Mais popular", valor_mensal: 99, valor_anual: 950, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Tudo do Starter\nFinanceiro\nRelatórios\nWhatsApp", max_profissionais: 8, max_servicos: 50, max_usuarios_equipe: 5, features: { ai_growth: false, whatsapp: true, relatorios_avancados: true, multi_unidade: false, white_label: false } },
  { id: "premium", nome: "Premium", descricao: "Para crescer", valor_mensal: 199, valor_anual: 1900, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Tudo do Pro\nIA Growth\nMulti-unidade\nSuporte prioritário", max_profissionais: 0, max_servicos: 0, max_usuarios_equipe: 0, features: { ai_growth: true, whatsapp: true, relatorios_avancados: true, multi_unidade: true, white_label: true } },
];

function PlansCard() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["app-plans"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_config").select("id, system_settings").limit(1).maybeSingle();
      if (error) throw error;
      const plans = (data?.system_settings as any)?.plans as PlanConfig[] | undefined;
      const settings = (data?.system_settings as any) ?? {};
      return {
        id: data?.id as string,
        plans: plans?.length ? plans : DEFAULT_PLANS,
        settings,
        publicBaseUrl: settings.public_base_url ?? "",
      };
    },
  });

  const normalize = (p: any): PlanConfig => ({
    id: p.id ?? "",
    nome: p.nome ?? "",
    descricao: p.descricao ?? "",
    valor_mensal: Number(p.valor_mensal ?? 0),
    valor_anual: Number(p.valor_anual ?? 0),
    checkout_url_mensal: p.checkout_url_mensal ?? "",
    checkout_url_anual: p.checkout_url_anual ?? "",
    recursos: p.recursos ?? "",
    max_profissionais: Number(p.max_profissionais ?? 0),
    max_servicos: Number(p.max_servicos ?? 0),
    max_usuarios_equipe: Number(p.max_usuarios_equipe ?? 0),
    features: { ...DEFAULT_FEATURES, ...(p.features ?? {}) },
  });

  const [plans, setPlans] = useState<PlanConfig[]>(DEFAULT_PLANS);
  const [publicBaseUrl, setPublicBaseUrl] = useState("");
  useEffect(() => {
    if (data?.plans) setPlans(data.plans.map(normalize));
    if (data?.publicBaseUrl !== undefined) setPublicBaseUrl(data.publicBaseUrl);
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!data?.id) throw new Error("Configuração não encontrada");
      const next = { ...(data.settings || {}), plans, public_base_url: publicBaseUrl.trim() };
      const { error } = await supabase.from("app_config").update({ system_settings: next }).eq("id", data.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Planos salvos"); qc.invalidateQueries({ queryKey: ["app-plans"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const update = (i: number, patch: Partial<PlanConfig>) => {
    setPlans((p) => p.map((pl, idx) => (idx === i ? { ...pl, ...patch } : pl)));
  };
  const updateFeature = (i: number, key: keyof PlanFeatures, value: boolean) => {
    setPlans((p) => p.map((pl, idx) => (idx === i ? { ...pl, features: { ...pl.features, [key]: value } } : pl)));
  };
  const remove = (i: number) => setPlans((p) => p.filter((_, idx) => idx !== i));
  const add = () => setPlans((p) => [...p, normalize({ id: `plano-${Date.now()}`, nome: "Novo plano" })]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="w-5 h-5" style={{ color: "#1B3A4B" }} />
          Planos e checkout
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground text-xs">
          Configure os planos exibidos na landing page, na aba Cobrança do tenant e os links de checkout (Stripe, Paddle, Hotmart, etc.) para cada ciclo.
          Sem link de checkout, o tenant verá &quot;Checkout não configurado&quot; e o super admin pode migrar o plano manualmente em Barbearias.
        </p>

        <div className="max-w-xl">
          <Label className="text-xs">URL pública do app (links de confirmação de agendamento)</Label>
          <Input
            placeholder="https://barbzap.app.br"
            value={publicBaseUrl}
            onChange={(e) => setPublicBaseUrl(e.target.value)}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Usada nas mensagens de WhatsApp/e-mail. Deve ser a mesma de <code>PUBLIC_BASE_URL</code> no deploy.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan, i) => (
            <div key={i} className="border rounded-lg p-4 space-y-3 bg-card">
              <div className="flex items-center justify-between gap-2">
                <Input value={plan.nome} onChange={(e) => update(i, { nome: e.target.value })} className="font-semibold" />
                <Button variant="ghost" size="icon" onClick={() => remove(i)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
              </div>
              <div>
                <Label className="text-xs">Identificador</Label>
                <Input value={plan.id} onChange={(e) => update(i, { id: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs">Descrição</Label>
                <Input value={plan.descricao} onChange={(e) => update(i, { descricao: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">R$ / mês</Label>
                  <Input type="number" value={plan.valor_mensal} onChange={(e) => update(i, { valor_mensal: Number(e.target.value) })} />
                </div>
                <div>
                  <Label className="text-xs">R$ / ano</Label>
                  <Input type="number" value={plan.valor_anual} onChange={(e) => update(i, { valor_anual: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <Label className="text-xs">Link de checkout (mensal)</Label>
                <Input placeholder="https://..." value={plan.checkout_url_mensal} onChange={(e) => update(i, { checkout_url_mensal: e.target.value })} />
              </div>
              <div>
                <Label className="text-xs">Link de checkout (anual)</Label>
                <Input placeholder="https://..." value={plan.checkout_url_anual} onChange={(e) => update(i, { checkout_url_anual: e.target.value })} />
              </div>
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">Limites (0 = ilimitado)</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">Profissionais</Label>
                    <Input type="number" min={0} value={plan.max_profissionais} onChange={(e) => update(i, { max_profissionais: Number(e.target.value) || 0 })} />
                  </div>
                  <div>
                    <Label className="text-xs">Serviços</Label>
                    <Input type="number" min={0} value={plan.max_servicos} onChange={(e) => update(i, { max_servicos: Number(e.target.value) || 0 })} />
                  </div>
                  <div>
                    <Label className="text-xs">Equipe</Label>
                    <Input type="number" min={0} value={plan.max_usuarios_equipe} onChange={(e) => update(i, { max_usuarios_equipe: Number(e.target.value) || 0 })} />
                  </div>
                </div>
              </div>
              <div className="border-t pt-3 space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">Funcionalidades</div>
                {([
                  ["ai_growth", "AI Growth"],
                  ["whatsapp", "WhatsApp / lembretes"],
                  ["relatorios_avancados", "Relatórios avançados"],
                  ["multi_unidade", "Multi-unidade"],
                  ["white_label", "White-label"],
                ] as [keyof PlanFeatures, string][]).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between">
                    <Label className="text-xs cursor-pointer">{label}</Label>
                    <Switch checked={plan.features[key]} onCheckedChange={(v) => updateFeature(i, key, v)} />
                  </div>
                ))}
              </div>
              <div>
                <Label className="text-xs">Recursos exibidos na landing (um por linha)</Label>
                <Textarea rows={4} value={plan.recursos} onChange={(e) => update(i, { recursos: e.target.value })} />
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <Button variant="outline" onClick={add}><Plus className="w-4 h-4 mr-1" /> Adicionar plano</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}
            className="bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white">
            {save.isPending ? "Salvando…" : "Salvar planos"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
