import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product, Purchase, Sale, Transaction } from "./types";

const PAGE = 1000;

/** Supabase caps responses at 1000 rows; page through everything. */
async function fetchAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

const SALE_SELECT =
  "id, sale_date, customer_name, customer_phone, payment_method, note, discount, total, total_cost, created_at, sale_items(id, product_id, quantity, unit_price, unit_cost, line_total, discount, chassis_no, motor_no, products(name, sku, category))";

const PURCHASE_SELECT =
  "id, purchase_date, supplier, invoice_no, note, total_cost, created_at, purchase_items(id, product_id, quantity, list_price, discount_pct, unit_cost, line_total, products(name, sku, category))";

export function getProducts(supabase: SupabaseClient) {
  return fetchAll<Product>((a, b) =>
    supabase.from("products").select("*").order("name").range(a, b),
  );
}

export function getSales(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<Sale>((a, b) =>
    supabase
      .from("sales")
      .select(SALE_SELECT)
      .gte("sale_date", from)
      .lte("sale_date", to)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(a, b)
      .overrideTypes<Sale[], { merge: false }>(),
  );
}

export function getPurchases(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<Purchase>((a, b) =>
    supabase
      .from("purchases")
      .select(PURCHASE_SELECT)
      .gte("purchase_date", from)
      .lte("purchase_date", to)
      .order("purchase_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(a, b)
      .overrideTypes<Purchase[], { merge: false }>(),
  );
}

export function getTransactions(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<Transaction>((a, b) =>
    supabase
      .from("transactions")
      .select("*")
      .gte("txn_date", from)
      .lte("txn_date", to)
      .order("txn_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(a, b),
  );
}

export type Summary = {
  salesRevenue: number;
  salesCount: number;
  itemsSold: number;
  cogs: number;
  grossProfit: number;
  otherIncome: number;
  expenses: number;
  netProfit: number;
  purchases: number;
  totalIncome: number;
};

const sum = <T,>(rows: T[], pick: (r: T) => number) =>
  Math.round(rows.reduce((acc, r) => acc + Number(pick(r) || 0), 0) * 100) / 100;

export function summarize(sales: Sale[], txns: Transaction[], purchases: Purchase[]): Summary {
  const salesRevenue = sum(sales, (s) => s.total);
  const cogs = sum(sales, (s) => s.total_cost);
  const otherIncome = sum(txns.filter((t) => t.type === "income"), (t) => t.amount);
  const expenses = sum(txns.filter((t) => t.type === "expense"), (t) => t.amount);
  const grossProfit = Math.round((salesRevenue - cogs) * 100) / 100;
  return {
    salesRevenue,
    salesCount: sales.length,
    itemsSold: sales.reduce((n, s) => n + s.sale_items.reduce((m, i) => m + i.quantity, 0), 0),
    cogs,
    grossProfit,
    otherIncome,
    expenses,
    netProfit: Math.round((grossProfit + otherIncome - expenses) * 100) / 100,
    purchases: sum(purchases, (p) => p.total_cost),
    totalIncome: Math.round((salesRevenue + otherIncome) * 100) / 100,
  };
}

export type ReportData = {
  from: string;
  to: string;
  sales: Sale[];
  purchases: Purchase[];
  transactions: Transaction[];
  summary: Summary;
};

export async function getReportData(
  supabase: SupabaseClient,
  from: string,
  to: string,
): Promise<ReportData> {
  const [sales, purchases, transactions] = await Promise.all([
    getSales(supabase, from, to),
    getPurchases(supabase, from, to),
    getTransactions(supabase, from, to),
  ]);
  return { from, to, sales, purchases, transactions, summary: summarize(sales, transactions, purchases) };
}

/** Lightweight rows (no line items) for the dashboard's 12-month trend chart. */
export async function getTrendRows(supabase: SupabaseClient, from: string, to: string) {
  const [sales, transactions] = await Promise.all([
    fetchAll<{ sale_date: string; total: number; total_cost: number }>((a, b) =>
      supabase
        .from("sales")
        .select("sale_date, total, total_cost")
        .gte("sale_date", from)
        .lte("sale_date", to)
        .order("sale_date")
        .range(a, b),
    ),
    fetchAll<{ txn_date: string; type: "income" | "expense"; amount: number }>((a, b) =>
      supabase
        .from("transactions")
        .select("txn_date, type, amount")
        .gte("txn_date", from)
        .lte("txn_date", to)
        .order("txn_date")
        .range(a, b),
    ),
  ]);
  return { sales, transactions };
}
