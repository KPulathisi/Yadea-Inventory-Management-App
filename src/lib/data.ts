import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cashAmount, DEFAULT_DISCOUNT_PCT, type PaymentPart } from "./constants";
import { isRepairJob, isWarrantyJob } from "./job-model";
import type {
  BankDeposit,
  BikeModel,
  Job,
  Product,
  Purchase,
  PurchasePayment,
  ServiceType,
  ShopSettings,
  Transaction,
} from "./types";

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

const JOB_SELECT =
  "*, job_parts(id, product_id, quantity, unit_price, unit_cost, line_total, is_warranty, products(name, sku, category, image_path, quantity, selling_price))";

const PURCHASE_SELECT =
  "id, purchase_date, status, received_date, supplier, invoice_no, note, total_cost, created_at, purchase_items(id, product_id, quantity, list_price, discount_pct, unit_cost, line_total, products(name, sku, category)), purchase_payments(id, pay_date, amount, method, split, note, created_at)";

/** Payments oldest first, so a purchase reads advance first, then the rest. */
function sortPayments(rows: Purchase[]) {
  for (const p of rows) {
    p.purchase_payments.sort((a, b) => a.pay_date.localeCompare(b.pay_date) || a.created_at.localeCompare(b.created_at));
  }
  return rows;
}

/** What has been paid to the supplier for a purchase so far. */
export function purchasePaid(p: Pick<Purchase, "purchase_payments">) {
  return Math.round(p.purchase_payments.reduce((n, x) => n + Number(x.amount), 0) * 100) / 100;
}

/** What is still owed to the supplier for a purchase. */
export function purchaseBalance(p: Pick<Purchase, "purchase_payments" | "total_cost">) {
  return Math.round((Number(p.total_cost) - purchasePaid(p)) * 100) / 100;
}

export function getProducts(supabase: SupabaseClient) {
  return fetchAll<Product>((a, b) =>
    supabase.from("products").select("*").order("name").range(a, b),
  );
}

export async function getSettings(supabase: SupabaseClient): Promise<ShopSettings> {
  const [settings, services, models] = await Promise.all([
    supabase.from("settings").select("purchase_discount_pct, opening_balance, opening_balance_date").maybeSingle(),
    supabase.from("service_types").select("code, name, price, sort").order("sort"),
    supabase.from("bike_models").select("id, name").order("name"),
  ]);
  const error = settings.error ?? services.error ?? models.error;
  if (error) throw new Error(error.message);
  return {
    purchaseDiscountPct: Number(settings.data?.purchase_discount_pct ?? DEFAULT_DISCOUNT_PCT),
    openingBalance: Number(settings.data?.opening_balance ?? 0),
    openingBalanceDate: (settings.data?.opening_balance_date as string | null) ?? null,
    services: (services.data ?? []).map((s) => ({ ...s, price: Number(s.price) })) as ServiceType[],
    bikeModels: (models.data ?? []) as BikeModel[],
  };
}

/** Jobs completed between two dates (inclusive), newest first. */
export function getCompletedJobs(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<Job>((a, b) =>
    supabase
      .from("jobs")
      .select(JOB_SELECT)
      .eq("status", "completed")
      .gte("completed_date", from)
      .lte("completed_date", to)
      .order("completed_date", { ascending: false })
      .order("job_no", { ascending: false })
      .range(a, b)
      .overrideTypes<Job[], { merge: false }>(),
  );
}

/** Every job that is not completed yet, oldest first (they have waited longest). */
export function getOpenJobs(supabase: SupabaseClient) {
  return fetchAll<Job>((a, b) =>
    supabase
      .from("jobs")
      .select(JOB_SELECT)
      .eq("status", "open")
      .order("job_date")
      .order("job_no")
      .range(a, b)
      .overrideTypes<Job[], { merge: false }>(),
  );
}

export async function getJob(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<Job, { merge: false }>();
  if (error) throw new Error(error.message);
  return data as Job | null;
}

