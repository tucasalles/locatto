import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useCompanyContext } from "@/hooks/use-company-context";
import { useCurrentCompany } from "@/hooks/use-current-company";
import { usePlanLimits } from "@/hooks/use-plan-limits";
import { createCompanyUnit } from "@/lib/company.functions";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { PhoneInput } from "@/components/phone-input";
import { Building2, ExternalLink, Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app/unidades")({ component: UnidadesPage });

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 50);
}

function UnidadesPage() {
  const { data: company } = useCurrentCompany();
  const { companies, switchCompany, refetchCompanies } = useCompanyContext();
  const { hasFeature } = usePlanLimits();
  const navigate = useNavigate();
  const createFn = useServerFn(createCompanyUnit);
  const multi = hasFeature("multi_unidade");

  const rootId = company?.parent_company_id ?? company?.id;
  const network = companies.filter((c) => c.id === rootId || c.parent_company_id === rootId);

  const [form, setForm] = useState({ nome_fantasia: "", slug: "", telefone_comercial: "", whatsapp: "" });
  const [slugTouched, setSlugTouched] = useState(false);

  const create = useMutation({
    mutationFn: () => {
      if (!company?.id) throw new Error("Sem empresa ativa");
      return createFn({
        data: {
          source_company_id: company.id,
          nome_fantasia: form.nome_fantasia.trim(),
          slug: form.slug.trim() || slugify(form.nome_fantasia),
          telefone_comercial: form.telefone_comercial,
          whatsapp: form.whatsapp,
        },
      });
    },
    onSuccess: (unit) => {
      toast.success(`Unidade "${unit.nome_fantasia}" criada!`);
      refetchCompanies();
      switchCompany(unit.id);
      setForm({ nome_fantasia: "", slug: "", telefone_comercial: "", whatsapp: "" });
      navigate({ to: "/app/onboarding" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!multi) {
    return (
      <div>
        <PageHeader title="Multi-unidade" description="Gerencie várias filiais em uma conta" />
        <Card className="max-w-lg">
          <CardContent className="p-8 text-center space-y-4">
            <Sparkles className="w-10 h-10 mx-auto text-[var(--brand)]" />
            <h2 className="text-lg font-semibold">Disponível no plano Premium</h2>
            <p className="text-sm text-muted-foreground">
              Cadastre filiais com agenda, equipe e financeiro separados — tudo no mesmo login.
            </p>
            <Link to="/app/configuracoes" hash="planos-upgrade">
              <Button className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90">
                Ver planos
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unidades"
        description="Gerencie as filiais da sua rede. Cada unidade tem agenda, clientes e financeiro próprios."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {network.map((u) => (
          <Card key={u.id} className={u.id === company?.id ? "ring-2 ring-[var(--brand)]" : ""}>
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-5 h-5 shrink-0 text-[var(--brand)]" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{u.nome_fantasia || u.name}</p>
                    {u.id === rootId && !u.parent_company_id && (
                      <Badge variant="outline" className="text-[10px] mt-1">Matriz</Badge>
                    )}
                  </div>
                </div>
                {u.id === company?.id && <Badge className="shrink-0">Ativa</Badge>}
              </div>
              {u.slug && (
                <a
                  href={`/agendar/${u.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-[var(--brand)] flex items-center gap-1 hover:underline"
                >
                  /agendar/{u.slug}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              {!u.onboarding_concluido && (
                <p className="text-xs text-amber-700">Configuração pendente</p>
              )}
              {u.id !== company?.id && (
                <Button variant="outline" size="sm" className="w-full" onClick={() => switchCompany(u.id)}>
                  Acessar unidade
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="p-6 space-y-4 max-w-xl">
          <h3 className="font-semibold">Nova unidade</h3>
          <p className="text-sm text-muted-foreground">
            A nova filial herda o plano e cobrança da matriz. Depois de criar, conclua o onboarding da unidade.
          </p>
          <div>
            <Label>Nome da unidade *</Label>
            <Input
              value={form.nome_fantasia}
              onChange={(e) => {
                const v = e.target.value;
                setForm((f) => ({
                  ...f,
                  nome_fantasia: v,
                  slug: slugTouched ? f.slug : slugify(v),
                }));
              }}
              placeholder="Barbearia Centro"
            />
          </div>
          <div>
            <Label>Link público (slug)</Label>
            <Input
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setForm({ ...form, slug: slugify(e.target.value) });
              }}
              placeholder="barbearia-centro"
            />
            {form.slug && (
              <p className="text-xs text-muted-foreground mt-1">/agendar/{form.slug}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Telefone</Label>
              <PhoneInput
                value={form.telefone_comercial}
                onValueChange={(telefone_comercial) => setForm({ ...form, telefone_comercial })}
              />
            </div>
            <div>
              <Label>WhatsApp</Label>
              <PhoneInput
                value={form.whatsapp}
                onValueChange={(whatsapp) => setForm({ ...form, whatsapp })}
              />
            </div>
          </div>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending || !form.nome_fantasia.trim()}
            className="bg-[var(--brand)] text-white hover:bg-[var(--brand)]/90"
          >
            {create.isPending ? "Criando…" : "Criar unidade"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
