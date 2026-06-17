import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/phone-input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { sendBrandEmail } from "@/lib/email-client";
import { createPublicBooking, getPublicCompanyBySlug } from "@/lib/booking.functions";
import { buildPageMeta } from "@/lib/site-meta";
import { isValidPhoneBR } from "@/lib/format";
import {
  generateTimeSlots,
  isDayOpen,
  parseBusinessHours,
} from "@/lib/business-hours";
import { Scissors, Clock, CheckCircle2, User } from "lucide-react";
import { format, addDays, startOfDay, addMinutes, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";

export const Route = createFileRoute("/agendar/$slug")({
  loader: async ({ params }) => {
    const company = await getPublicCompanyBySlug({ data: { slug: params.slug } });
    return { company };
  },
  head: ({ loaderData, params }) => {
    const name = loaderData?.company?.nome_fantasia || loaderData?.company?.name || "Barbearia";
    const title = `${name} — Agende online`;
    const description = `Agende seu horário em ${name}. Escolha serviço, profissional e horário disponível.`;
    return {
      meta: buildPageMeta({
        title,
        description,
        ogImage: loaderData?.company?.logo_url,
        path: `/agendar/${params.slug}`,
      }),
    };
  },
  component: AgendarPage,
  notFoundComponent: () => (
    <div className="min-h-screen flex items-center justify-center bg-[var(--surface)] text-center px-4">
      <div>
        <h1 className="text-2xl font-semibold">Barbearia não encontrada</h1>
        <p className="text-muted-foreground mt-2">
          O link parece estar incorreto.
        </p>
      </div>
    </div>
  ),
});

const formatBRL = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);

