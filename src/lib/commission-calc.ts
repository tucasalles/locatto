import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";

export type CommissionPeriod = "today" | "week" | "month" | "custom";

export type CommissionSummaryRow = {
  professionalId: string;
  name: string;
  revenue: number;
  commission: number;
  count: number;
};

export type CommissionDetailRow = {
  professionalId: string;
  professionalName: string;
  date: string;
  serviceName: string;
  customerName: string;
  price: number;
  commission: number;
};

type Professional = {
  id: string;
  name: string;
  commission_type: string | null;
  commission_value: number | null;
};

type Appointment = {
  id: string;
  professional_id: string;
  professional_name: string | null;
  service_name: string | null;
  customer_name: string | null;
  price: number | null;
  scheduled_at: string;
  completed_at: string | null;
};

export function appointmentDate(appt: Appointment): Date {
  return parseISO(appt.completed_at ?? appt.scheduled_at);
}

export function calcAppointmentCommission(price: number, pro: Professional): number {
  const value = Number(pro.commission_value ?? 0);
  return pro.commission_type === "fixed" ? value : price * (value / 100);
}

export function getCommissionPeriodRange(
  period: CommissionPeriod,
  customFrom: string,
  customTo: string,
): { start: Date; end: Date } {
  const now = new Date();
  switch (period) {
    case "today":
      return { start: startOfDay(now), end: endOfDay(now) };
    case "week":
      return {
        start: startOfWeek(now, { locale: ptBR }),
        end: endOfWeek(now, { locale: ptBR }),
      };
    case "month":
      return { start: startOfMonth(now), end: endOfMonth(now) };
    case "custom": {
      const a = startOfDay(parseISO(customFrom));
      const b = endOfDay(parseISO(customTo));
      return a <= b ? { start: a, end: b } : { start: startOfDay(parseISO(customTo)), end: endOfDay(parseISO(customFrom)) };
    }
  }
}

export function formatCommissionPeriodLabel(
  period: CommissionPeriod,
  range: { start: Date; end: Date },
): string {
  switch (period) {
    case "today":
      return `Hoje (${format(range.start, "dd/MM/yyyy")})`;
    case "week":
      return `${format(range.start, "dd/MM")} — ${format(range.end, "dd/MM/yyyy")}`;
    case "month":
      return format(range.start, "MMMM 'de' yyyy", { locale: ptBR });
    case "custom":
      return `${format(range.start, "dd/MM/yyyy")} — ${format(range.end, "dd/MM/yyyy")}`;
  }
}

export function buildCommissionReport(
  appointments: Appointment[],
  professionals: Professional[],
): {
  summary: CommissionSummaryRow[];
  details: CommissionDetailRow[];
  total: number;
} {
  const proMap = new Map(professionals.map((p) => [p.id, p]));
  const summaryMap = new Map<string, CommissionSummaryRow>();
  const details: CommissionDetailRow[] = [];

  professionals.forEach((p) => {
    summaryMap.set(p.id, {
      professionalId: p.id,
      name: p.name,
      revenue: 0,
      commission: 0,
      count: 0,
    });
  });

  for (const appt of appointments) {
    const pro = proMap.get(appt.professional_id);
    if (!pro) continue;

    const price = Number(appt.price ?? 0);
    const commission = calcAppointmentCommission(price, pro);
    const rec = summaryMap.get(pro.id)!;

    rec.revenue += price;
    rec.commission += commission;
    rec.count += 1;

    details.push({
      professionalId: pro.id,
      professionalName: pro.name,
      date: format(appointmentDate(appt), "dd/MM/yyyy HH:mm"),
      serviceName: appt.service_name ?? "Serviço",
      customerName: appt.customer_name ?? "Cliente",
      price,
      commission,
    });
  }

  const summary = Array.from(summaryMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  const total = summary.reduce((s, r) => s + r.commission, 0);

  details.sort((a, b) => a.professionalName.localeCompare(b.professionalName) || a.date.localeCompare(b.date));

  return { summary, details, total };
}

export function filterAppointmentsByRange(
  appointments: Appointment[],
  range: { start: Date; end: Date },
): Appointment[] {
  return appointments.filter((a) => {
    const d = appointmentDate(a);
    return d >= range.start && d <= range.end;
  });
}
