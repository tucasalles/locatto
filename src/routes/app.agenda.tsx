import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentCompany } from "@/hooks/use-current-company";
import { PageHeader } from "@/components/page-header";
import { FormDialog } from "@/components/form-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/phone-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChevronLeft, ChevronRight, Plus, Filter, Phone, User, Scissors, Clock } from "lucide-react";
import { format, startOfWeek, addDays, isSameDay, parseISO, startOfDay, addMinutes } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { createInternalAppointment, updateAppointmentStatus } from "@/lib/appointment.functions";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_STATUS_STYLES,
  allowedStatusTransitions,
  statusActionLabel,
  type AppointmentStatus,
} from "@/lib/appointment-status";
import { formatBRL } from "@/lib/format";

export const Route = createFileRoute("/app/agenda")({ component: AgendaPage });

const HOURS = Array.from({ length: 12 }, (_, i) => i + 8);
const TIME_SLOTS = HOURS.flatMap((h) => [
  `${String(h).padStart(2, "0")}:00`,
  `${String(h).padStart(2, "0")}:30`,
]);

const EMPTY_FORM = {
  customer_name: "",
  customer_phone: "",
  service_id: "",
  professional_id: "",
  date: format(new Date(), "yyyy-MM-dd"),
  time: "09:00",
  status: "agendado" as "agendado" | "confirmado",
  send_notification: true,
};
const COLORS = [
  "bg-blue-100 border-l-blue-500 text-blue-900",
  "bg-emerald-100 border-l-emerald-500 text-emerald-900",
  "bg-purple-100 border-l-purple-500 text-purple-900",
  "bg-amber-100 border-l-amber-500 text-amber-900",
  "bg-rose-100 border-l-rose-500 text-rose-900",
  "bg-cyan-100 border-l-cyan-500 text-cyan-900",
];

type ApptRow = {
  id: string;
  company_id: string;
  professional_id: string;
  customer_name: string;
  customer_phone: string | null;
  service_name: string;
  professional_name: string;
  scheduled_at: string;
  status: AppointmentStatus;
  price: number | null;
  source: string;
};

