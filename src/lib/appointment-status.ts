export type AppointmentStatus =
  | "agendado"
  | "confirmado"
  | "em_andamento"
  | "concluido"
  | "cancelado"
  | "nao_compareceu";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  em_andamento: "Em atendimento",
  concluido: "Concluído",
  cancelado: "Cancelado",
  nao_compareceu: "Não compareceu",
};

export const APPOINTMENT_STATUS_STYLES: Record<AppointmentStatus, string> = {
  agendado: "bg-blue-100 text-blue-700 border-blue-200",
  confirmado: "bg-emerald-100 text-emerald-700 border-emerald-200",
  em_andamento: "bg-yellow-100 text-yellow-800 border-yellow-200",
  concluido: "bg-gray-100 text-gray-700 border-gray-200",
  cancelado: "bg-red-100 text-red-700 border-red-200",
  nao_compareceu: "bg-orange-100 text-orange-700 border-orange-200",
};

const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  agendado: ["confirmado", "cancelado", "nao_compareceu"],
  confirmado: ["em_andamento", "cancelado", "nao_compareceu"],
  em_andamento: ["concluido", "cancelado"],
  concluido: [],
  cancelado: ["agendado"],
  nao_compareceu: ["agendado"],
};

export function allowedStatusTransitions(status: string): AppointmentStatus[] {
  return TRANSITIONS[status as AppointmentStatus] ?? [];
}

export function statusActionLabel(target: AppointmentStatus): string {
  const labels: Partial<Record<AppointmentStatus, string>> = {
    confirmado: "Confirmar presença",
    em_andamento: "Iniciar atendimento",
    concluido: "Marcar como concluído",
    cancelado: "Cancelar agendamento",
    nao_compareceu: "Registrar falta",
    agendado: "Reabrir agendamento",
  };
  return labels[target] ?? APPOINTMENT_STATUS_LABELS[target];
}
