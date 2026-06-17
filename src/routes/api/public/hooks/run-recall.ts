import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Daily recall job: runs at 09:00 Brasília via pg_cron.
// Also supports POST { companyId, customerIds[] } to trigger a recall campaign on-demand.

type Body = { companyId?: string; customerIds?: string[] };

export async function buildRecallForCompany(
  companyId: string,
  opts?: { onlyCustomerIds?: string[]; force?: boolean },
) {
  const { data: company } = await supabaseAdmin
    .from("company")
    .select("id, name, nome_fantasia, recall_dias")
    .eq("id", companyId)
    .maybeSingle();
  if (!company) return { queued: 0 };

  const recallDays = company.recall_dias ?? 30;
  const cutoffLast = new Date(Date.now() - recallDays * 86400_000).toISOString();
  const cutoffMsg = new Date(Date.now() - 15 * 86400_000).toISOString();

  let q = supabaseAdmin
    .from("customer")
    .select("id, name, phone, email, last_appointment_at, last_recall_at")
    .eq("company_id", companyId)
    .not("last_appointment_at", "is", null);

  if (opts?.onlyCustomerIds?.length) {
    q = q.in("id", opts.onlyCustomerIds);
  } else {
    q = q.lt("last_appointment_at", cutoffLast);
  }
  if (!opts?.force) {
    q = q.or(`last_recall_at.is.null,last_recall_at.lt.${cutoffMsg}`);
  }

  const { data: customers } = await q;
  if (!customers?.length) return { queued: 0 };

  const companyName = (company.nome_fantasia || company.name) as string;
  const now = new Date();
  const rows = customers
    .filter((c: any) => c.phone || c.email)
    .map((c: any) => {
      const dias = c.last_appointment_at
        ? Math.floor((now.getTime() - new Date(c.last_appointment_at).getTime()) / 86400_000)
        : recallDays;
      return {
        company_id: companyId,
        customer_id: c.id,
        appointment_id: null,
        kind: "recall",
        scheduled_for: now.toISOString(),
        recipient_phone: c.phone,
        recipient_email: c.email,
        message_text: `Oi ${c.name}, faz ${dias} dias desde seu último corte na ${companyName}. Quer agendar? Responda aqui.`,
      };
    });

  if (!rows.length) return { queued: 0 };

  const { error: insErr } = await supabaseAdmin.from("scheduled_message").insert(rows);
  if (insErr) throw new Error(insErr.message);

  await supabaseAdmin
    .from("customer")
    .update({ last_recall_at: now.toISOString(), recovered_at: null })
    .in("id", rows.map((r) => r.customer_id));

  return { queued: rows.length };
}

export async function runRecallCampaign(companyId: string, customerIds?: string[]) {
  const result = await buildRecallForCompany(companyId, {
    onlyCustomerIds: customerIds,
    force: !!customerIds,
  });

  if (result.queued > 0) {
    const { processPendingReminders } = await import("@/lib/reminder-dispatch");
    const dispatch = await processPendingReminders({ limit: Math.max(50, result.queued * 3) });
    const sent = dispatch.filter((d) => d.kind === "recall" && d.sent).length;
    return { ...result, sent, failed: result.queued - sent };
  }

  return { ...result, sent: 0, failed: 0 };
}

export const Route = createFileRoute("/api/public/hooks/run-recall")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Body = {};
        try { body = (await request.json()) as Body; } catch { body = {}; }

        let totalQueued = 0;
        const breakdown: Record<string, number> = {};

        if (body.companyId) {
          const r = await runRecallCampaign(body.companyId, body.customerIds);
          totalQueued += r.queued;
          breakdown[body.companyId] = r.queued;
        } else {
          // Daily: iterate all companies
          const { runDailyRecallForAllCompanies } = await import("@/lib/scheduled-jobs");
          const recall = await runDailyRecallForAllCompanies();
          totalQueued += recall.totalQueued;
          breakdown.__daily__ = recall.totalQueued;
        }

        const { processPendingReminders } = await import("@/lib/reminder-dispatch");
        const dispatch = await processPendingReminders({ limit: 200 });

        return new Response(
          JSON.stringify({
            ok: true,
            totalQueued,
            breakdown,
            dispatched: dispatch.filter((d) => d.sent).length,
            at: new Date().toISOString(),
          }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
      GET: async () => new Response(JSON.stringify({ ok: true, hint: "POST" })),
    },
  },
});