function AgendarPage() {
  const { slug } = Route.useParams();
  const bookFn = useServerFn(createPublicBooking);

  const companyQuery = useQuery({
    queryKey: ["public-company", slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company")
        .select("id,name,nome_fantasia,logo_url,primary_color,whatsapp,endereco,business_hours")
        .eq("slug", slug)
        .maybeSingle();
      if (error) { console.error("[agendar] company error", error); throw error; }
      return data;
    },
    retry: false,
  });

  const company = companyQuery.data;

  const servicesQuery = useQuery({
    queryKey: ["public-services", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service")
        .select("id,name,price,duration_minutes,category_id")
        .eq("company_id", company!.id)
        .eq("active", true)
        .order("name");
      if (error) { console.error("[agendar] services error", error); return []; }
      return data ?? [];
    },
    retry: false,
  });

  const proQuery = useQuery({
    queryKey: ["public-pros", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("professional")
        .select("id,name,specialty,photo_url")
        .eq("company_id", company!.id)
        .eq("active", true)
        .order("name");
      if (error) { console.error("[agendar] pros error", error); return []; }
      return data ?? [];
    },
    retry: false,
  });

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [serviceId, setServiceId] = useState<string>("");
  const [proId, setProId] = useState<string>("");
  const [date, setDate] = useState<Date>(startOfDay(new Date()));
  const [time, setTime] = useState<string>("");
  const [nome, setNome] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [notifyHint, setNotifyHint] = useState<string | null>(null);

  const service = useMemo(
    () => servicesQuery.data?.find((s) => s.id === serviceId),
    [servicesQuery.data, serviceId]
  );
  const pro = useMemo(
    () => proQuery.data?.find((p) => p.id === proId),
    [proQuery.data, proId]
  );

  const businessHours = useMemo(
    () => parseBusinessHours(company?.business_hours),
    [company?.business_hours],
  );

  const slots = useMemo(
    () => generateTimeSlots(businessHours, date, 30, service?.duration_minutes ?? 30),
    [businessHours, date, service?.duration_minutes],
  );

  const visibleSlots = useMemo(() => {
    const now = new Date();
    if (!isSameDay(date, now)) return slots;
    return slots.filter((t) => {
      const [hh, mm] = t.split(":").map(Number);
      const slotAt = addMinutes(addMinutes(startOfDay(date), hh * 60), mm);
      return slotAt.getTime() > now.getTime();
    });
  }, [slots, date]);

  const days = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDays(startOfDay(new Date()), i)),
    []
  );

  // Agendamentos existentes para profissional + dia => slots indisponíveis
  const dayStart = useMemo(() => startOfDay(date).toISOString(), [date]);
  const dayEnd = useMemo(() => addDays(startOfDay(date), 1).toISOString(), [date]);
  const busyQuery = useQuery({
    queryKey: ["busy", company?.id, proId, dayStart],
    enabled: !!company?.id && !!proId,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("appointment")
          .select("scheduled_at, service:service_id(duration_minutes)")
          .eq("company_id", company!.id)
          .eq("professional_id", proId)
          .gte("scheduled_at", dayStart)
          .lt("scheduled_at", dayEnd)
          .not("status", "in", "(cancelado,nao_compareceu)");
        if (error) { console.error("[agendar] busy error", error); return []; }
        return (data ?? []) as Array<{ scheduled_at: string; service: { duration_minutes: number } | null }>;
      } catch (e) {
        console.error("[agendar] busy exception", e);
        return [];
      }
    },
    retry: false,
  });

  const unavailable = useMemo(() => {
    const set = new Set<string>();
    const list = busyQuery.data ?? [];
    const dur = service?.duration_minutes ?? 30;
    for (const t of slots) {
      const [hh, mm] = t.split(":").map(Number);
      const slotStart = addMinutes(addMinutes(startOfDay(date), hh * 60), mm).getTime();
      const slotEnd = slotStart + dur * 60_000;
      for (const b of list) {
        const bStart = new Date(b.scheduled_at).getTime();
        const bEnd = bStart + ((b.service?.duration_minutes ?? 30) * 60_000);
        if (slotStart < bEnd && bStart < slotEnd) { set.add(t); break; }
      }
    }
    return set;
  }, [busyQuery.data, slots, date, service?.duration_minutes]);

  // NÃO usar throw notFound() dentro de useEffect — derruba a árvore inteira.
  const companyMissing = companyQuery.isFetched && !company;

  const submit = async () => {
    if (!company || !service || !pro || !time) return;
    if (!isValidPhoneBR(phone)) {
      toast.error("Informe um telefone válido com DDD.");
      return;
    }
    setSubmitting(true);
    try {
      const [hh, mm] = time.split(":").map(Number);
      const scheduledAt = addMinutes(addMinutes(date, hh * 60), mm);
      if (scheduledAt.getTime() <= Date.now()) {
        setSubmitting(false);
        setTime("");
        setStep(4);
        toast.error("Esse horário já passou. Escolha outro.");
        return;
      }
      const endAt = addMinutes(scheduledAt, service.duration_minutes);

      // Checagem prévia de conflito (cliente) — UX rápida; falha silenciosa
      try {
        const { data: clash, error: clashErr } = await supabase
          .from("appointment")
          .select("id, scheduled_at, service:service_id(duration_minutes)")
          .eq("company_id", company.id)
          .eq("professional_id", pro.id)
          .gte("scheduled_at", startOfDay(date).toISOString())
          .lt("scheduled_at", addDays(startOfDay(date), 1).toISOString())
          .not("status", "in", "(cancelado,nao_compareceu)");
        if (clashErr) {
          console.error("[agendar] conflict check error", clashErr);
        } else {
          const hasConflict = (clash ?? []).some((a: any) => {
            const bStart = new Date(a.scheduled_at).getTime();
            const bEnd = bStart + ((a.service?.duration_minutes ?? 30) * 60_000);
            return scheduledAt.getTime() < bEnd && bStart < endAt.getTime();
          });
          if (hasConflict) {
            setSubmitting(false);
            busyQuery.refetch();
            toast.error("Esse horário acabou de ser reservado, escolha outro");
            return;
          }
        }
      } catch (e) {
        console.error("[agendar] conflict check exception", e);
      }

      const result = await bookFn({
        data: {
          slug,
          service_id: service.id,
          professional_id: pro.id,
          scheduled_at: scheduledAt.toISOString(),
          customer_name: nome.trim(),
          customer_phone: phone,
          customer_email: email.trim() || "",
        },
      });

      setSubmitting(false);
      setConfirmed(result.appointment_id);

      const confirmLink = result.confirm_link || (
        result.confirmation_token
          ? `${window.location.origin}/confirmar/${result.confirmation_token}`
          : undefined
      );

      if (result.notification.sent) {
        setNotifyHint(
          result.notification.channel === "whatsapp"
            ? "Enviamos os detalhes e o link de confirmação no seu WhatsApp."
            : "Enviamos os detalhes e o link de confirmação no seu e-mail.",
        );
        toast.success("Horário reservado! Verifique sua mensagem.");
      } else {
        const err = result.notification.error?.trim();
        setNotifyHint(
          err
            ? `Horário reservado. Não foi possível enviar a mensagem: ${err}`
            : "Horário reservado. Verifique se o WhatsApp da barbearia está conectado em Configurações. Lembretes automáticos saem 24h e 2h antes.",
        );
        toast.success("Horário reservado!");
      }

      // Email extra com layout (se ainda não enviou por e-mail na fila)
      if (email && email.includes("@") && result.notification.channel !== "email") {
        try {
          const end = (company as any)?.endereco;
          const enderecoStr = end && typeof end === "object"
            ? [end.logradouro, end.numero, end.bairro, end.cidade].filter(Boolean).join(", ")
            : "";
          void sendBrandEmail({
            tipo: "confirmacao_agendamento",
            destinatario_email: email,
            destinatario_nome: nome,
            dados: {
              nome_barbearia: (company as any).nome_fantasia || company.name,
              servico: service.name,
              profissional: pro.name,
              data_hora_formatada: format(scheduledAt, "EEEE, dd 'de' MMMM 'às' HH:mm", { locale: ptBR }),
              endereco: enderecoStr,
              link_confirmar: confirmLink,
              link_cancelar: `${window.location.origin}/agendar/${slug}`,
            },
          });
        } catch (e) {
          console.error("[agendar] sendBrandEmail exception", e);
        }
      }
    } catch (e: any) {
      console.error("[agendar] submit exception", e);
      setSubmitting(false);
      const msg = e?.message ?? "Erro inesperado ao agendar. Tente novamente.";
      if (msg.includes("reservado")) {
        busyQuery.refetch();
      }
      toast.error(msg);
    }
  };

  if (companyQuery.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Carregando...
      </div>
    );
  }
  if (companyQuery.isError || companyMissing || !company) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)] text-center px-4">
        <div>
          <h1 className="text-2xl font-semibold">Barbearia não encontrada</h1>
          <p className="text-muted-foreground mt-2">
            O link parece estar incorreto ou indisponível no momento.
          </p>
        </div>
      </div>
    );
  }

  if (confirmed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)] px-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="pt-8 pb-8">
            <CheckCircle2 className="w-16 h-16 mx-auto text-green-600" />
            <h2 className="text-2xl font-bold mt-4">Horário reservado!</h2>
            <p className="text-muted-foreground mt-2">
              {service?.name} com {pro?.name}
            </p>
            <p className="font-medium mt-1">
              {format(date, "EEEE, dd 'de' MMMM", { locale: ptBR })} às {time}
            </p>
            <p className="text-sm text-muted-foreground mt-4 leading-relaxed">
              {notifyHint ?? "Confirme sua presença pelo link que você receber."}
              <strong className="block mt-2 text-foreground">Lembretes automáticos: 24h e 2h antes do horário.</strong>
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--surface)]">
      {/* Header */}
      <header
        className="text-white py-8 px-4"
        style={{ backgroundColor: company.primary_color || "#1B3A4B" }}
      >
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          {company.logo_url ? (
            <img src={company.logo_url} alt="" className="w-12 h-12 rounded-md" />
          ) : (
            <div className="w-12 h-12 rounded-md bg-white/15 flex items-center justify-center">
              <Scissors className="w-6 h-6" />
            </div>
          )}
          <div>
            <h1 className="text-xl font-bold">{company.nome_fantasia || company.name}</h1>
            <p className="text-sm opacity-80">Agendamento online</p>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6">
        <div className="flex items-center gap-2 mb-6 text-xs text-muted-foreground overflow-x-auto pb-1">
          {[1, 2, 3, 4, 5].map((s) => (
            <div key={s} className="flex items-center gap-2 shrink-0">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-medium ${step >= s ? "bg-[var(--brand)] text-white" : "bg-muted"}`}
              >
                {s}
              </div>
              {s < 5 && <div className="w-3 sm:w-4 h-px bg-muted" />}
            </div>
          ))}
        </div>

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Escolha o serviço</CardTitle>
              <CardDescription>O que você quer fazer hoje?</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {servicesQuery.data?.length ? (
                servicesQuery.data.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setServiceId(s.id);
                      setStep(2);
                    }}
                    className={`w-full text-left p-4 rounded-md border hover:border-[var(--brand)] ${serviceId === s.id ? "border-[var(--brand)] bg-[var(--brand)]/5" : "border-border"}`}
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                          <Clock className="w-3 h-3" />
                          {s.duration_minutes} min
                        </div>
                      </div>
                      <div className="font-semibold">{formatBRL(Number(s.price))}</div>
                    </div>
                  </button>
                ))
              ) : (
                <p className="text-muted-foreground text-sm">
                  Esta barbearia ainda não cadastrou serviços.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Escolha o profissional</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {proQuery.data?.length ? (
                proQuery.data.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setProId(p.id);
                      setStep(3);
                    }}
                    className={`w-full text-left p-4 rounded-md border hover:border-[var(--brand)] flex items-center gap-3 ${proId === p.id ? "border-[var(--brand)] bg-[var(--brand)]/5" : "border-border"}`}
                  >
                    {p.photo_url ? (
                      <img src={p.photo_url} alt="" className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                        <User className="w-5 h-5 text-muted-foreground" />
                      </div>
                    )}
                    <div>
                      <div className="font-medium">{p.name}</div>
                      {p.specialty && (
                        <div className="text-xs text-muted-foreground">{p.specialty}</div>
                      )}
                    </div>
                  </button>
                ))
              ) : (
                <p className="text-muted-foreground text-sm">Nenhum profissional disponível.</p>
              )}
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                ← Voltar
              </Button>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>Escolha o dia</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {days.map((d) => {
                  const same = d.toDateString() === date.toDateString();
                  const open = isDayOpen(businessHours, d);
                  return (
                    <button
                      key={d.toISOString()}
                      disabled={!open}
                      onClick={() => {
                        setDate(d);
                        setTime("");
                        setStep(4);
                      }}
                      className={`p-3 rounded-md border text-center ${
                        !open
                          ? "border-border opacity-40 cursor-not-allowed"
                          : same
                            ? "border-[var(--brand)] bg-[var(--brand)]/5"
                            : "border-border hover:border-[var(--brand)]"
                      }`}
                    >
                      <div className="text-xs text-muted-foreground">
                        {format(d, "EEE", { locale: ptBR })}
                      </div>
                      <div className="font-semibold">{format(d, "dd/MM")}</div>
                      {!open && (
                        <div className="text-[10px] text-muted-foreground mt-0.5">Fechado</div>
                      )}
                    </button>
                  );
                })}
              </div>
              <Button variant="ghost" size="sm" className="mt-4" onClick={() => setStep(2)}>
                ← Voltar
              </Button>
            </CardContent>
          </Card>
        )}

        {step === 4 && (
          <Card>
            <CardHeader>
              <CardTitle>Escolha o horário</CardTitle>
              <CardDescription>
                {format(date, "EEEE, dd 'de' MMMM", { locale: ptBR })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {visibleSlots.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {!isDayOpen(businessHours, date)
                    ? "A barbearia não abre neste dia. Volte e escolha outra data."
                    : "Não há mais horários disponíveis para este dia. Volte e escolha outra data."}
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {visibleSlots.map((t) => {
                    const taken = unavailable.has(t);
                    return (
                      <button
                        key={t}
                        disabled={taken}
                        onClick={() => {
                          setTime(t);
                          setStep(5);
                        }}
                        className={`p-2 rounded-md border transition ${
                          taken
                            ? "bg-muted text-muted-foreground border-border cursor-not-allowed line-through opacity-60"
                            : time === t
                              ? "border-[var(--brand)] bg-[var(--brand)]/5"
                              : "border-border hover:border-[var(--brand)]"
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              )}
              {busyQuery.isLoading && visibleSlots.length > 0 && (
                <p className="text-xs text-muted-foreground mt-2">Verificando horários…</p>
              )}
              <Button variant="ghost" size="sm" className="mt-4" onClick={() => setStep(3)}>
                ← Voltar
              </Button>
            </CardContent>
          </Card>
        )}

        {step === 5 && (
          <Card>
            <CardHeader>
              <CardTitle>Seus dados</CardTitle>
              <CardDescription>Pra confirmarmos seu agendamento</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 rounded-md bg-muted/50 text-sm space-y-1">
                <div>
                  <Badge variant="secondary">Serviço</Badge> {service?.name} •{" "}
                  {service ? formatBRL(Number(service.price)) : ""}
                </div>
                <div>
                  <Badge variant="secondary">Profissional</Badge> {pro?.name}
                </div>
                <div>
                  <Badge variant="secondary">Quando</Badge>{" "}
                  {format(date, "dd/MM", { locale: ptBR })} às {time}
                </div>
              </div>
              <div>
                <Label>Seu nome</Label>
                <Input value={nome} onChange={(e) => setNome(e.target.value)} required />
              </div>
              <div>
                <Label>Telefone (WhatsApp)</Label>
                <PhoneInput value={phone} onValueChange={setPhone} required />
              </div>
              <div>
                <Label>Email (opcional)</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@email.com"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Usado só se o WhatsApp da barbearia não estiver disponível no momento da confirmação.
                </p>
              </div>
              <div className="flex flex-col-reverse sm:flex-row gap-2">
                <Button variant="outline" onClick={() => setStep(4)} disabled={submitting} className="w-full sm:w-auto">
                  ← Voltar
                </Button>
                <Button
                  onClick={submit}
                  disabled={submitting || !nome || !phone}
                  className="w-full sm:flex-1 bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white"
                >
                  {submitting ? "Confirmando..." : "Confirmar agendamento"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
