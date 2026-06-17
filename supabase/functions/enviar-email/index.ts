import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Payload = {
  tipo: "credenciais_admin" | "convite_equipe" | "confirmacao_agendamento";
  destinatario_email: string;
  destinatario_nome?: string;
  dados: Record<string, unknown>;
};

function esc(s: unknown) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildSubject(payload: Payload) {
  const barbearia = String(payload.dados.nome_barbearia ?? "Barb Zap");
  switch (payload.tipo) {
    case "credenciais_admin":
      return `Acesso ao painel — ${barbearia}`;
    case "convite_equipe":
      return `Convite para equipe — ${barbearia}`;
    case "confirmacao_agendamento":
      return `Confirmação de agendamento — ${barbearia}`;
    default:
      return `Mensagem — ${barbearia}`;
  }
}

function buildHtml(payload: Payload) {
  const nome = esc(payload.destinatario_nome ?? "Olá");
  const barbearia = esc(payload.dados.nome_barbearia ?? "Barbearia");
  const d = payload.dados;

  if (payload.tipo === "confirmacao_agendamento") {
    const livre = d.mensagem_livre ? `<p style="margin:16px 0;color:#334155;">${esc(d.mensagem_livre)}</p>` : "";
    const confirmLink = d.link_confirmar
      ? `<p style="margin:20px 0;"><a href="${esc(d.link_confirmar)}" style="background:#1B3A4B;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;">Confirmar presença</a></p>`
      : "";
    return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;">
      <h2 style="color:#1B3A4B;">Agendamento em ${barbearia}</h2>
      <p>Olá, ${nome}!</p>
      ${livre}
      <ul style="line-height:1.7;padding-left:18px;">
        <li><strong>Serviço:</strong> ${esc(d.servico)}</li>
        <li><strong>Profissional:</strong> ${esc(d.profissional)}</li>
        <li><strong>Data e hora:</strong> ${esc(d.data_hora_formatada)}</li>
        ${d.endereco ? `<li><strong>Endereço:</strong> ${esc(d.endereco)}</li>` : ""}
      </ul>
      ${confirmLink}
      <p style="font-size:12px;color:#64748b;margin-top:24px;">Mensagem automática Barb Zap.</p>
    </div>`;
  }

  if (payload.tipo === "credenciais_admin") {
    return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
      <h2 style="color:#1B3A4B;">Bem-vindo ao ${barbearia}</h2>
      <p>Olá, ${nome}!</p>
      <p>Seu acesso ao painel Barb Zap foi criado:</p>
      <ul><li><strong>Email:</strong> ${esc(d.email_login)}</li><li><strong>Senha temporária:</strong> ${esc(d.senha_temporaria)}</li></ul>
      <p><a href="${esc(d.link_painel)}">Acessar painel</a></p>
    </div>`;
  }

  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
    <h2 style="color:#1B3A4B;">${barbearia}</h2>
    <p>Olá, ${nome}!</p>
    <p>${esc(d.link_convite ? `Você foi convidado como ${d.papel}. Acesse: ${d.link_convite}` : "Você recebeu uma mensagem da plataforma.")}</p>
  </div>`;
}

async function loadEmailConfig() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    return {
      apiKey: Deno.env.get("RESEND_API_KEY")?.trim() ?? "",
      from: Deno.env.get("EMAIL_FROM")?.trim() || "Barb Zap <noreply@barbzap.app.br>",
    };
  }

  const supabase = createClient(url, serviceKey);
  const { data } = await supabase.from("app_config").select("system_settings").limit(1).maybeSingle();
  const s = (data?.system_settings as Record<string, unknown>) ?? {};
  return {
    apiKey: String(s.resend_api_key ?? Deno.env.get("RESEND_API_KEY") ?? "").trim(),
    from: String(s.email_from ?? Deno.env.get("EMAIL_FROM") ?? "").trim() || "Barb Zap <noreply@barbzap.app.br>",
  };
}

async function sendWithResend(opts: { apiKey: string; from: string; to: string; subject: string; html: string }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: opts.from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
    }),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
  }
  return body;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Método não permitido" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let payload: Payload | null = null;
  try {
    payload = (await req.json()) as Payload;
  } catch {
    return new Response(JSON.stringify({ error: "JSON inválido" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!payload?.destinatario_email?.includes("@")) {
    return new Response(JSON.stringify({ error: "Email destinatário inválido" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const config = await loadEmailConfig();
  if (!config.apiKey) {
    console.log("[enviar-email][STUB] payload =", JSON.stringify(payload));
    return new Response(
      JSON.stringify({
        ok: true,
        stub: true,
        message: "Email não configurado. Cadastre a chave Resend no painel master.",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const html = buildHtml(payload);
    const subject = buildSubject(payload);
    await sendWithResend({
      apiKey: config.apiKey,
      from: config.from,
      to: payload.destinatario_email.trim(),
      subject,
      html,
    });
    return new Response(JSON.stringify({ ok: true, stub: false }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[enviar-email] error", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
