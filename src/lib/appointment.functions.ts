import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  enqueueConfirmationMessage,
  formatAddress,
} from "@/lib/appointment-messages";
import {
  allowedStatusTransitions,
  APPOINTMENT_STATUS_LABELS,
  type AppointmentStatus,
} from "@/lib/appointment-status";
import {
  removeAppointmentRevenue,
  syncCompletedAppointmentsRevenue,
  upsertAppointmentRevenue,
} from "@/lib/appointment-finance";
import { processPendingReminders } from "@/lib/reminder-dispatch";
import { isValidPhoneBR, maskPhone, phoneDigits } from "@/lib/format";

const AppointmentStatusSchema = z.enum([
  "agendado",
  "confirmado",
  "em_andamento",
  "concluido",
  "cancelado",
  "nao_compareceu",
]);

const CreateInternalAppointmentSchema = z.object({
  company_id: z.string().uuid(),
  service_id: z.string().uuid(),
  professional_id: z.string().uuid(),
  scheduled_at: z.string().datetime(),
  customer_name: z.string().trim().min(2).max(120),
  customer_phone: z.string().trim().max(30).optional().or(z.literal("")),
  customer_email: z.string().trim().email().optional().or(z.literal("")),
  status: z.enum(["agendado", "confirmado"]).optional().default("agendado"),
  send_notification: z.boolean().optional().default(true),
});

async function findCustomerByPhoneForCompany(
  supabase: SupabaseClient<Database>,
  companyId: string,
  digits: string,
) {
  const { data, error } = await supabase
    .from("customer")
    .select("id, phone, email, name")
    .eq("company_id", companyId);
  if (error) throw new Error(error.message);
  return (data ?? []).find((c) => phoneDigits(c.phone ?? "") === digits) ?? null;
}

export const createInternalAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CreateInternalAppointmentSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: access, error: accessErr } = await context.supabase.rpc("has_company_access", {
      _company_id: data.company_id,
    });
    if (accessErr) throw new Error(accessErr.message);
    if (!access) throw new Error("Sem acesso a esta barbearia");

    const phoneRaw = data.customer_phone?.trim() ?? "";
    if (phoneRaw && !isValidPhoneBR(phoneRaw)) {
      throw new Error("Informe um telefone válido com DDD ou deixe em branco.");
    }

    const { data: company, error: cErr } = await context.supabase
      .from("company")
      .select("id, name, nome_fantasia, endereco, status_cobranca")
      .eq("id", data.company_id)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!company || company.status_cobranca === "cancelado") {
      throw new Error("Barbearia indisponível.");
    }

    const { data: service, error: sErr } = await context.supabase
      .from("service")
      .select("id, name, price, duration_minutes, active")
      .eq("id", data.service_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!service?.active) throw new Error("Serviço indisponível.");

    const { data: pro, error: pErr } = await context.supabase
      .from("professional")
      .select("id, name, active")
      .eq("id", data.professional_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (!pro?.active) throw new Error("Profissional indisponível.");

    const phoneFormatted = phoneRaw ? maskPhone(phoneRaw) : null;
    const digits = phoneRaw ? phoneDigits(phoneRaw) : "";
    let customerId: string | null = null;
    let customerEmail: string | null = data.customer_email?.trim() || null;

    if (digits) {
      let customer = await findCustomerByPhoneForCompany(context.supabase, data.company_id, digits);
      if (!customer) {
        const { data: created, error: insErr } = await context.supabase
          .from("customer")
          .insert({
            company_id: data.company_id,
            name: data.customer_name.trim(),
            phone: phoneFormatted,
            email: customerEmail,
          })
          .select("id, phone, email, name")
          .single();
        if (insErr) throw new Error(`Não foi possível cadastrar o cliente: ${insErr.message}`);
        customer = created;
      } else {
        await context.supabase
          .from("customer")
          .update({
            ...(customerEmail ? { email: customerEmail } : {}),
            name: data.customer_name.trim(),
          })
          .eq("id", customer.id);
      }
      customerId = customer.id;
      customerEmail = customerEmail || customer.email?.trim() || null;
    }

    const { data: appt, error: aErr } = await context.supabase
      .from("appointment")
      .insert({
        company_id: data.company_id,
        customer_id: customerId,
        professional_id: pro.id,
        service_id: service.id,
        customer_name: data.customer_name.trim(),
        customer_phone: phoneFormatted,
        professional_name: pro.name,
        service_name: service.name,
        price: service.price,
        scheduled_at: data.scheduled_at,
        source: "interno",
        status: data.status ?? "agendado",
      })
      .select("id, confirmation_token, scheduled_at, status")
      .single();

    if (aErr) {
      if (aErr.message?.includes("reservado") || aErr.code === "P0001") {
        throw new Error("Esse horário acabou de ser reservado, escolha outro.");
      }
      throw new Error(`Erro ao agendar: ${aErr.message}`);
    }

    let notification: { sent: boolean; channel: string | null; error?: string } = {
      sent: false,
      channel: null,
    };

    if (
      data.send_notification &&
      phoneFormatted &&
      appt.confirmation_token &&
      data.status === "agendado"
    ) {
      try {
        await enqueueConfirmationMessage({
          companyId: data.company_id,
          appointmentId: appt.id,
          confirmationToken: appt.confirmation_token,
          customerName: data.customer_name.trim(),
          customerPhone: phoneFormatted,
          customerEmail,
          serviceName: service.name,
          professionalName: pro.name,
          scheduledAt: appt.scheduled_at,
          companyName: company.nome_fantasia || company.name,
          companyAddress: company.endereco,
        });
        const results = await processPendingReminders({ appointmentId: appt.id, limit: 5 });
        const confirmacao = results.find((r) => r.kind === "confirmacao");
        notification = {
          sent: confirmacao?.sent ?? false,
          channel: confirmacao?.channel ?? null,
          error: (confirmacao as { error?: string })?.error,
        };
      } catch (e: any) {
        notification = { sent: false, channel: null, error: e.message };
      }
    }

    return { appointment: appt, notification };
  });

