import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { toWhatsAppDigits } from "@/lib/format";

export type ScheduledMsg = {
  id: string;
  company_id: string;
  appointment_id: string | null;
  customer_id?: string | null;
  kind: string;
  recipient_phone: string | null;
  recipient_email: string | null;
  message_text: string;
  attempts: number;
};

async function sendViaEvolution(opts: {
  url: string;
  apiKey: string;
  instance: string;
  phone: string;
  text: string;
}) {
  const base = opts.url.replace(/\/+$/, "");
  const res = await fetch(`${base}/message/sendText/${encodeURIComponent(opts.instance)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: opts.apiKey },
    body: JSON.stringify({
      number: toWhatsAppDigits(opts.phone),
      text: opts.text,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Evolution ${res.status}: ${body.slice(0, 300)}`);
  }
  return true;
}

async function sendViaEmail(opts: {
  email: string;
  text: string;
  companyName: string;
  customerName?: string | null;
}) {
  const { error } = await supabaseAdmin.functions.invoke("enviar-email", {
    body: {
      tipo: "confirmacao_agendamento",
      destinatario_email: opts.email,
      destinatario_nome: opts.customerName ?? undefined,
      dados: {
        nome_barbearia: opts.companyName,
        servico: "—",
        profissional: "—",
        data_hora_formatada: opts.text,
        mensagem_livre: opts.text,
      },
    },
  });
  if (error) throw new Error(`Email: ${error.message ?? error}`);
  return true;
}

export async function processScheduledMessage(msg: ScheduledMsg) {
  const isRecall = msg.kind === "recall" || !msg.appointment_id;

  let customerPhone = msg.recipient_phone;
  let customerName: string | null = null;
  let customerEmail = msg.recipient_email?.trim() || "";

  if (!isRecall) {
    const { data: appt } = await supabaseAdmin
      .from("appointment")
      .select("status, customer_phone, customer_name")
      .eq("id", msg.appointment_id!)
      .maybeSingle();

    if (!appt) {
      await supabaseAdmin
        .from("scheduled_message")
        .update({ status: "falha", last_error: "Agendamento não encontrado" })
        .eq("id", msg.id);
      return { sent: false, channel: null as string | null };
    }
    if (appt.status === "cancelado" || appt.status === "nao_compareceu") {
      await supabaseAdmin
        .from("scheduled_message")
        .update({ status: "pulada" })
        .eq("id", msg.id);
      return { sent: false, channel: null };
    }

    customerPhone = customerPhone || appt.customer_phone || "";
    customerName = appt.customer_name;
  } else if (msg.customer_id) {
    const { data: cust } = await supabaseAdmin
      .from("customer")
      .select("name, phone, email")
      .eq("id", msg.customer_id)
      .maybeSingle();
    customerPhone = customerPhone || cust?.phone || "";
    customerName = cust?.name ?? null;
    customerEmail = customerEmail || cust?.email?.trim() || "";
  }

  const { data: company } = await supabaseAdmin
    .from("company")
    .select("id, name, nome_fantasia, whatsapp_instance_name, whatsapp_connected")
    .eq("id", msg.company_id)
    .maybeSingle();

  const { data: appCfg } = await supabaseAdmin
    .from("app_config")
    .select("system_settings")
    .limit(1)
    .maybeSingle();

  const settings = (appCfg?.system_settings as Record<string, unknown>) ?? {};
  const evoUrl = settings.evolution_api_url as string | undefined;
  const evoKey = settings.evolution_api_key as string | undefined;

  const phone = customerPhone || "";
  const waDigits = toWhatsAppDigits(phone);
  const companyName = (company?.nome_fantasia || company?.name || "Barbearia") as string;
  const canTryWhats = !!(evoUrl && evoKey && company?.whatsapp_instance_name && waDigits);

  let usedChannel: "whatsapp" | "email" | null = null;
  let lastError: string | null = null;

  if (!evoUrl || !evoKey) {
    lastError = "Evolution API não configurada (super admin)";
  } else if (!company?.whatsapp_instance_name) {
    lastError = "WhatsApp não configurado na barbearia";
  } else if (!waDigits) {
    lastError = "Telefone do cliente inválido";
  }

  if (canTryWhats) {
    try {
      await sendViaEvolution({
        url: evoUrl!,
        apiKey: evoKey!,
        instance: company!.whatsapp_instance_name!,
        phone: waDigits,
        text: msg.message_text,
      });
      usedChannel = "whatsapp";
      if (!company?.whatsapp_connected) {
        await supabaseAdmin
          .from("company")
          .update({ whatsapp_connected: true })
          .eq("id", msg.company_id);
      }
    } catch (e: unknown) {
      lastError = String(e instanceof Error ? e.message : e);
    }
  }

  const customerEmailFinal = customerEmail;
  if (!usedChannel && customerEmailFinal.includes("@")) {
    try {
      await sendViaEmail({
        email: customerEmailFinal,
        text: msg.message_text,
        companyName,
        customerName,
      });
      usedChannel = "email";
    } catch (e: unknown) {
      lastError = (lastError ? `${lastError} | ` : "") + String(e instanceof Error ? e.message : e);
    }
  }

  if (usedChannel) {
    await supabaseAdmin
      .from("scheduled_message")
      .update({
        status: "enviada",
        channel: usedChannel,
        sent_at: new Date().toISOString(),
        attempts: msg.attempts + 1,
        last_error: null,
      })
      .eq("id", msg.id);
    return { sent: true, channel: usedChannel };
  }

  const newAttempts = msg.attempts + 1;
  await supabaseAdmin
    .from("scheduled_message")
    .update({
      status: newAttempts >= 5 ? "falha" : "pendente",
      attempts: newAttempts,
      last_error: lastError ?? "Sem canal (conecte WhatsApp em Configurações ou informe e-mail do cliente)",
    })
    .eq("id", msg.id);
  return { sent: false, channel: null, error: lastError };
}

export async function processPendingReminders(opts?: { appointmentId?: string; limit?: number }) {
  let query = supabaseAdmin
    .from("scheduled_message")
    .select("id, company_id, appointment_id, customer_id, kind, recipient_phone, recipient_email, message_text, attempts")
    .eq("status", "pendente")
    .lte("scheduled_for", new Date().toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(opts?.limit ?? 50);

  if (opts?.appointmentId) {
    query = query.eq("appointment_id", opts.appointmentId);
  }

  const { data: pending, error } = await query;
  if (error) throw new Error(error.message);

  const list = (pending ?? []) as ScheduledMsg[];
  const results = [];
  for (const m of list) {
    try {
      results.push({ id: m.id, kind: m.kind, ...(await processScheduledMessage(m)) });
    } catch (e: unknown) {
      await supabaseAdmin
        .from("scheduled_message")
        .update({
          last_error: String(e instanceof Error ? e.message : e),
          attempts: m.attempts + 1,
        })
        .eq("id", m.id);
      results.push({ id: m.id, kind: m.kind, sent: false, error: String(e) });
    }
  }
  return results;
}
