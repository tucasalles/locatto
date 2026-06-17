export const APP_TIMEZONE = "America/Sao_Paulo";

/** Formata data/hora do agendamento no fuso de Brasília (servidor roda em UTC). */
export function formatAppointmentDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${date} às ${time}`;
}

/** Formato longo para página de confirmação (fuso Brasília). */
export function formatAppointmentDateTimeLong(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const datePart = new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(d);
  const time = formatAppointmentTime(d);
  return `${datePart} às ${time}`;
}

/** Apenas hora HH:mm em Brasília. */
export function formatAppointmentTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** Monta instante UTC a partir de data (yyyy-MM-dd) e hora (HH:mm) em Brasília. */
export function zonedDateTimeToUtc(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(utcGuess)).map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const offset = asUtc - utcGuess;
  return new Date(utcGuess - offset);
}

export const formatBRL = (n: number | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(n ?? 0));

/** Apenas dígitos (10 ou 11 para BR). */
export function phoneDigits(v: string) {
  return v.replace(/\D/g, "").slice(0, 11);
}

export function isValidPhoneBR(v: string) {
  const d = phoneDigits(v);
  return d.length >= 10 && d.length <= 11;
}

/** Dígitos para Evolution API / WhatsApp (BR: prefixo 55). */
export function toWhatsAppDigits(v: string) {
  const d = v.replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("55") && d.length >= 12) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

/** Máscara CEP: 00000-000 */
export function maskCEP(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.replace(/^(\d{5})(\d)/, "$1-$2");
}

/** Máscara brasileira: (11) 3333-4444 ou (11) 99999-9999 */
export function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/^(\d{0,2})(\d{0,4})(\d{0,4}).*/, (_, a, b, c) =>
      [a && `(${a}`, a && a.length === 2 ? ") " : "", b, c && `-${c}`].filter(Boolean).join(""),
    );
  }
  return d.replace(/^(\d{2})(\d{5})(\d{4}).*/, "($1) $2-$3");
}