/** Search all jobs by vehicle no., phone, customer name or job no. (latest 50). */
export async function searchJobs(supabase: SupabaseClient, query: string) {
  // Keep only characters that can't break PostgREST's filter syntax.
  const q = query.replace(/[^\p{L}\p{N} \-+]/gu, " ").trim().slice(0, 50);
  if (!q) return [];
  const like = `*${q.replace(/\s+/g, "*")}*`; // * is PostgREST's wildcard
  const filters = [`vehicle_no.ilike.${like}`, `customer_phone.ilike.${like}`, `customer_name.ilike.${like}`];
  // "#12" arrives here as "12" (the # was stripped above)
  if (/^\d{1,9}$/.test(q)) filters.push(`job_no.eq.${q}`);
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .or(filters.join(","))
    .order("job_date", { ascending: false })
    .order("job_no", { ascending: false })
    .limit(50)
    .overrideTypes<Job[], { merge: false }>();
  if (error) throw new Error(error.message);
  return (data ?? []) as Job[];
}

export type Advance = Pick<
  Job,
  | "id"
  | "job_no"
  | "advance"
  | "advance_method"
  | "advance_split"
  | "advance_date"
  | "customer_name"
  | "vehicle_no"
  | "status"
>;

/** Advances taken between two dates (on any job, open or completed). */
export function getAdvances(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<Advance>((a, b) =>
    supabase
      .from("jobs")
      .select("id, job_no, advance, advance_method, advance_split, advance_date, customer_name, vehicle_no, status")
      .gt("advance", 0)
      .gte("advance_date", from)
      .lte("advance_date", to)
      .order("advance_date")
      .order("job_no")
      .range(a, b),
  );
}

