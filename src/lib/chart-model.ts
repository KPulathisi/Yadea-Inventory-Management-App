// Pure helpers that shape report data into chart series for the dashboard.
import { CATEGORIES } from "./constants";
import { monthRange } from "./format";
import type { Sale, Transaction } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Categorical colors (validated light palette; orange first to match the brand,
 * then blue, aqua, yellow, magenta, green). Colors follow the entity, never its rank.
 */
export const SERIES_COLORS = ["#f47230", "#257de0", "#00b894", "#f2a600", "#ee7fac", "#008a17"] as const;
export const OTHER_COLOR = "#9ca3af";

export const CATEGORY_COLORS: Record<string, string> = {
  bike: SERIES_COLORS[0],
  spare_part: SERIES_COLORS[1],
  accessory: SERIES_COLORS[2],
};

export type DailyPoint = { day: string; date: string; revenue: number; profit: number; count: number };

/** One point per day of the month (zero days included so the axis is continuous). */
export function dailySales(sales: Sale[], month: string): DailyPoint[] {
  const { days } = monthRange(month);
  const points: DailyPoint[] = Array.from({ length: days }, (_, i) => {
    const day = String(i + 1).padStart(2, "0");
    return { day, date: `${month}-${day}`, revenue: 0, profit: 0, count: 0 };
  });
  for (const s of sales) {
    const p = points[Number(s.sale_date.slice(8, 10)) - 1];
    if (!p) continue;
    p.revenue = round2(p.revenue + Number(s.total));
    p.profit = round2(p.profit + Number(s.total) - Number(s.total_cost));
    p.count += 1;
  }
  return points;
}

export type Slice = { key: string; label: string; value: number; color: string };

export function salesByCategory(sales: Sale[]): Slice[] {
  const totals = new Map<string, number>();
  for (const s of sales) {
    for (const i of s.sale_items) {
      const cat = i.products?.category ?? "accessory";
      totals.set(cat, (totals.get(cat) ?? 0) + Number(i.line_total));
    }
  }
  return CATEGORIES.map((c) => ({
    key: c.value,
    label: c.label,
    value: round2(totals.get(c.value) ?? 0),
    color: CATEGORY_COLORS[c.value],
  })).filter((s) => s.value > 0);
}

/** Largest expense categories get their own slice; the rest fold into "Other". */
export function expensesByCategory(txns: Transaction[], maxSlices = 5): Slice[] {
  const totals = new Map<string, number>();
  for (const t of txns) {
    if (t.type !== "expense") continue;
    totals.set(t.category, (totals.get(t.category) ?? 0) + Number(t.amount));
  }
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const fold = sorted.length > maxSlices + 1;
  const main = fold ? sorted.slice(0, maxSlices) : sorted;
  const slices: Slice[] = main.map(([label, value], i) => ({
    key: label,
    label,
    value: round2(value),
    color: SERIES_COLORS[i % SERIES_COLORS.length],
  }));
  if (fold) {
    const rest = sorted.slice(maxSlices).reduce((n, [, v]) => n + v, 0);
    slices.push({ key: "__other", label: "Other", value: round2(rest), color: OTHER_COLOR });
  }
  return slices;
}

/** The last `count` months ending with `month`, oldest first (YYYY-MM). */
export function lastMonths(month: string, count: number): string[] {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export type TrendPoint = {
  month: string;
  revenue: number;
  expenses: number;
  netProfit: number;
};

/** Monthly revenue, expenses and net profit (gross profit + other income − expenses). */
export function monthlyTrend(
  months: string[],
  sales: { sale_date: string; total: number; total_cost: number }[],
  txns: { txn_date: string; type: "income" | "expense"; amount: number }[],
): TrendPoint[] {
  const acc = new Map(months.map((m) => [m, { revenue: 0, cogs: 0, income: 0, expenses: 0 }]));
  for (const s of sales) {
    const a = acc.get(s.sale_date.slice(0, 7));
    if (!a) continue;
    a.revenue += Number(s.total);
    a.cogs += Number(s.total_cost);
  }
  for (const t of txns) {
    const a = acc.get(t.txn_date.slice(0, 7));
    if (!a) continue;
    if (t.type === "income") a.income += Number(t.amount);
    else a.expenses += Number(t.amount);
  }
  return months.map((month) => {
    const a = acc.get(month)!;
    return {
      month,
      revenue: round2(a.revenue),
      expenses: round2(a.expenses),
      netProfit: round2(a.revenue - a.cogs + a.income - a.expenses),
    };
  });
}