function AgendaPage() {
  const { data: company } = useCurrentCompany();
  const cid = company?.id;
  const qc = useQueryClient();
  const statusFn = useServerFn(updateAppointmentStatus);
  const createFn = useServerFn(createInternalAppointment);
  const [anchor, setAnchor] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [profFilter, setProfFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selected, setSelected] = useState<ApptRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const days = Array.from({ length: 7 }).map((_, i) => addDays(anchor, i));

  const { data: pros = [] } = useQuery({
    queryKey: ["pros-list", cid],
    enabled: !!cid,
    queryFn: async () => {
      const { data } = await supabase.from("professional").select("id, name").eq("company_id", cid!).eq("active", true);
      return data ?? [];
    },
  });

  const { data: services = [] } = useQuery({
    queryKey: ["services-list", cid],
    enabled: !!cid,
    queryFn: async () => {
      const { data } = await supabase
        .from("service")
        .select("id, name, price, duration_minutes")
        .eq("company_id", cid!)
        .eq("active", true)
        .order("name");
      return data ?? [];
    },
  });

  const { data: profServices = [] } = useQuery({
    queryKey: ["prof-services", cid],
    enabled: !!cid,
    queryFn: async () => {
      const { data: prosData } = await supabase.from("professional").select("id").eq("company_id", cid!);
      const proIds = (prosData ?? []).map((p) => p.id);
      if (!proIds.length) return [];
      const { data } = await supabase
        .from("professional_service")
        .select("professional_id, service_id")
        .in("professional_id", proIds);
      return data ?? [];
    },
  });

  const availablePros = useMemo(() => {
    if (!form.service_id) return pros;
    const linked = new Set(
      (profServices as { professional_id: string; service_id: string }[])
        .filter((ps) => ps.service_id === form.service_id)
        .map((ps) => ps.professional_id),
    );
    if (linked.size === 0) return pros;
    return (pros as { id: string; name: string }[]).filter((p) => linked.has(p.id));
  }, [pros, profServices, form.service_id]);

  useEffect(() => {
    if (!form.professional_id) return;
    if (!availablePros.some((p: { id: string }) => p.id === form.professional_id)) {
      setForm((f) => ({ ...f, professional_id: "" }));
    }
  }, [availablePros, form.professional_id]);

  const { data: apts = [] } = useQuery({
    queryKey: ["week-apts", cid, anchor.toISOString()],
    enabled: !!cid,
    queryFn: async () => {
      const start = anchor.toISOString();
      const end = addDays(anchor, 7).toISOString();
      const { data } = await supabase.from("appointment").select("*")
        .eq("company_id", cid!).gte("scheduled_at", start).lt("scheduled_at", end)
        .order("scheduled_at");
      return data ?? [];
    },
  });

  const apptIds = (apts as any[]).map((a) => a.id);
  const { data: msgs = [] } = useQuery({
    queryKey: ["week-msgs", cid, apptIds.join(",")],
    enabled: !!cid && apptIds.length > 0,
    refetchInterval: 30000,
    queryFn: async () => {
      const { data } = await supabase
        .from("scheduled_message")
        .select("appointment_id, kind, status")
        .in("appointment_id", apptIds);
      return data ?? [];
    },
  });
  const msgMap = useMemo(() => {
    const m = new Map<string, Record<string, string>>();
    (msgs as any[]).forEach((x) => {
      const cur = m.get(x.appointment_id) ?? {};
      cur[x.kind] = x.status;
      m.set(x.appointment_id, cur);
    });
    return m;
  }, [msgs]);

  const profColor = useMemo(() => {
    const m = new Map<string, string>();
    pros.forEach((p: any, i: number) => m.set(p.id, COLORS[i % COLORS.length]));
    return m;
  }, [pros]);

  const filtered = (apts as ApptRow[]).filter((a) => {
    if (profFilter !== "all" && a.professional_id !== profFilter) return false;
    if (statusFilter !== "all" && a.status !== statusFilter) return false;
    return true;
  });

  const createAppt = useMutation({
    mutationFn: async () => {
      if (!cid) throw new Error("Sem empresa");
      if (!form.customer_name.trim() || !form.service_id || !form.professional_id || !form.date || !form.time) {
        throw new Error("Preencha cliente, serviço, profissional, data e horário.");
      }
      const [hh, mm] = form.time.split(":").map(Number);
      const scheduledAt = addMinutes(addMinutes(startOfDay(parseISO(form.date)), hh * 60), mm);
      return createFn({
        data: {
          company_id: cid,
          service_id: form.service_id,
          professional_id: form.professional_id,
          scheduled_at: scheduledAt.toISOString(),
          customer_name: form.customer_name.trim(),
          customer_phone: form.customer_phone,
          status: form.status,
          send_notification: form.send_notification && form.status === "agendado",
        },
      });
    },
    onSuccess: (result) => {
      const wantedNotify = form.send_notification && form.status === "agendado" && !!form.customer_phone;
      qc.invalidateQueries({ queryKey: ["week-apts", cid] });
      qc.invalidateQueries({ queryKey: ["dashboard-rich", cid] });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setAnchor(startOfWeek(parseISO(result.appointment.scheduled_at), { weekStartsOn: 1 }));
      if (result.notification.sent) {
        toast.success("Agendamento criado! Confirmação enviada ao cliente.");
      } else if (wantedNotify) {
        toast.success("Agendamento criado. WhatsApp não enviado — verifique a conexão em Configurações.");
      } else {
        toast.success("Agendamento criado!");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const changeStatus = useMutation({
    mutationFn: (status: AppointmentStatus) => {
      if (!selected || !cid) throw new Error("Sem agendamento selecionado");
      return statusFn({
        data: { appointment_id: selected.id, company_id: cid, status },
      });
    },
    onSuccess: (row) => {
      const label = APPOINTMENT_STATUS_LABELS[row.status as AppointmentStatus];
      toast.success(
        row.status === "concluido"
          ? `${label}! Receita lançada no Financeiro.`
          : `Status atualizado: ${label}`,
      );
      qc.invalidateQueries({ queryKey: ["week-apts", cid] });
      qc.invalidateQueries({ queryKey: ["dashboard-rich", cid] });
      qc.invalidateQueries({ queryKey: ["financial", cid] });
      qc.invalidateQueries({ queryKey: ["fin-apts-month", cid] });
      setSelected((prev) => (prev ? { ...prev, status: row.status as AppointmentStatus } : null));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const selectedMsgs = selected ? msgMap.get(selected.id) ?? {} : {};
  const transitions = selected ? allowedStatusTransitions(selected.status) : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Agenda"
        description="Calendário semanal"
        action={
          <Button
            onClick={() => { setForm(EMPTY_FORM); setCreateOpen(true); }}
            className="bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white"
          >
            <Plus className="w-4 h-4 mr-1" /> Novo agendamento
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => setAnchor(addDays(anchor, -7))}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <span className="text-sm font-medium px-2">
            {format(anchor, "dd MMM", { locale: ptBR })} — {format(addDays(anchor, 6), "dd MMM yyyy", { locale: ptBR })}
          </span>
          <Button variant="outline" size="sm" onClick={() => setAnchor(addDays(anchor, 7))}>
            <ChevronRight className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setAnchor(startOfWeek(new Date(), { weekStartsOn: 1 }))}>Hoje</Button>
        </div>

        <div className="flex flex-col sm:flex-row sm:ml-auto gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-muted-foreground hidden sm:block" />
          <Select value={profFilter} onValueChange={setProfFilter}>
            <SelectTrigger className="w-full sm:w-44 h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos profissionais</SelectItem>
              {pros.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-36 h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos status</SelectItem>
              <SelectItem value="agendado">Agendado</SelectItem>
              <SelectItem value="confirmado">Confirmado</SelectItem>
              <SelectItem value="em_andamento">Em atendimento</SelectItem>
              <SelectItem value="concluido">Concluído</SelectItem>
              <SelectItem value="cancelado">Cancelado</SelectItem>
              <SelectItem value="nao_compareceu">Não compareceu</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="bg-white border rounded-lg overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
        <div className="grid grid-cols-[52px_repeat(7,minmax(88px,1fr))] text-xs min-w-[700px]">
          <div className="bg-muted/40 p-2 border-b border-r"></div>
          {days.map((d) => (
            <div key={d.toISOString()} className={`p-2 text-center border-b border-r last:border-r-0 bg-muted/40 ${isSameDay(d, new Date()) ? "bg-[var(--brand)]/10" : ""}`}>
              <div className="uppercase text-muted-foreground">{format(d, "EEE", { locale: ptBR })}</div>
              <div className="font-semibold">{format(d, "dd/MM")}</div>
            </div>
          ))}

          {HOURS.map((h) => (
            <div key={h} className="contents">
              <div className="p-2 text-right text-muted-foreground border-r border-b">{String(h).padStart(2, "0")}:00</div>
              {days.map((d) => {
                const slot = filtered.filter((a) => {
                  const ad = parseISO(a.scheduled_at);
                  return isSameDay(ad, d) && ad.getHours() === h;
                });
                return (
                  <div key={d.toISOString() + h} className="border-r last:border-r-0 border-b min-h-[60px] p-1 space-y-1 hover:bg-muted/20">
                    {slot.map((a) => {
                      const stat = msgMap.get(a.id) ?? {};
                      const dot = (s?: string) =>
                        s === "enviada" ? "bg-emerald-500"
                          : s === "falha" ? "bg-rose-500"
                          : s === "pulada" ? "bg-slate-300"
                          : "bg-amber-400";
                      const statusStyle = APPOINTMENT_STATUS_STYLES[a.status as AppointmentStatus] ?? "bg-slate-100 text-slate-700";
                      return (
                        <button
                          type="button"
                          key={a.id}
                          className={`w-full text-left text-[10px] p-1.5 rounded border-l-2 cursor-pointer ${profColor.get(a.professional_id) ?? "bg-slate-100 border-l-slate-400"}`}
                          title={`${a.customer_name} • ${a.service_name}\nStatus: ${APPOINTMENT_STATUS_LABELS[a.status as AppointmentStatus]}\nConfirmação: ${stat.confirmacao ?? "—"}\n24h: ${stat.lembrete_24h ?? "—"}\n2h: ${stat.lembrete_2h ?? "—"}`}
                          onClick={() => setSelected(a)}
                        >
                          <div className="font-semibold truncate">{format(parseISO(a.scheduled_at), "HH:mm")} {a.customer_name}</div>
                          <div className="truncate opacity-80">{a.service_name}</div>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <div className="flex gap-1">
                              <span className={`w-1.5 h-1.5 rounded-full ${dot(stat.confirmacao)}`} title="Confirmação" />
                              <span className={`w-1.5 h-1.5 rounded-full ${dot(stat.lembrete_24h)}`} title="Lembrete 24h" />
                              <span className={`w-1.5 h-1.5 rounded-full ${dot(stat.lembrete_2h)}`} title="Lembrete 2h" />
                            </div>
                            <span className={`text-[8px] px-1 rounded border shrink-0 ${statusStyle}`}>
                              {a.status === "em_andamento"
                                ? "Atend."
                                : a.status === "nao_compareceu"
                                  ? "Falta"
                                  : APPOINTMENT_STATUS_LABELS[a.status as AppointmentStatus]?.slice(0, 5)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {pros.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-muted-foreground">Profissional:</span>
          {pros.map((p: any) => (
            <div key={p.id} className="flex items-center gap-1.5">
              <div className={`w-3 h-3 rounded ${(profColor.get(p.id) ?? "bg-slate-100").split(" ")[0]}`}></div>
              {p.name}
            </div>
          ))}
        </div>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>{selected.customer_name}</SheetTitle>
                <SheetDescription>
                  {format(parseISO(selected.scheduled_at), "EEEE, dd 'de' MMMM 'às' HH:mm", { locale: ptBR })}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">Status atual:</span>
                  <Badge className={APPOINTMENT_STATUS_STYLES[selected.status]}>
                    {APPOINTMENT_STATUS_LABELS[selected.status]}
                  </Badge>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span>{selected.service_name} · {formatBRL(selected.price)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span>{selected.professional_name}</span>
                  </div>
                  {selected.customer_phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span>{selected.customer_phone}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-muted-foreground text-xs">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Origem: {selected.source === "online" ? "Agendamento online" : "Interno"}</span>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2">Lembretes WhatsApp</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(["confirmacao", "lembrete_24h", "lembrete_2h"] as const).map((kind) => {
                      const s = selectedMsgs[kind];
                      const label = kind === "confirmacao" ? "Confirmação" : kind === "lembrete_24h" ? "24h" : "2h";
                      const cls =
                        s === "enviada" ? "bg-emerald-100 text-emerald-800"
                          : s === "falha" ? "bg-rose-100 text-rose-800"
                          : s === "pulada" ? "bg-slate-100 text-slate-600"
                          : "bg-amber-100 text-amber-800";
                      return (
                        <span key={kind} className={`px-2 py-0.5 rounded ${cls}`}>
                          {label}: {s ?? "pendente"}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {transitions.length > 0 ? (
                  <div className="space-y-2 pt-2 border-t">
                    <p className="text-sm font-medium">Alterar status</p>
                    <div className="flex flex-col gap-2">
                      {transitions.map((st) => {
                        const destructive = st === "cancelado" || st === "nao_compareceu";
                        const primary = st === "confirmado" || st === "concluido";
                        return (
                          <Button
                            key={st}
                            variant={destructive ? "destructive" : primary ? "default" : "outline"}
                            className={primary && !destructive ? "bg-[var(--brand)] hover:bg-[var(--brand)]/90 text-white" : ""}
                            disabled={changeStatus.isPending}
                            onClick={() => changeStatus.mutate(st)}
                          >
                            {changeStatus.isPending ? "Salvando…" : statusActionLabel(st)}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground pt-2 border-t">
                    {selected.status === "concluido"
                      ? "Atendimento concluído."
                      : "Nenhuma ação disponível para este status."}
                  </p>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Novo agendamento"
        submitLabel="Agendar"
        saving={createAppt.isPending}
        onSubmit={(e) => { e.preventDefault(); createAppt.mutate(); }}
      >
        <div>
          <Label>Nome do cliente</Label>
          <Input
            value={form.customer_name}
            onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
            placeholder="Ex.: João Silva"
            required
          />
        </div>
        <div>
          <Label>WhatsApp (opcional)</Label>
          <PhoneInput
            value={form.customer_phone}
            onValueChange={(customer_phone) => setForm({ ...form, customer_phone })}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Com telefone, enviamos confirmação automática se o status for &quot;Agendado&quot;.
          </p>
        </div>
        <div>
          <Label>Serviço</Label>
          <Select value={form.service_id} onValueChange={(service_id) => setForm({ ...form, service_id })}>
            <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {(services as { id: string; name: string; price: number }[]).map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name} · {formatBRL(s.price)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Profissional</Label>
          <Select
            value={form.professional_id}
            onValueChange={(professional_id) => setForm({ ...form, professional_id })}
            disabled={!form.service_id}
          >
            <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {availablePros.map((p: { id: string; name: string }) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Data</Label>
            <Input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              required
            />
          </div>
          <div>
            <Label>Horário</Label>
            <Select value={form.time} onValueChange={(time) => setForm({ ...form, time })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TIME_SLOTS.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <Label>Status inicial</Label>
          <Select
            value={form.status}
            onValueChange={(status) => setForm({ ...form, status: status as "agendado" | "confirmado" })}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="agendado">Agendado (envia confirmação)</SelectItem>
              <SelectItem value="confirmado">Confirmado (cliente já confirmou)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </FormDialog>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>Lembretes (pontos por card):</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Enviado</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400" /> Pendente</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Falha</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300" /> Pulado/cancelado</span>
        <span>· ordem: <b>Confirmação · 24h · 2h</b></span>
      </div>
    </div>
  );
}
