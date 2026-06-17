import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enqueueConfirmationMessage } from "@/lib/appointment-messages";
import { maskPhone, phoneDigits, isValidPhoneBR } from "@/lib/format";
import { isWithinBusinessHours, parseBusinessHours } from "@/lib/business-hours";
import { processPendingReminders } from "@/lib/reminder-dispatch";

const BookingSchema = z.object({
  slug: z.string().min(1),
  service_id: z.string().uuid(),
  professional_id: z.string().uuid(),
  scheduled_at: z.string().datetime(),
  customer_name: z.string().trim().min(2).max(120),
  customer_phone: z.string().trim().min(8).max(30),
  customer_email: z.string().trim().email().optional().or(z.literal("")),
});

async function findCustomerByPhone(companyId: string, digits: string) {
  const { data, error } = await supabaseAdmin
    .from("customer")
    .select("id, phone, email")
    .eq("company_id", companyId);
  if (error) throw new Error(error.message);
  return (data ?? []).find((c) => phoneDigits(c.phone) === digits) ?? null;
}

export const createPublicBooking = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => BookingSchema.parse(input))
  .handler(async ({ data }) => {
    if (!isValidPhoneBR(data.customer_phone)) {
      throw new Error("Informe um telefone válido com DDD.");
    }

    const { data: company, error: cErr } = await supabaseAdmin
      .from("company")
      .select("id, name, nome_fantasia, slug, status_cobranca, endereco, business_hours")
      .eq("slug", data.slug)
      .maybeSingle();
    if (cErr) throw new Error(cErr.message);
    if (!company || company.status_cobranca === "cancelado") {
      throw new Error("Barbearia não encontrada ou indisponível.");
    }

    const { data: service, error: sErr } = await supabaseAdmin
      .from("service")
      .select("id, name, price, duration_minutes, active")
      .eq("id", data.service_id)
      .eq("company_id", company.id)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!service?.active) throw new Error("Serviço indisponível.");

    const { data: pro, error: pErr } = await supabaseAdmin
      .from("professional")
      .select("id, name, active")
      .eq("id", data.professional_id)
      .eq("company_id", company.id)
      .maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (!pro?.active) throw new Error("Profissional indisponível.");

    if (new Date(data.scheduled_at).getTime() <= Date.now()) {
      throw new Error("Não é possível agendar em um horário que já passou.");
    }

    const hours = parseBusinessHours(company.business_hours);
    const scheduledAt = new Date(data.scheduled_at);
    if (!isWithinBusinessHours(hours, scheduledAt)) {
      throw new Error("Horário fora do funcionamento da barbearia.");
    }

    const phoneFormatted = maskPhone(data.customer_phone);
    const digits = phoneDigits(data.customer_phone);
    let customer = await findCustomerByPhone(company.id, digits);

    if (!customer) {
      const { data: created, error: insErr } = await supabaseAdmin
        .from("customer")
        .insert({
          company_id: company.id,
          name: data.customer_name.trim(),
          phone: phoneFormatted,
          email: data.customer_email?.trim() || null,
        })
        .select("id, phone, email")
        .single();
      if (insErr) throw new Error(`Não foi possível cadastrar o cliente: ${insErr.message}`);
      customer = created;
    } else if (data.customer_email?.trim()) {
      await supabaseAdmin
        .from("customer")
        .update({ email: data.customer_email.trim(), name: data.customer_name.trim() })
        .eq("id", customer.id);
    }

    const { data: appt, error: aErr } = await supabaseAdmin
      .from("appointment")
      .insert({
        company_id: company.id,
        customer_id: customer.id,
        professional_id: pro.id,
        service_id: service.id,
        customer_name: data.customer_name.trim(),
        customer_phone: phoneFormatted,
        professional_name: pro.name,
        service_name: service.name,
        price: service.price,
        scheduled_at: data.scheduled_at,
        source: "online",
        status: "agendado",
      })
      .select("id, confirmation_token, scheduled_at")
      .single();

    if (aErr) {
      if (aErr.message?.includes("reservado") || aErr.code === "P0001") {
        throw new Error("Esse horário acabou de ser reservado, escolha outro.");
      }
      throw new Error(`Erro ao agendar: ${aErr.message}`);
    }

    if (!appt.confirmation_token) {
      throw new Error("Erro ao gerar link de confirmação.");
    }

    const { confirmLink } = await enqueueConfirmationMessage({
      companyId: company.id,
      appointmentId: appt.id,
      confirmationToken: appt.confirmation_token,
      customerName: data.customer_name.trim(),
      customerPhone: phoneFormatted,
      customerEmail: data.customer_email?.trim() || customer.email?.trim() || null,
      serviceName: service.name,
      professionalName: pro.name,
      scheduledAt: appt.scheduled_at,
      companyName: company.nome_fantasia || company.name,
      companyAddress: company.endereco,
    });

    const notifyResults = await processPendingReminders({
      appointmentId: appt.id,
      limit: 5,
    });
    const confirmacao = notifyResults.find((r) => r.kind === "confirmacao");

    return {
      appointment_id: appt.id,
      confirmation_token: appt.confirmation_token,
      confirm_link: confirmLink,
      notification: {
        sent: confirmacao?.sent ?? false,
        channel: confirmacao?.channel ?? null,
        error: (confirmacao as { error?: string })?.error ?? null,
      },
    };
  });

export const getPublicCompanyBySlug = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const { data: company, error } = await supabaseAdmin
      .from("company")
      .select("name, nome_fantasia, logo_url")
      .eq("slug", data.slug)
      .neq("status_cobranca", "cancelado")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return company;
  });
