export type DayHours = { open: boolean; from: string; to: string };
export type BusinessHours = Record<string, DayHours>;

export const BUSINESS_DAYS = [
  { key: "dom", label: "Domingo" },
  { key: "seg", label: "Segunda" },
  { key: "ter", label: "Terça" },
  { key: "qua", label: "Quarta" },
  { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" },
  { key: "sab", label: "Sábado" },
] as const;

const DAY_KEYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;

export function defaultBusinessHours(): BusinessHours {
  const r: BusinessHours = {};
  for (const d of BUSINESS_DAYS) {
    r[d.key] = { open: d.key !== "dom", from: "09:00", to: "19:00" };
  }
  return r;
}

export function parseBusinessHours(raw: unknown): BusinessHours {
  const out = defaultBusinessHours();
  if (!raw || typeof raw !== "object") return out;

  for (const d of BUSINESS_DAYS) {
    const entry = (raw as Record<string, unknown>)[d.key];
    if (entry === null) {
      out[d.key] = { open: false, from: "09:00", to: "19:00" };
      continue;
    }
    if (!entry || typeof entry !== "object") continue;

    const e = entry as Record<string, unknown>;
    if (typeof e.open === "boolean") {
      out[d.key] = {
        open: e.open,
        from: String(e.from ?? "09:00").slice(0, 5),
        to: String(e.to ?? "19:00").slice(0, 5),
      };
      continue;
    }

    const from = e.open ?? e.from;
    const to = e.close ?? e.to;
    if (typeof from === "string" && typeof to === "string") {
      out[d.key] = { open: true, from: from.slice(0, 5), to: to.slice(0, 5) };
    } else {
      out[d.key] = { open: false, from: "09:00", to: "19:00" };
    }
  }

  return out;
}

export function dayKeyFromDate(date: Date): string {
  return DAY_KEYS[date.getDay()];
}

export function isDayOpen(hours: BusinessHours, date: Date): boolean {
  return hours[dayKeyFromDate(date)]?.open ?? false;
}

export function generateTimeSlots(
  hours: BusinessHours,
  date: Date,
  intervalMinutes = 30,
  minDurationMinutes = 0,
): string[] {
  const day = hours[dayKeyFromDate(date)];
  if (!day?.open) return [];

  const [fromH, fromM] = day.from.split(":").map(Number);
  const [toH, toM] = day.to.split(":").map(Number);
  let start = fromH * 60 + fromM;
  const end = toH * 60 + toM;

  const list: string[] = [];
  while (start < end) {
    if (minDurationMinutes === 0 || start + minDurationMinutes <= end) {
      const h = Math.floor(start / 60);
      const m = start % 60;
      list.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
    start += intervalMinutes;
  }
  return list;
}

export function isWithinBusinessHours(hours: BusinessHours, scheduledAt: Date): boolean {
  const day = hours[dayKeyFromDate(scheduledAt)];
  if (!day?.open) return false;

  const [fromH, fromM] = day.from.split(":").map(Number);
  const [toH, toM] = day.to.split(":").map(Number);
  const minutes = scheduledAt.getHours() * 60 + scheduledAt.getMinutes();
  const start = fromH * 60 + fromM;
  const end = toH * 60 + toM;

  return minutes >= start && minutes < end;
}