/** Purchases whose stock came in between two dates, newest first. */
export async function getReceivedPurchases(supabase: SupabaseClient, from: string, to: string) {
  const rows = await fetchAll<Purchase>((a, b) =>
    supabase
      .from("purchases")
      .select(PURCHASE_SELECT)
      .eq("status", "received")
      .gte("received_date", from)
      .lte("received_date", to)
      .order("received_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(a, b)
      .overrideTypes<Purchase[], { merge: false }>(),
  );
  return sortPayments(rows);
}

/** Purchases still waiting for their stock (an advance may be paid), oldest first. */
export async function getOrderedPurchases(supabase: SupabaseClient) {
  const rows = await fetchAll<Purchase>((a, b) =>
    supabase
      .from("purchases")
      .select(PURCHASE_SELECT)
      .eq("status", "ordered")
      .order("purchase_date")
      .order("created_at")
      .range(a, b)
      .overrideTypes<Purchase[], { merge: false }>(),
  );
  return sortPayments(rows);
}

export type SupplierPayment = PurchasePayment & {
  purchase_id: string;
  purchases: Pick<Purchase, "supplier" | "invoice_no" | "status" | "purchase_date"> | null;
};

/** Money paid to suppliers between two dates (advances and the rest), newest first. */
export function getSupplierPayments(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<SupplierPayment>((a, b) =>
    supabase
      .from("purchase_payments")
      .select("id, purchase_id, pay_date, amount, method, split, note, created_at, purchases(supplier, invoice_no, status, purchase_date)")
      .gte("pay_date", from)
      .lte("pay_date", to)
      .order("pay_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(a, b)
      .overrideTypes<SupplierPayment[], { merge: false }>(),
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

/** Bank deposits between two dates, newest first. */
export function getDeposits(supabase: SupabaseClient, from: string, to: string) {
  return fetchAll<BankDeposit>((a, b) =>
    supabase
      .from("bank_deposits")
      .select("*")
      .gte("deposit_date", from)
      .lte("deposit_date", to)
      .order("deposit_date", { ascending: false })
      .order("deposit_time", { ascending: false })
      .range(a, b),
  );
}

export type Summary = {
  jobsCount: number;
  freeServices: number;
  bodyServices: number;
  fullServices: number;
  repairs: number;
  warrantyJobs: number;
  serviceIncome: number;
  repairIncome: number;
  partsIncome: number;
  discounts: number;
  /** What customers paid for completed jobs (after discounts). */
  revenue: number;
  /** Cost of the parts customers paid for. */
  partsCost: number;
  /** Cost of the parts given free under warranty. */
  warrantyCost: number;
  grossProfit: number;
  otherIncome: number;
  expenses: number;
  netProfit: number;
  /** Cost of the stock that came in. */
  stockReceived: number;
  /** Money paid to suppliers (advances and the rest), by any method. */
  supplierPayments: number;
  advancesReceived: number;
};

const sum = <T,>(rows: T[], pick: (r: T) => number) =>
  Math.round(rows.reduce((acc, r) => acc + Number(pick(r) || 0), 0) * 100) / 100;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function summarize(
  jobs: Job[],
  txns: Transaction[],
  purchases: Purchase[],
  supplierPayments: SupplierPayment[],
  advances: Advance[],
): Summary {
  const revenue = sum(jobs, (j) => j.total);
  const partsCost = sum(jobs, (j) => j.parts_cost);
  const warrantyCost = sum(jobs, (j) => j.warranty_cost);
  const otherIncome = sum(txns.filter((t) => t.type === "income"), (t) => t.amount);
  const expenses = sum(txns.filter((t) => t.type === "expense"), (t) => t.amount);
  const grossProfit = r2(revenue - partsCost - warrantyCost);
  const count = (code: string) => jobs.filter((j) => j.service_code === code).length;
  return {
    jobsCount: jobs.length,
    freeServices: count("free"),
    bodyServices: count("body"),
    fullServices: count("full"),
    repairs: jobs.filter(isRepairJob).length,
    warrantyJobs: jobs.filter(isWarrantyJob).length,
    serviceIncome: sum(jobs, (j) => j.service_fee),
    repairIncome: sum(jobs, (j) => j.repair_fee),
    partsIncome: sum(jobs, (j) => j.parts_total),
    discounts: sum(jobs, (j) => j.discount),
    revenue,
    partsCost,
    warrantyCost,
    grossProfit,
    otherIncome,
    expenses,
    netProfit: r2(grossProfit + otherIncome - expenses),
    stockReceived: sum(purchases, (p) => p.total_cost),
    supplierPayments: sum(supplierPayments, (p) => p.amount),
    advancesReceived: sum(advances, (a) => a.advance),
  };
}

export type ReportData = {
  from: string;
  to: string;
  jobs: Job[];
  advances: Advance[];
  /** Purchases whose stock came in during the period. */
  purchases: Purchase[];
  supplierPayments: SupplierPayment[];
  transactions: Transaction[];
  deposits: BankDeposit[];
  summary: Summary;
};

export async function getReportData(
  supabase: SupabaseClient,
  from: string,
  to: string,
): Promise<ReportData> {
  const [jobs, advances, purchases, supplierPayments, transactions, deposits] = await Promise.all([
    getCompletedJobs(supabase, from, to),
    getAdvances(supabase, from, to),
    getReceivedPurchases(supabase, from, to),
    getSupplierPayments(supabase, from, to),
    getTransactions(supabase, from, to),
    getDeposits(supabase, from, to),
  ]);
  return {
    from,
    to,
    jobs,
    advances,
    purchases,
    supplierPayments,
    transactions,
    deposits,
    summary: summarize(jobs, transactions, purchases, supplierPayments, advances),
  };
}

/**
 * Net cash that came in between two dates (inclusive): the cash part of job balances paid
 * on completion, of advances when taken and of other income, minus cash expenses, the
 * cash part of payments to suppliers and bank deposits. Card, bank transfer, cheque and
 * other payments (including those parts of a split payment) do not go into the cash in hand.
 */
export async function getNetMoneyFlow(supabase: SupabaseClient, from: string, to: string): Promise<number> {
  if (from > to) return 0;
  type JobPay = { total: number; advance: number; payment_method: string | null; payment_split: PaymentPart[] | null };
  type AdvPay = { advance: number; advance_method: string | null; advance_split: PaymentPart[] | null };
  const [jobs, advances, txns, purchases, deposits] = await Promise.all([
    fetchAll<JobPay>((a, b) =>
      supabase
        .from("jobs")
        .select("total, advance, payment_method, payment_split")
        .eq("status", "completed")
        .gte("completed_date", from)
        .lte("completed_date", to)
        .order("id")
        .range(a, b),
    ),
    fetchAll<AdvPay>((a, b) =>
      supabase
        .from("jobs")
        .select("advance, advance_method, advance_split")
        .gt("advance", 0)
        .gte("advance_date", from)
        .lte("advance_date", to)
        .order("id")
        .range(a, b),
    ),
    fetchAll<{ type: "income" | "expense"; amount: number; payment_method: string | null }>((a, b) =>
      supabase
        .from("transactions")
        .select("type, amount, payment_method")
        .gte("txn_date", from)
        .lte("txn_date", to)
        .order("id")
        .range(a, b),
    ),
    fetchAll<{ amount: number; method: string | null; split: PaymentPart[] | null }>((a, b) =>
      supabase
        .from("purchase_payments")
        .select("amount, method, split")
        .gte("pay_date", from)
        .lte("pay_date", to)
        .order("id")
        .range(a, b),
    ),
    fetchAll<{ amount: number }>((a, b) =>
      supabase.from("bank_deposits").select("amount").gte("deposit_date", from).lte("deposit_date", to).order("id").range(a, b),
    ),
  ]);
  const cashTxns = txns.filter((t) => (t.payment_method ?? "cash") === "cash");
  const moneyIn =
    sum(jobs, (j) => {
      const due = Math.max(0, Number(j.total) - Number(j.advance));
      return due > 0 ? cashAmount(j.payment_method, j.payment_split, due) : 0;
    }) +
    sum(advances, (a) => cashAmount(a.advance_method, a.advance_split, Number(a.advance))) +
    sum(cashTxns.filter((t) => t.type === "income"), (t) => t.amount);
  const moneyOut =
    sum(cashTxns.filter((t) => t.type === "expense"), (t) => t.amount) +
    sum(purchases, (p) => cashAmount(p.method, p.split, Number(p.amount))) +
    sum(deposits, (d) => d.amount);
  return r2(moneyIn - moneyOut);
}

const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export type BalanceRange = {
  /** First day the balance is known for in the range (the opening date if it falls inside). */
  start: string;
  /** Balance at the start of `start`. */
  opening: number;
  /** Balance at the end of `to`. */
  closing: number;
};

/**
 * Running balance for a date range, from the opening balance in Settings.
 * Null when no opening balance is set or the range ends before it.
 */
export async function getBalanceRange(
  supabase: SupabaseClient,
  settings: Pick<ShopSettings, "openingBalance" | "openingBalanceDate">,
  from: string,
  to: string,
): Promise<BalanceRange | null> {
  const base = settings.openingBalanceDate;
  if (!base || to < base) return null;
  const start = from > base ? from : base;
  const [before, during] = await Promise.all([
    getNetMoneyFlow(supabase, base, dayBefore(start)),
    getNetMoneyFlow(supabase, start, to),
  ]);
  const opening = r2(settings.openingBalance + before);
  return { start, opening, closing: r2(opening + during) };
}

/** Lightweight rows (no parts) for the dashboard's 12-month trend chart. */
export async function getTrendRows(supabase: SupabaseClient, from: string, to: string) {
  const [jobs, transactions] = await Promise.all([
    fetchAll<{ completed_date: string; total: number; parts_cost: number; warranty_cost: number }>((a, b) =>
      supabase
        .from("jobs")
        .select("completed_date, total, parts_cost, warranty_cost")
        .eq("status", "completed")
        .gte("completed_date", from)
        .lte("completed_date", to)
        .order("completed_date")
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
  return { jobs, transactions };
}
