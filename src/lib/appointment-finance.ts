import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { format, parseISO } from "date-fns";

type Db = SupabaseClient<Database>;

export type ApptForFinance = {
  id: string;
  company_id: string;
  customer_name: string | null;
  service_name: string | null;
  professional_name: string | null;
  price: number | null;
  scheduled_at: string;
  completed_at?: string | null;
};

function entryDate(appt: ApptForFinance): string {
  const raw = appt.completed_at ?? appt.scheduled_at;
  return format(parseISO(raw), "yyyy-MM-dd");
}

function entryDescription(appt: ApptForFinance): string {
  const service = appt.service_name || "Serviço";
  const customer = appt.customer_name || "Cliente";
  const pro = appt.professional_name ? ` · ${appt.professional_name}` : "";
  return `${service} — ${customer}${pro}`;
}

export async function upsertAppointmentRevenue(supabase: Db, appt: ApptForFinance) {
  const amount = Number(appt.price ?? 0);
  if (amount <= 0) return { skipped: true as const, reason: "sem_valor" as const };

  const payload = {
    company_id: appt.company_id,
    type: "entrada" as const,
    amount,
    date: entryDate(appt),
    category: "Serviços",
    description: entryDescription(appt),
    reference_appointment_id: appt.id,
    status: "confirmado" as const,
  };

  const { data: existing } = await supabase
    .from("financial_entry")
    .select("id")
    .eq("reference_appointment_id", appt.id)
    .maybeSingle();

  if (existing?.id) {
    const { error } = await supabase.from("financial_entry").update(payload).eq("id", existing.id);
    if (error) throw new Error(error.message);
    return { skipped: false as const, action: "updated" as const };
  }

  const { error } = await supabase.from("financial_entry").insert(payload);
  if (error) throw new Error(error.message);
  return { skipped: false as const, action: "created" as const };
}

export async function removeAppointmentRevenue(supabase: Db, appointmentId: string) {
  const { error } = await supabase
    .from("financial_entry")
    .delete()
    .eq("reference_appointment_id", appointmentId);
  if (error) throw new Error(error.message);
}

export async function syncCompletedAppointmentsRevenue(supabase: Db, companyId: string) {
  const { data: appts, error } = await supabase
    .from("appointment")
    .select("id, company_id, customer_name, service_name, professional_name, price, scheduled_at, completed_at")
    .eq("company_id", companyId)
    .eq("status", "concluido");
  if (error) throw new Error(error.message);

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const appt of appts ?? []) {
    const result = await upsertAppointmentRevenue(supabase, appt);
    if (result.skipped) {
      skipped += 1;
    } else if (result.action === "created") {
      created += 1;
    } else {
      updated += 1;
    }
  }

  return { created, updated, skipped, total: appts?.length ?? 0 };
}
