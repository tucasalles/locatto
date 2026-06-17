import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentCompany } from "@/hooks/use-current-company";
import { useAuth } from "@/hooks/use-auth";
import { PageHeader } from "@/components/page-header";
import { BookingLinkCard } from "@/components/booking-link-card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatBRL, maskCEP, maskPhone } from "@/lib/format";
import { PhoneInput } from "@/components/phone-input";
import { ExternalLink, Users, MessageCircle, RefreshCw, QrCode, CheckCircle2, XCircle, Search, Mail } from "lucide-react";
import { PlanUpgradePanel } from "@/components/plan-upgrade-panel";
import { useServerFn } from "@tanstack/react-start";
import {
  createWhatsappInstance,
  getWhatsappQr,
  getWhatsappStatus,
} from "@/lib/whatsapp.functions";
import { getEmailNotificationStatus, sendTenantEmailTest } from "@/lib/email.functions";
import { uploadCompanyLogo } from "@/lib/upload-image";
import { Switch } from "@/components/ui/switch";
import {
  BUSINESS_DAYS,
  defaultBusinessHours,
  parseBusinessHours,
  type BusinessHours,
  type DayHours,
} from "@/lib/business-hours";

export const Route = createFileRoute("/app/configuracoes")({ component: ConfigPage });

