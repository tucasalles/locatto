import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { formatAppointmentDateTime } from "@/lib/format";

export function formatAddress(endereco: unknown): string {
  if (!endereco || typeof endereco !== "object") return "consulte a barbearia";
  const e = endereco as Record<string, string>;
  const parts = [e.logradouro, e.numero, e.complemento, e.bairro, e.cidade, e.uf].filter(Boolean);
  return parts.length ? parts.join(", ") : "consulte a barbearia";
}

export async function resolvePublicBaseUrl(): Promise<string> {
  const fromEnv = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
  if (fromEnv) return fromEnv;

  const { data } = await supabaseAdmin
    .from("app_config")
    .select("system_settings")
    .limit(1)
    .maybeSingle();
  const settings = (data?.system_settings as Record<string, unknown>) ?? {};
  const fromDb = String(settings.public_base_url ?? "").trim().replace(/\/$/, "");
  return fromDb || "http://localhost:5173";
}

export function buildConfirmLink(baseUrl: string, token: string) {
  return `${baseUrl.replace(/\/$/, "")}/confirmar/${token}`;
}

export function buildConfirmationMessage(opts: {
  customerName: string;
  companyName: string;
  serviceName: string;
  professionalName: string;
  scheduledAt: string;
  address: string;
  confirmLink: string;
}) {
  const when = formatAppointmentDateTime(opts.scheduledAt);
  return [
    `Olá, ${opts.customerName}! Você tem um agendamento em ${opts.companyName}:`,
    "",
    `📅 ${when}`,
    `✂️ ${opts.serviceName} com ${opts.professionalName}`,
    `📍 ${opts.address}`,
    "",
    "Confirme seu horário clicando no link:",
    opts.confirmLink,
  ].join("\n");
}

export async function enqueueConfirmationMessage(opts: {
  companyId: string;
  appointmentId: string;
  confirmationToken: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  serviceName: string;
  professionalName: string;
  scheduledAt: string;
  companyName: string;
  companyAddress: unknown;
}) {
  const baseUrl = await resolvePublicBaseUrl();
  const confirmLink = buildConfirmLink(baseUrl, opts.confirmationToken);
  const messageText = buildConfirmationMessage({
    customerName: opts.customerName,
    companyName: opts.companyName,
    serviceName: opts.serviceName,
    professionalName: opts.professionalName,
    scheduledAt: opts.scheduledAt,
    address: formatAddress(opts.companyAddress),
    confirmLink,
  });

  const { error } = await supabaseAdmin.from("scheduled_message").upsert(
    {
      company_id: opts.companyId,
      appointment_id: opts.appointmentId,
      kind: "confirmacao",
      scheduled_for: new Date().toISOString(),
      recipient_phone: opts.customerPhone,
      recipient_email: opts.customerEmail,
      message_text: messageText,
      status: "pendente",
      last_error: null,
    },
    { onConflict: "appointment_id,kind" },
  );

  if (error) throw new Error(`Fila de mensagens: ${error.message}`);
  return { confirmLink, messageText };
}
