import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { processPendingReminders } from "@/lib/reminder-dispatch";

export async function runDailyRecallForAllCompanies() {
  const { data: companies } = await supabaseAdmin.from("company").select("id");
  let totalQueued = 0;

  const { buildRecallForCompany } = await import("@/routes/api/public/hooks/run-recall");

  for (const company of companies ?? []) {
    try {
      const result = await buildRecallForCompany((company as { id: string }).id);
      totalQueued += result.queued;
    } catch (e) {
      console.error("[scheduled] recall error", (company as { id: string }).id, e);
    }
  }

  return { totalQueued };
}

export async function runScheduledJobs(cron: string) {
  if (cron === "0 12 * * *") {
    const recall = await runDailyRecallForAllCompanies();
    const reminders = await processPendingReminders({ limit: 200 });
    return { job: "daily-recall", recall, remindersProcessed: reminders.length };
  }

  if (cron === "*/5 * * * *") {
    const reminders = await processPendingReminders({ limit: 100 });
    return { job: "process-reminders", remindersProcessed: reminders.length };
  }

  return { job: "unknown", cron };
}
