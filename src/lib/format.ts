import { TIME_ZONE } from "./constants";

const moneyFmt = new Intl.NumberFormat("en-LK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "Rs. 12,345.00" */
export function money(value: number | string | null | undefined) {
  const n = Number(value ?? 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}Rs. ${moneyFmt.format(Math.abs(n))}`;
}

/** "12,345.00" (no currency, for tables/CSV) */
export function amount(value: number | string | null | undefined) {
  return moneyFmt.format(Number(value ?? 0));
}

/** Today's date in Sri Lanka as YYYY-MM-DD */
export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** Current month in Sri Lanka as YYYY-MM */
export function thisMonthISO() {
  return todayISO().slice(0, 7);
}

export function isISODate(s: string | undefined | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function isISOMonth(s: string | undefined | null): s is string {
  return !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** First and last day (YYYY-MM-DD) of a YYYY-MM month */
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, "0")}`,
    days: last,
  };
}

/** "30 Nov 2026" */
export function formatDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "30 Nov 2026, 2:15 pm" in Sri Lanka time, for timestamps */
export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: TIME_ZONE,
  });
}

/** "November 2026" */
export function formatMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Unit cost after purchase discount */
export function discountedCost(listPrice: number, discountPct: number) {
  return Math.round(listPrice * (1 - discountPct / 100) * 100) / 100;
}

/** Current time in Sri Lanka as HH:MM */
export function nowTimeHM() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

/** "14:05:00" -> "2:05 PM" */
export function formatTime(hms: string) {
  const [h, m] = hms.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${suffix}`;
}
