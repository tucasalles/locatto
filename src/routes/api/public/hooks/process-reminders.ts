import { createFileRoute } from "@tanstack/react-router";
import { processPendingReminders } from "@/lib/reminder-dispatch";

export const Route = createFileRoute("/api/public/hooks/process-reminders")({
  server: {
    handlers: {
      POST: async () => {
        try {
          const results = await processPendingReminders();
          return new Response(
            JSON.stringify({ processed: results.length, results, timestamp: new Date().toISOString() }),
            { headers: { "Content-Type": "application/json" } },
          );
        } catch (e: unknown) {
          return new Response(
            JSON.stringify({ error: e instanceof Error ? e.message : String(e) }),
            { status: 500 },
          );
        }
      },
      GET: async () =>
        new Response(JSON.stringify({ ok: true, hint: "POST para processar" }), {
          headers: { "Content-Type": "application/json" },
        }),
    },
  },
});