export const getAppointmentByConfirmToken = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: z.string().uuid() }).parse(input))
  .handler(async ({ data: input }) => {
    const { token } = input;
    const { data: row, error } = await supabaseAdmin
      .from("appointment")
      .select(
        "id, status, scheduled_at, customer_name, service_name, professional_name, confirmation_token, company:company_id(nome_fantasia, name, endereco, primary_color)",
      )
      .eq("confirmation_token", token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;

    const company = row.company as {
      nome_fantasia?: string | null;
      name?: string;
      endereco?: unknown;
      primary_color?: string | null;
    } | null;

    return {
      id: row.id,
      status: row.status,
      scheduled_at: row.scheduled_at,
      customer_name: row.customer_name,
      service_name: row.service_name,
      professional_name: row.professional_name,
      company_name: company?.nome_fantasia || company?.name || "Barbearia",
      address: formatAddress(company?.endereco),
      primary_color: company?.primary_color ?? "#1B3A4B",
    };
  });

export const confirmAppointmentByToken = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: z.string().uuid() }).parse(input))
  .handler(async ({ data: input }) => {
    const { token } = input;

    const { data: rpcResult, error: rpcErr } = await supabaseAdmin.rpc(
      "confirm_appointment_by_token",
      { p_token: token },
    );

    if (!rpcErr && rpcResult && typeof rpcResult === "object") {
      const r = rpcResult as { alreadyConfirmed?: boolean; status?: string };
      return {
        alreadyConfirmed: !!r.alreadyConfirmed,
        status: (r.status ?? "confirmado") as "confirmado",
      };
    }

    const missingFn =
      rpcErr?.message?.includes("confirm_appointment_by_token") ||
      rpcErr?.code === "PGRST202";

    if (!missingFn) {
      throw new Error(rpcErr?.message ?? "Não foi possível confirmar o agendamento.");
    }

    // Fallback legado (quebra se o trigger cancel_appointment_messages antigo ainda existir)
    const { data: appt, error } = await supabaseAdmin
      .from("appointment")
      .select("id, status")
      .eq("confirmation_token", token)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!appt) throw new Error("Agendamento não encontrado.");
    if (appt.status === "cancelado" || appt.status === "nao_compareceu") {
      throw new Error("Este agendamento foi cancelado.");
    }
    if (appt.status === "confirmado" || appt.status === "concluido" || appt.status === "em_andamento") {
      return { alreadyConfirmed: true, status: appt.status };
    }

    const { error: upErr } = await supabaseAdmin
      .from("appointment")
      .update({ status: "confirmado" })
      .eq("id", appt.id)
      .eq("status", "agendado");
    if (upErr) throw new Error(upErr.message);

    return { alreadyConfirmed: false, status: "confirmado" as const };
  });