function ConfigPage() {
  const { data: company } = useCurrentCompany();
  const [tab, setTab] = useState("empresa");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === "#planos-upgrade") {
      setTab("cobranca");
      window.setTimeout(() => {
        document.getElementById("planos-upgrade")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  }, []);

  return (
    <div>
      <PageHeader title="Configurações" />
      <BookingLinkCard className="mb-6" />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="empresa">Empresa</TabsTrigger>
          <TabsTrigger value="horarios">Horários</TabsTrigger>
          <TabsTrigger value="equipe">Equipe</TabsTrigger>
          <TabsTrigger value="notificacoes">Notificações</TabsTrigger>
          <TabsTrigger value="aparencia">Aparência</TabsTrigger>
          <TabsTrigger value="cobranca">Cobrança</TabsTrigger>
        </TabsList>

        <TabsContent value="empresa"><EmpresaTab /></TabsContent>
        <TabsContent value="horarios"><HorariosTab /></TabsContent>
        <TabsContent value="equipe"><EquipeTab cid={company?.id} /></TabsContent>
        <TabsContent value="notificacoes"><NotificacoesTab cid={company?.id} /></TabsContent>
        <TabsContent value="aparencia"><AparenciaTab /></TabsContent>
        <TabsContent value="cobranca"><CobrancaTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function NotificacoesTab({ cid }: { cid?: string }) {
  const { data: company } = useCurrentCompany();
  return (
    <div className="mt-4 space-y-4 max-w-xl">
      <WhatsappSection cid={cid} />
      <EmailSection cid={cid} companyEmail={company?.email_contato ?? ""} />
    </div>
  );
}

function WhatsappSection({ cid }: { cid?: string }) {
  const qc = useQueryClient();
  const createFn = useServerFn(createWhatsappInstance);
  const qrFn = useServerFn(getWhatsappQr);
  const statusFn = useServerFn(getWhatsappStatus);
  const [qr, setQr] = useState<string | null>(null);

  const status = useQuery({
    queryKey: ["wa-status", cid],
    enabled: !!cid,
    refetchInterval: 5000,
    queryFn: () => statusFn({ data: { companyId: cid! } }),
  });

  const create = useMutation({
    mutationFn: () => createFn({ data: { companyId: cid! } }),
    onSuccess: () => { toast.success("Instância criada"); qc.invalidateQueries({ queryKey: ["wa-status", cid] }); loadQr(); },
    onError: (e: any) => toast.error(e.message),
  });

  const loadQr = async () => {
    if (!cid) return;
    try {
      const r = await qrFn({ data: { companyId: cid } });
      setQr(r.base64 ?? null);
      if (!r.base64) toast.info("QR não disponível. Tente novamente em alguns segundos.");
    } catch (e: any) { toast.error(e.message); }
  };

  const connected = status.data?.connected;
  const state = status.data?.state ?? "—";

  return (
    <Card><CardContent className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <MessageCircle className="w-5 h-5 text-[var(--brand)]" />
        <h3 className="font-semibold">WhatsApp (canal principal)</h3>
      </div>
      <p className="text-sm text-muted-foreground">
        Confirmações e lembretes (24h e 2h antes) são enviados pelo WhatsApp quando conectado.
        É o canal recomendado para o agendamento online.
      </p>

      <div className="flex items-center gap-2 text-sm">
        <span>Status:</span>
        {connected ? (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300"><CheckCircle2 className="w-3 h-3 mr-1" /> Conectado</Badge>
        ) : (
          <Badge variant="outline"><XCircle className="w-3 h-3 mr-1" /> {state}</Badge>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => create.mutate()} disabled={create.isPending || !cid}
          className="bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white">
          {create.isPending ? "Criando…" : "Criar / recriar instância"}
        </Button>
        <Button variant="outline" onClick={loadQr} disabled={!cid}>
          <QrCode className="w-4 h-4 mr-1" /> Gerar QR Code
        </Button>
        <Button variant="ghost" onClick={() => status.refetch()}>
          <RefreshCw className="w-4 h-4 mr-1" /> Atualizar status
        </Button>
      </div>

      {qr && !connected && (
        <div className="p-3 border rounded-md bg-white inline-block">
          <img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR Code WhatsApp" className="w-64 h-64" />
          <p className="text-xs text-center text-muted-foreground mt-2">Abra o WhatsApp → Aparelhos conectados → Conectar aparelho</p>
        </div>
      )}
    </CardContent></Card>
  );
}

function EmailSection({ cid, companyEmail }: { cid?: string; companyEmail: string }) {
  const emailStatusFn = useServerFn(getEmailNotificationStatus);
  const testFn = useServerFn(sendTenantEmailTest);
  const status = useQuery({
    queryKey: ["email-notification-status"],
    queryFn: () => emailStatusFn(),
  });
  const test = useMutation({
    mutationFn: () => testFn({ data: { companyId: cid! } }),
    onSuccess: (r) => toast.success(`Email de teste enviado para ${r.sentTo}`),
    onError: (e: Error) => toast.error(e.message),
  });

  const configured = status.data?.configured;

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-[var(--brand)]" />
          <h3 className="font-semibold">Email (backup)</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Se o cliente informar email no agendamento e o WhatsApp não estiver disponível, o sistema tenta enviar a confirmação por email.
        </p>

        <div className="flex items-center gap-2 text-sm">
          <span>Status na plataforma:</span>
          {configured ? (
            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">
              <CheckCircle2 className="w-3 h-3 mr-1" /> Ativo
            </Badge>
          ) : (
            <Badge variant="outline" className="border-amber-300 text-amber-800 bg-amber-50">
              <XCircle className="w-3 h-3 mr-1" /> Não configurado
            </Badge>
          )}
        </div>

        {configured && status.data?.fromAddress && (
          <p className="text-xs text-muted-foreground">
            Remetente: <span className="font-mono">{status.data.fromAddress}</span>
          </p>
        )}

        {!configured && (
          <div className="rounded-md border border-amber-200 bg-amber-50 text-amber-900 p-3 text-xs">
            O envio por email ainda não foi ativado na plataforma Barb Zap. Enquanto isso, conecte o WhatsApp acima para garantir as confirmações aos clientes.
          </div>
        )}

        <div className="text-sm">
          <span className="text-muted-foreground">Email de contato da barbearia: </span>
          {companyEmail ? (
            <span className="font-medium">{companyEmail}</span>
          ) : (
            <span className="text-amber-700">não cadastrado — preencha na aba Empresa</span>
          )}
        </div>

        <Button
          variant="outline"
          disabled={!cid || !configured || test.isPending}
          onClick={() => test.mutate()}
        >
          {test.isPending ? "Enviando…" : "Enviar email de teste"}
        </Button>
      </CardContent>
    </Card>
  );
}

type EnderecoForm = {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
};

const emptyEndereco = (): EnderecoForm => ({
  cep: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
});

function parseEndereco(raw: unknown): EnderecoForm {
  if (!raw || typeof raw !== "object") return emptyEndereco();
  const e = raw as Record<string, string>;
  return {
    cep: maskCEP(e.cep ?? ""),
    logradouro: e.logradouro ?? "",
    numero: e.numero ?? "",
    complemento: e.complemento ?? "",
    bairro: e.bairro ?? "",
    cidade: e.cidade ?? "",
    uf: (e.uf ?? e.estado ?? "").slice(0, 2).toUpperCase(),
  };
}

function EmpresaTab() {
  const { data: company } = useCurrentCompany();
  const qc = useQueryClient();
  const [cepLoading, setCepLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    nome_fantasia: "",
    telefone_comercial: "",
    whatsapp: "",
    slug: "",
    email_contato: "",
    endereco: emptyEndereco(),
  });

  useEffect(() => {
    if (company) {
      setForm({
        name: company.name ?? "",
        nome_fantasia: company.nome_fantasia ?? "",
        telefone_comercial: maskPhone(company.telefone_comercial ?? ""),
        whatsapp: maskPhone(company.whatsapp ?? ""),
        slug: company.slug ?? "",
        email_contato: (company as any).email_contato ?? "",
        endereco: parseEndereco(company.endereco),
      });
    }
  }, [company]);

  const buscarCEP = async () => {
    const cep = form.endereco.cep.replace(/\D/g, "");
    if (cep.length !== 8) {
      toast.error("CEP inválido");
      return;
    }
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await res.json();
      if (j.erro) {
        toast.error("CEP não encontrado");
        return;
      }
      setForm((f) => ({
        ...f,
        endereco: {
          ...f.endereco,
          cep: maskCEP(cep),
          logradouro: j.logradouro ?? f.endereco.logradouro,
          bairro: j.bairro ?? f.endereco.bairro,
          cidade: j.localidade ?? f.endereco.cidade,
          uf: (j.uf ?? f.endereco.uf).toUpperCase(),
        },
      }));
    } catch {
      toast.error("Não foi possível buscar o CEP");
    } finally {
      setCepLoading(false);
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!company?.id) throw new Error("Sem empresa");
      const { error } = await supabase
        .from("company")
        .update({
          name: form.name,
          nome_fantasia: form.nome_fantasia,
          telefone_comercial: form.telefone_comercial,
          whatsapp: form.whatsapp,
          slug: form.slug,
          email_contato: form.email_contato,
          endereco: form.endereco,
        })
        .eq("id", company.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["current-company"] }); toast.success("Salvo"); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Card className="mt-4"><CardContent className="p-6 space-y-3 max-w-2xl">
      <div><Label>Razão social</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div><Label>Nome fantasia</Label><Input value={form.nome_fantasia} onChange={(e) => setForm({ ...form, nome_fantasia: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><Label>Email contato</Label><Input type="email" value={form.email_contato} onChange={(e) => setForm({ ...form, email_contato: e.target.value })} /></div>
        <div><Label>Telefone</Label><PhoneInput value={form.telefone_comercial} onValueChange={(telefone_comercial) => setForm({ ...form, telefone_comercial })} placeholder="(11) 3333-4444" /></div>
      </div>
      <div><Label>WhatsApp</Label><PhoneInput value={form.whatsapp} onValueChange={(whatsapp) => setForm({ ...form, whatsapp })} /></div>

      <div className="pt-2 border-t">
        <p className="text-sm font-medium mb-3">Endereço da barbearia</p>
        <p className="text-xs text-muted-foreground mb-3">
          Aparece nas mensagens de confirmação e lembretes enviados aos clientes.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          <div className="sm:col-span-2">
            <Label>CEP</Label>
            <div className="flex gap-2 mt-1">
              <Input
                value={form.endereco.cep}
                onChange={(e) =>
                  setForm({
                    ...form,
                    endereco: { ...form.endereco, cep: maskCEP(e.target.value) },
                  })
                }
                placeholder="00000-000"
              />
              <Button type="button" variant="outline" onClick={buscarCEP} disabled={cepLoading}>
                <Search className="w-4 h-4 sm:mr-1" />
                <span className="hidden sm:inline">{cepLoading ? "…" : "Buscar"}</span>
              </Button>
            </div>
          </div>
          <div className="sm:col-span-3">
            <Label>Logradouro</Label>
            <Input
              className="mt-1"
              value={form.endereco.logradouro}
              onChange={(e) =>
                setForm({ ...form, endereco: { ...form.endereco, logradouro: e.target.value } })
              }
            />
          </div>
          <div>
            <Label>Número</Label>
            <Input
              className="mt-1"
              value={form.endereco.numero}
              onChange={(e) =>
                setForm({ ...form, endereco: { ...form.endereco, numero: e.target.value } })
              }
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Complemento</Label>
            <Input
              className="mt-1"
              value={form.endereco.complemento}
              onChange={(e) =>
                setForm({ ...form, endereco: { ...form.endereco, complemento: e.target.value } })
              }
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Bairro</Label>
            <Input
              className="mt-1"
              value={form.endereco.bairro}
              onChange={(e) =>
                setForm({ ...form, endereco: { ...form.endereco, bairro: e.target.value } })
              }
            />
          </div>
          <div className="sm:col-span-1">
            <Label>Cidade</Label>
            <Input
              className="mt-1"
              value={form.endereco.cidade}
              onChange={(e) =>
                setForm({ ...form, endereco: { ...form.endereco, cidade: e.target.value } })
              }
            />
          </div>
          <div>
            <Label>UF</Label>
            <Input
              className="mt-1"
              maxLength={2}
              value={form.endereco.uf}
              onChange={(e) =>
                setForm({
                  ...form,
                  endereco: { ...form.endereco, uf: e.target.value.toUpperCase() },
                })
              }
            />
          </div>
        </div>
      </div>

      <div>
        <Label>Slug público</Label>
        <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
        {form.slug && (
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <ExternalLink className="w-3 h-3" />
            <Link to="/agendar/$slug" params={{ slug: form.slug }} className="text-[var(--brand)] hover:underline">
              /agendar/{form.slug}
            </Link>
          </p>
        )}
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}
        className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90">Salvar</Button>
    </CardContent></Card>
  );
}

function HorariosTab() {
  const { data: company } = useCurrentCompany();
  const qc = useQueryClient();
  const [hours, setHours] = useState<BusinessHours>(defaultBusinessHours());

  useEffect(() => {
    if (company) setHours(parseBusinessHours(company.business_hours));
  }, [company]);

  const setDayHours = (key: string, patch: Partial<DayHours>) =>
    setHours((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  const save = useMutation({
    mutationFn: async () => {
      if (!company?.id) throw new Error("Sem empresa");
      const { error } = await supabase
        .from("company")
        .update({ business_hours: hours })
        .eq("id", company.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["current-company"] });
      toast.success("Horários salvos");
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Horário de funcionamento</CardTitle>
        <p className="text-sm text-muted-foreground">
          Define os dias e horários disponíveis no agendamento online.
        </p>
      </CardHeader>
      <CardContent className="space-y-3 max-w-2xl">
        {BUSINESS_DAYS.map((d) => {
          const h = hours[d.key];
          return (
            <div
              key={d.key}
              className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 p-3 rounded-lg border"
            >
              <span className="text-sm font-medium sm:w-24">{d.label}</span>
              <div className="flex items-center gap-2 sm:w-28">
                <Switch checked={h.open} onCheckedChange={(v) => setDayHours(d.key, { open: v })} />
                <span className="text-xs text-muted-foreground">{h.open ? "Aberto" : "Fechado"}</span>
              </div>
              <div className="flex items-center gap-2 flex-1">
                <Input
                  type="time"
                  value={h.from}
                  disabled={!h.open}
                  onChange={(e) => setDayHours(d.key, { from: e.target.value })}
                  className="flex-1"
                />
                <span className="text-sm text-muted-foreground shrink-0">até</span>
                <Input
                  type="time"
                  value={h.to}
                  disabled={!h.open}
                  onChange={(e) => setDayHours(d.key, { to: e.target.value })}
                  className="flex-1"
                />
              </div>
            </div>
          );
        })}
        <Button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90"
        >
          Salvar horários
        </Button>
      </CardContent>
    </Card>
  );
}

function EquipeTab({ cid }: { cid?: string }) {
  const { data = [] } = useQuery({
    queryKey: ["team-config", cid],
    enabled: !!cid,
    queryFn: async () =>
      (await supabase.from("company_user").select("*").eq("company_id", cid!).order("created_at")).data ?? [],
  });
  return (
    <Card className="mt-4"><CardContent className="p-6 space-y-3">
      <div className="flex justify-between items-center">
        <div>
          <p className="font-semibold">Equipe</p>
          <p className="text-xs text-muted-foreground">Gerencie convites e papéis em /app/Equipe</p>
        </div>
        <Link to="/app/equipe">
          <Button variant="outline" size="sm"><Users className="w-3.5 h-3.5 mr-1" /> Abrir Equipe</Button>
        </Link>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead><TableHead>Email</TableHead>
            <TableHead>Papel</TableHead><TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data as any[]).length === 0 && (
            <TableRow><TableCell colSpan={4} className="text-sm text-muted-foreground text-center">Sem membros cadastrados.</TableCell></TableRow>
          )}
          {(data as any[]).map((u) => (
            <TableRow key={u.id}>
              <TableCell>{u.nome || "—"}</TableCell>
              <TableCell>{u.email}</TableCell>
              <TableCell><Badge variant="outline">{u.role}</Badge></TableCell>
              <TableCell>
                {u.convite_aceito || u.user_id
                  ? <Badge className="bg-emerald-100 text-emerald-700">Ativo</Badge>
                  : <Badge variant="secondary">Pendente</Badge>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </CardContent></Card>
  );
}

function AparenciaTab() {
  const { data: company } = useCurrentCompany();
  const qc = useQueryClient();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [color, setColor] = useState("#1B3A4B");
  const [logo, setLogo] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);

  useEffect(() => {
    if (company) {
      setColor(company.primary_color ?? "#1B3A4B");
      setLogo(company.logo_url ?? "");
      setLogoFile(null);
    }
  }, [company]);

  const save = useMutation({
    mutationFn: async () => {
      if (!company?.id) throw new Error("Sem empresa");
      let logoUrl: string | null;
      if (logoFile) {
        logoUrl = await uploadCompanyLogo(company.id, logoFile);
      } else if (!logo) {
        logoUrl = null;
      } else if (logo.startsWith("blob:")) {
        logoUrl = company.logo_url ?? null;
      } else {
        logoUrl = logo;
      }
      const { error } = await supabase
        .from("company")
        .update({ primary_color: color, logo_url: logoUrl })
        .eq("id", company.id);
      if (error) throw error;
      if (logoUrl) setLogo(logoUrl);
      setLogoFile(null);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["current-company"] });
      toast.success("Aparência atualizada");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const previewLogo = logo;

  return (
    <Card className="mt-4"><CardContent className="p-6 space-y-4 max-w-2xl">
      <div>
        <Label>Cor primária</Label>
        <div className="flex gap-2 items-center mt-1">
          <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-16 h-10 p-1" />
          <Input value={color} onChange={(e) => setColor(e.target.value)} className="font-mono" />
        </div>
      </div>
      <div>
        <Label>Logo da barbearia</Label>
        <div className="flex items-start gap-4 mt-1">
          {previewLogo ? (
            <img src={previewLogo} alt="" className="w-20 h-20 rounded-md border object-cover bg-white shrink-0" />
          ) : (
            <div className="w-20 h-20 rounded-md border bg-muted shrink-0" />
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                Escolher imagem
              </Button>
              {previewLogo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setLogo("");
                    setLogoFile(null);
                  }}
                >
                  Remover
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">JPG, PNG, WebP ou GIF até 5 MB. Aparece na página pública de agendamento.</p>
          </div>
        </div>
        <input
          ref={logoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            if (file) {
              setLogoFile(file);
              setLogo(URL.createObjectURL(file));
            }
            e.target.value = "";
          }}
        />
      </div>
      <div className="p-4 rounded-md border flex items-center gap-3" style={{ backgroundColor: color, color: "#fff" }}>
        {previewLogo && (
          <img src={previewLogo} alt="" className="w-10 h-10 rounded-md object-cover bg-white/90" />
        )}
        <div>
          <p className="font-semibold">Preview header</p>
          <p className="text-xs opacity-80">Assim ficará a página pública de agendamento.</p>
        </div>
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}
        className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90">Salvar aparência</Button>
    </CardContent></Card>
  );
}

function CobrancaTab() {
  const { data: company } = useCurrentCompany();
  const { user, isSuperAdmin } = useAuth();
  const currentCiclo = (company?.ciclo === "anual" ? "anual" : "mensal") as "mensal" | "anual";
  return (
    <div className="mt-4 space-y-4">
      <PlanUpgradePanel currentPlanId={company?.plano} currentCiclo={currentCiclo} />
      <Card><CardContent className="p-6 space-y-3 max-w-2xl">
        <div className="grid grid-cols-2 gap-4">
          <div><Label className="text-muted-foreground text-xs">Plano</Label>
            <p className="text-lg font-semibold capitalize">{company?.plano ?? "—"}</p></div>
          <div><Label className="text-muted-foreground text-xs">Status</Label>
            <p><Badge variant="outline">{company?.status_cobranca}</Badge></p></div>
          <div><Label className="text-muted-foreground text-xs">Ciclo</Label>
            <p>{company?.ciclo}</p></div>
          <div><Label className="text-muted-foreground text-xs">Valor mensal</Label>
            <p>R$ {Number(company?.valor_mensal ?? 0).toFixed(2)}</p></div>
          <div><Label className="text-muted-foreground text-xs">Trial até</Label>
            <p>{company?.trial_ate ? format(parseISO(company.trial_ate), "dd/MM/yyyy") : "—"}</p></div>
          <div><Label className="text-muted-foreground text-xs">Próximo vencimento</Label>
            <p>{company?.proximo_vencimento ? format(parseISO(company.proximo_vencimento), "dd/MM/yyyy") : "—"}</p></div>
        </div>
        <p className="text-xs text-muted-foreground pt-3">
          Conta logada: {user?.email} {isSuperAdmin && <Badge className="ml-2 bg-red-100 text-red-700">super admin</Badge>}
        </p>
      </CardContent></Card>
      {company?.id && <InvoicesList companyId={company.id} />}
    </div>
  );
}

function InvoicesList({ companyId }: { companyId: string }) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["invoices", companyId],
    queryFn: async () =>
      (await supabase.from("invoice_simulated").select("*").eq("company_id", companyId)
        .order("reference_month", { ascending: false }).limit(12)).data ?? [],
  });

  return (
    <Card>
      <CardContent className="p-6">
        <h3 className="font-semibold mb-3">Últimas 12 faturas</h3>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma fatura emitida ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mês de referência</TableHead>
                <TableHead>Vencimento</TableHead>
                <TableHead>Valor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Pago em</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data as any[]).map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="capitalize">{format(parseISO(inv.reference_month), "MMMM 'de' yyyy", { locale: ptBR })}</TableCell>
                  <TableCell>{format(parseISO(inv.due_date), "dd/MM/yyyy")}</TableCell>
                  <TableCell>{formatBRL(inv.amount)}</TableCell>
                  <TableCell><InvoiceStatus status={inv.status} /></TableCell>
                  <TableCell>{inv.paid_at ? format(parseISO(inv.paid_at), "dd/MM/yyyy") : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function InvoiceStatus({ status }: { status: string }) {
  const map: Record<string, string> = {
    pago: "bg-emerald-100 text-emerald-700",
    pendente: "bg-amber-100 text-amber-700",
    vencido: "bg-red-100 text-red-700",
    cancelado: "bg-muted text-muted-foreground",
  };
  return <Badge className={`${map[status] ?? "bg-muted"} hover:${map[status] ?? "bg-muted"}`}>{status}</Badge>;
}
