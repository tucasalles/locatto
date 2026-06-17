import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getAppPlans } from "@/lib/plans.functions";
import { updateCompanyPlan } from "@/lib/billing.functions";
import { KNOWN_PLAN_IDS, monthlyBillingValue } from "@/lib/plans.shared";
import { formatBRL } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import {
  Trash2, MoreHorizontal, KeyRound, Link as LinkIcon, Copy, Check, AlertTriangle, CreditCard,
} from "lucide-react";
import { sendBrandEmail } from "@/lib/email-client";

export const Route = createFileRoute("/master/listaBarbearias")({ component: ListaPage });

function ListaPage() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["all-companies"],
    queryFn: async () =>
      (await supabase.from("company").select("*").order("created_at", { ascending: false })).data ?? [],
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status_cobranca }: any) => {
      const { error } = await supabase.from("company").update({ status_cobranca }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["all-companies"] }); toast.success("Status atualizado"); },
    onError: (e: any) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("company").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["all-companies"] }); toast.success("Removida"); },
    onError: (e: any) => toast.error(e.message),
  });

  // ----- estados para reset de senha -----
  const [resetTarget, setResetTarget] = useState<any | null>(null);
  const [resetting, setResetting] = useState(false);
  const [creds, setCreds] = useState<{
    email: string; tempPassword: string; companyName: string; slug?: string | null;
  } | null>(null);
  const [copied, setCopied] = useState<"email" | "pwd" | "both" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [planTarget, setPlanTarget] = useState<any | null>(null);

  const getPlansFn = useServerFn(getAppPlans);
  const changePlanFn = useServerFn(updateCompanyPlan);
  const { data: catalog = [] } = useQuery({
    queryKey: ["app-plans-catalog"],
    queryFn: () => getPlansFn(),
  });

  const [planForm, setPlanForm] = useState({
    plano: "starter",
    ciclo: "mensal" as "mensal" | "anual",
    status_cobranca: "" as "" | "trial" | "ativo" | "inadimplente" | "suspenso" | "cancelado",
  });

  useEffect(() => {
    if (!planTarget) return;
    setPlanForm({
      plano: planTarget.plano ?? "starter",
      ciclo: planTarget.ciclo === "anual" ? "anual" : "mensal",
      status_cobranca: planTarget.status_cobranca ?? "",
    });
  }, [planTarget]);

  const changePlan = useMutation({
    mutationFn: async () => {
      if (!planTarget?.id) throw new Error("Barbearia não selecionada");
      return changePlanFn({
        data: {
          company_id: planTarget.id,
          plano: planForm.plano as "starter" | "pro" | "premium",
          ciclo: planForm.ciclo,
          ...(planForm.status_cobranca ? { status_cobranca: planForm.status_cobranca } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success("Plano atualizado");
      qc.invalidateQueries({ queryKey: ["all-companies"] });
      setPlanTarget(null);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const assignablePlans = catalog.filter((p) => KNOWN_PLAN_IDS.includes(p.id as (typeof KNOWN_PLAN_IDS)[number]));
  const selectedCatalogPlan = assignablePlans.find((p) => p.id === planForm.plano);
  const previewValor = selectedCatalogPlan
    ? monthlyBillingValue(selectedCatalogPlan, planForm.ciclo)
    : 0;

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const copy = async (text: string, key: "email" | "pwd" | "both") => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const copyBookingLink = async (slug: string | null | undefined) => {
    if (!slug) { toast.error("Esta barbearia ainda não tem slug definido"); return; }
    await navigator.clipboard.writeText(`${origin}/agendar/${slug}`);
    toast.success("Link de agendamento copiado!");
  };

  const confirmReset = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const { data, error } = await supabase.functions.invoke("resetar-senha-admin", {
        body: { company_id: resetTarget.id },
      });
      if (error || (data as any)?.error) {
        throw new Error((data as any)?.error ?? error?.message ?? "Falha ao resetar senha");
      }
      const email = (data as any).admin_email as string;
      const pwd = (data as any).senha_temporaria as string;
      const companyName = resetTarget.nome_fantasia || resetTarget.name;
      const slug = resetTarget.slug;
      setCreds({ email, tempPassword: pwd, companyName, slug });
      setResetTarget(null);

      // dispara email com assunto adaptado (não bloqueia)
      void sendBrandEmail({
        tipo: "credenciais_admin",
        destinatario_email: email,
        destinatario_nome: companyName,
        dados: {
          email_login: email,
          senha_temporaria: pwd,
          link_painel: `${origin}/app/dashboard`,
          link_agendamento: slug ? `${origin}/agendar/${slug}` : undefined,
          nome_barbearia: `${companyName} — Sua senha foi redefinida`,
        },
      });
    } catch (e: any) {
      toast.error(e.message ?? "Erro ao resetar senha");
    } finally {
      setResetting(false);
    }
  };

  const whatsAppText = creds
    ? `Olá! Sua senha de acesso à Barb Zap foi redefinida.\n\nPainel: ${origin}/login\nEmail: ${creds.email}\nSenha temporária: ${creds.tempPassword}\n\nNo primeiro login você precisará trocar a senha.`
    : "";

  return (
    <div>
      <PageHeader title="Barbearias" description="Todas as contas do sistema" />
      <DataTable
        data={data as any[]}
        searchableKeys={["name", "nome_fantasia", "slug", "email_contato"]}
        columns={[
          { key: "name", header: "Nome", render: (r) => r.nome_fantasia || r.name },
          { key: "slug", header: "Slug" },
          {
            key: "plano", header: "Plano",
            render: (r) => (
              <Button
                variant="link"
                className="h-auto p-0 capitalize font-medium"
                onClick={() => setPlanTarget(r)}
              >
                {r.plano}
              </Button>
            ),
          },
          {
            key: "status_cobranca", header: "Status",
            render: (r) => (
              <Select value={r.status_cobranca} onValueChange={(v) => updateStatus.mutate({ id: r.id, status_cobranca: v })}>
                <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial">trial</SelectItem>
                  <SelectItem value="ativo">ativo</SelectItem>
                  <SelectItem value="atrasado">atrasado</SelectItem>
                  <SelectItem value="cancelado">cancelado</SelectItem>
                </SelectContent>
              </Select>
            ),
          },
          { key: "created_at", header: "Criada", render: (r) => format(parseISO(r.created_at), "dd/MM/yyyy") },
          {
            key: "actions", header: "", className: "text-right",
            render: (r) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost"><MoreHorizontal className="w-4 h-4" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setResetTarget(r)}>
                    <KeyRound className="w-4 h-4 mr-2" /> Resetar senha do admin
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => copyBookingLink(r.slug)}>
                    <LinkIcon className="w-4 h-4 mr-2" /> Copiar link de agendamento
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setPlanTarget(r)}>
                    <CreditCard className="w-4 h-4 mr-2" /> Migrar plano
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setDeleteTarget(r)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" /> Remover barbearia
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          },
        ]}
      />

      {/* Migrar plano */}
      <Dialog open={!!planTarget} onOpenChange={(o) => { if (!o) setPlanTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Migrar plano</DialogTitle>
            <DialogDescription>
              {planTarget && (
                <>Alterar plano de <b>{planTarget.nome_fantasia || planTarget.name}</b>. O valor mensal de referência é atualizado conforme o catálogo em Master → Configurações.</>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Plano</Label>
              <Select value={planForm.plano} onValueChange={(v) => setPlanForm((f) => ({ ...f, plano: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {assignablePlans.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Ciclo</Label>
              <Select value={planForm.ciclo} onValueChange={(v) => setPlanForm((f) => ({ ...f, ciclo: v as "mensal" | "anual" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="mensal">Mensal</SelectItem>
                  <SelectItem value="anual">Anual</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status de cobrança (opcional)</Label>
              <Select
                value={planForm.status_cobranca || "__keep__"}
                onValueChange={(v) => setPlanForm((f) => ({
                  ...f,
                  status_cobranca: v === "__keep__" ? "" : v as typeof f.status_cobranca,
                }))}
              >
                <SelectTrigger><SelectValue placeholder="Manter atual" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__keep__">Manter atual ({planTarget?.status_cobranca ?? "—"})</SelectItem>
                  <SelectItem value="trial">trial</SelectItem>
                  <SelectItem value="ativo">ativo</SelectItem>
                  <SelectItem value="inadimplente">inadimplente</SelectItem>
                  <SelectItem value="suspenso">suspenso</SelectItem>
                  <SelectItem value="cancelado">cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {selectedCatalogPlan && (
              <div className="rounded-md border bg-muted/40 p-3 text-sm">
                <p className="text-muted-foreground text-xs">Valor mensal de referência</p>
                <p className="font-semibold">{formatBRL(previewValor)}/mês</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanTarget(null)}>Cancelar</Button>
            <Button
              onClick={() => changePlan.mutate()}
              disabled={changePlan.isPending}
              className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90"
            >
              {changePlan.isPending ? "Salvando…" : "Aplicar plano"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de reset */}
      <AlertDialog open={!!resetTarget} onOpenChange={(o) => { if (!o) setResetTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resetar senha do admin?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza? Uma nova senha temporária será gerada e a senha atual deixará de funcionar imediatamente.
              {resetTarget && (
                <span className="block mt-2 font-medium text-foreground">
                  Barbearia: {resetTarget.nome_fantasia || resetTarget.name}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={resetting}
              onClick={(e) => { e.preventDefault(); confirmReset(); }}
              className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90"
            >
              {resetting ? "Gerando…" : "Gerar nova senha"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmação de exclusão */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover barbearia?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação é permanente e remove a conta {deleteTarget?.nome_fantasia || deleteTarget?.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) remove.mutate(deleteTarget.id);
                setDeleteTarget(null);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de credenciais (mesmo padrão da criação) */}
      <Dialog open={!!creds} onOpenChange={(o) => { if (!o) setCreds(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova senha gerada</DialogTitle>
            <DialogDescription>
              Copie e envie estas credenciais ao responsável. A senha <b>não será mostrada novamente</b>.
              No próximo login, será exigida a troca de senha.
            </DialogDescription>
          </DialogHeader>

          {creds && (
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Email</Label>
                <div className="flex gap-2">
                  <Input readOnly value={creds.email} className="font-mono" />
                  <Button type="button" variant="outline" size="icon" onClick={() => copy(creds.email, "email")}>
                    {copied === "email" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
              </div>
              <div>
                <Label className="text-xs">Senha temporária</Label>
                <div className="flex gap-2">
                  <Input readOnly value={creds.tempPassword} className="font-mono" />
                  <Button type="button" variant="outline" size="icon" onClick={() => copy(creds.tempPassword, "pwd")}>
                    {copied === "pwd" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </Button>
                </div>
              </div>

              <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>Guarde antes de fechar. O super admin não consegue ver esta senha novamente — só gerar outra.</p>
              </div>

              <Button
                type="button"
                className="w-full bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90"
                onClick={() => copy(whatsAppText, "both")}
              >
                {copied === "both"
                  ? <><Check className="w-4 h-4 mr-2" /> Copiado!</>
                  : <><Copy className="w-4 h-4 mr-2" /> Copiar tudo (formato WhatsApp)</>}
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreds(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