export const updateAppointmentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        appointment_id: z.string().uuid(),
        company_id: z.string().uuid(),
        status: AppointmentStatusSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: access, error: accessErr } = await context.supabase.rpc("has_company_access", {
      _company_id: data.company_id,
    });
    if (accessErr) throw new Error(accessErr.message);
    if (!access) throw new Error("Sem acesso a esta barbearia");

    const { data: appt, error: fetchErr } = await context.supabase
      .from("appointment")
      .select(
        "id, status, company_id, customer_name, service_name, professional_name, price, scheduled_at, completed_at",
      )
      .eq("id", data.appointment_id)
      .eq("company_id", data.company_id)
      .maybeSingle();
    if (fetchErr) throw new Error(fetchErr.message);
    if (!appt) throw new Error("Agendamento não encontrado");

    const current = appt.status as AppointmentStatus;
    const allowed = allowedStatusTransitions(current);
    if (!allowed.includes(data.status)) {
      throw new Error(
        `Não é possível mudar de ${APPOINTMENT_STATUS_LABELS[current]} para ${APPOINTMENT_STATUS_LABELS[data.status]}`,
      );
    }

    const patch: { status: AppointmentStatus; completed_at?: string | null } = {
      status: data.status,
    };
    if (data.status === "concluido") {
      patch.completed_at = new Date().toISOString();
    } else if (current === "concluido") {
      patch.completed_at = null;
    }

    const { data: updated, error: upErr } = await context.supabase
      .from("appointment")
      .update(patch)
      .eq("id", data.appointment_id)
      .select(
        "id, status, completed_at, company_id, customer_name, service_name, professional_name, price, scheduled_at",
      )
      .single();
    if (upErr) throw new Error(upErr.message);

    if (data.status === "concluido") {
      await upsertAppointmentRevenue(context.supabase, updated);
    } else if (current === "concluido") {
      await removeAppointmentRevenue(context.supabase, data.appointment_id);
    }

    return updated;
  });

export const syncAppointmentRevenues = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ company_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: access, error: accessErr } = await context.supabase.rpc("has_company_access", {
      _company_id: data.company_id,
    });
    if (accessErr) throw new Error(accessErr.message);
    if (!access) throw new Error("Sem acesso a esta barbearia");
    return syncCompletedAppointmentsRevenue(context.supabase, data.company_id);
  });

export const dispatchAppointmentNotifications = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ appointment_id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { data: appt, error } = await supabaseAdmin
      .from("appointment")
      .select(
        "id, company_id, customer_id, customer_name, customer_phone, service_name, professional_name, scheduled_at, confirmation_token, company:company_id(nome_fantasia, name, endereco)",
      )
      .eq("id", data.appointment_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!appt?.confirmation_token) throw new Error("Agendamento não encontrado.");

    let recipientEmail: string | null = null;
    if (appt.customer_id) {
      const { data: cust } = await supabaseAdmin
        .from("customer")
        .select("email")
        .eq("id", appt.customer_id)
        .maybeSingle();
      recipientEmail = cust?.email?.trim() || null;
    }

    const company = appt.company as { nome_fantasia?: string | null; name?: string; endereco?: unknown } | null;
    const { confirmLink } = await enqueueConfirmationMessage({
      companyId: appt.company_id,
      appointmentId: appt.id,
      confirmationToken: appt.confirmation_token,
      customerName: appt.customer_name || "cliente",
      customerPhone: appt.customer_phone || "",
      customerEmail: recipientEmail,
      serviceName: appt.service_name || "serviço",
      professionalName: appt.professional_name || "profissional",
      scheduledAt: appt.scheduled_at,
      companyName: company?.nome_fantasia || company?.name || "Barbearia",
      companyAddress: company?.endereco,
    });

    const results = await processPendingReminders({ appointmentId: appt.id, limit: 5 });

    return { ok: true, confirmLink, results };
  });
