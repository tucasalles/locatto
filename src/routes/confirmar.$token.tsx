import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { confirmAppointmentByToken, getAppointmentByConfirmToken } from "@/lib/appointment.functions";
import { buildPageMeta } from "@/lib/site-meta";
import { formatAppointmentDateTimeLong } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarCheck, CheckCircle2, MapPin, Scissors, User, XCircle } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/confirmar/$token")({
  loader: async ({ params }) => {
    const appt = await getAppointmentByConfirmToken({ data: { token: params.token } });
    return { appt };
  },
  head: ({ loaderData, params }) => {
    const name = loaderData?.appt?.company_name || "Barbearia";
    const title = `Confirmar agendamento — ${name}`;
    const description = `Confirme sua presença no agendamento em ${name}.`;
    return {
      meta: buildPageMeta({
        title,
        description,
        path: `/confirmar/${params.token}`,
      }),
    };
  },
  component: ConfirmarPage,
});

function ConfirmarPage() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const getFn = useServerFn(getAppointmentByConfirmToken);
  const confirmFn = useServerFn(confirmAppointmentByToken);

  const appt = useQuery({
    queryKey: ["confirm-appointment", token],
    queryFn: () => getFn({ data: { token } }),
    retry: false,
  });

  const confirm = useMutation({
    mutationFn: () => confirmFn({ data: { token } }),
    onSuccess: (res) => {
      if (res.alreadyConfirmed) {
        toast.info("Este agendamento já estava confirmado.");
      } else {
        toast.success("Presença confirmada! Te esperamos no horário.");
      }
      qc.invalidateQueries({ queryKey: ["confirm-appointment", token] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (appt.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)] text-muted-foreground">
        Carregando agendamento…
      </div>
    );
  }

  if (!appt.data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface)] px-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="pt-8 pb-8">
            <XCircle className="w-14 h-14 mx-auto text-red-500" />
            <h1 className="text-xl font-bold mt-4">Link inválido</h1>
            <p className="text-sm text-muted-foreground mt-2">
              Não encontramos este agendamento. Verifique se o link está completo ou entre em contato com a barbearia.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const data = appt.data;
  const brand = data.primary_color || "#1B3A4B";
  const when = formatAppointmentDateTimeLong(data.scheduled_at);
  const isCancelled = data.status === "cancelado" || data.status === "nao_compareceu";
  const isConfirmed = data.status === "confirmado" || data.status === "concluido" || data.status === "em_andamento";

  return (
    <div className="min-h-screen bg-[var(--surface)] px-4 py-10">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-6">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white mb-3"
            style={{ backgroundColor: brand }}
          >
            <Scissors className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold">{data.company_name}</h1>
          <p className="text-sm text-muted-foreground">Confirmação de agendamento</p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-4">
            {isCancelled ? (
              <div className="text-center py-4">
                <XCircle className="w-12 h-12 mx-auto text-red-500" />
                <p className="font-semibold mt-3">Agendamento cancelado</p>
                <p className="text-sm text-muted-foreground mt-1">Este horário não está mais ativo.</p>
              </div>
            ) : isConfirmed ? (
              <div className="text-center py-4">
                <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600" />
                <p className="font-semibold mt-3">Agendamento confirmado!</p>
                <p className="text-sm text-muted-foreground mt-1">Obrigado, {data.customer_name}. Te esperamos no horário.</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Olá, <strong className="text-foreground">{data.customer_name}</strong>! Confirme sua presença no horário abaixo:
                </p>
                <div className="space-y-3 text-sm">
                  <div className="flex items-start gap-2">
                    <CalendarCheck className="w-4 h-4 mt-0.5 shrink-0" style={{ color: brand }} />
                    <span className="capitalize">{when}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Scissors className="w-4 h-4 mt-0.5 shrink-0" style={{ color: brand }} />
                    <span>{data.service_name}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <User className="w-4 h-4 mt-0.5 shrink-0" style={{ color: brand }} />
                    <span>{data.professional_name}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={{ color: brand }} />
                    <span>{data.address}</span>
                  </div>
                </div>
                <Button
                  className="w-full text-white"
                  style={{ backgroundColor: brand }}
                  onClick={() => confirm.mutate()}
                  disabled={confirm.isPending}
                >
                  {confirm.isPending ? "Confirmando…" : "Confirmar presença"}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
