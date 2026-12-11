import { cashAmount, categoryLabel, paymentLabel, paymentParts, paymentText, SERVICE_CODES } from "./constants";
import type { BalanceRange, ReportData } from "./data";
import { formatDate, formatMonth, monthRange } from "./format";
import { isRepairJob, isWarrantyJob, jobBalance, jobProfit, serviceLabel, workSummary } from "./job-model";

export type ColKind = "text" | "money" | "int";
export type Cell = string | number;

export type ReportSection = {
  title: string;
  columns: { header: string; kind: ColKind }[];
  rows: Cell[][];
  foot?: Cell[];
  emptyText?: string;
  /** A short line under the title that explains how to read the table. */
  note?: string;
};

export type ReportModel = {
  kind: "daily" | "monthly";
  title: string;
  period: string;
  fileBase: string;
  summary: { label: string; value: number; emphasis?: boolean }[];
  /** Job counts (free services are counted even though they bring in nothing). */
  counts: { label: string; value: number }[];
  sections: ReportSection[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function summaryRows(d: ReportData): ReportModel["summary"] {
  const s = d.summary;
  return [
    { label: "Service income", value: s.serviceIncome },
    { label: "Repair income", value: s.repairIncome },
    { label: "Parts sold", value: s.partsIncome },
    { label: "Discounts given", value: -s.discounts },
    { label: "Job revenue", value: s.revenue, emphasis: true },
    { label: "Cost of parts sold", value: s.partsCost },
    { label: "Warranty parts given free (cost)", value: s.warrantyCost },
    { label: "Gross profit", value: s.grossProfit, emphasis: true },
    { label: "Other income", value: s.otherIncome },
    { label: "Expenses", value: s.expenses },
    { label: "Net profit", value: s.netProfit, emphasis: true },
    { label: "Advances received", value: s.advancesReceived },
    { label: "Stock received (cost)", value: s.stockReceived },
    { label: "Paid to suppliers", value: s.supplierPayments },
  ];
}

function countRows(d: ReportData): ReportModel["counts"] {
  const s = d.summary;
  return [
    { label: "Jobs completed", value: s.jobsCount },
    { label: "Free services", value: s.freeServices },
    { label: "Body services", value: s.bodyServices },
    { label: "Full services", value: s.fullServices },
    { label: "Repairs", value: s.repairs },
    { label: "Warranty claims", value: s.warrantyJobs },
  ];
}

const dateCol = (withDate: boolean) => (withDate ? [{ header: "Date", kind: "text" as const }] : []);

/** How a completed job was paid: the advance and the balance, each with its method or split. */
function jobPaymentText(j: ReportData["jobs"][number]) {
  const adv = Number(j.advance);
  const due = Math.max(0, jobBalance(j));
  const parts: string[] = [];
  if (adv > 0) parts.push(`Advance: ${paymentText(j.advance_method, j.advance_split)}`);
  if (due > 0) parts.push(adv > 0 ? `Balance: ${paymentText(j.payment_method, j.payment_split)}` : paymentText(j.payment_method, j.payment_split));
  return parts.length ? parts.join("; ") : "-";
}

function jobsDetail(d: ReportData, withDate: boolean): ReportSection {
  const withDisc = d.jobs.some((j) => Number(j.discount) > 0);
  const jobs = [...d.jobs].reverse();
  const rows: Cell[][] = jobs.map((j) => [
    ...(withDate ? [formatDate(j.completed_date ?? j.job_date)] : []),
    `#${j.job_no}`,
    [j.vehicle_no, j.bike_model].filter(Boolean).join(" · "),
    j.customer_name ?? "",
    `${workSummary(j)}${isWarrantyJob(j) ? " (warranty)" : ""}`,
    Number(j.service_fee),
    Number(j.repair_fee),
    Number(j.parts_total),
    ...(withDisc ? [Number(j.discount)] : []),
    Number(j.total),
    Number(j.advance),
    Math.max(0, jobBalance(j)),
    jobPaymentText(j),
    jobProfit(j),
  ]);
  const s = d.summary;
  const advTotal = r2(d.jobs.reduce((n, j) => n + Number(j.advance), 0));
  const paidTotal = r2(d.jobs.reduce((n, j) => n + Math.max(0, jobBalance(j)), 0));
  return {
    title: "Jobs completed",
    columns: [
      ...dateCol(withDate),
      { header: "Job", kind: "text" },
      { header: "Vehicle", kind: "text" },
      { header: "Customer", kind: "text" },
      { header: "Work", kind: "text" },
      { header: "Service", kind: "money" },
      { header: "Repair", kind: "money" },
      { header: "Parts", kind: "money" },
      ...(withDisc ? [{ header: "Discount", kind: "money" as const }] : []),
      { header: "Total bill", kind: "money" },
      { header: "Advance (paid before)", kind: "money" },
      { header: "Paid on completion", kind: "money" },
      { header: "Payment", kind: "text" },
      { header: "Profit", kind: "money" },
    ],
    rows,
    foot: [
      ...(withDate ? [""] : []),
      "Total",
      "",
      "",
      `${s.jobsCount} job(s)`,
      s.serviceIncome,
      s.repairIncome,
      s.partsIncome,
      ...(withDisc ? [s.discounts] : []),
      s.revenue,
      advTotal,
      paidTotal,
      "",
      s.grossProfit,
    ],
    note:
      "Total bill is the full amount of the job. Advance was paid before, on the day it was taken. Paid on completion is the rest, paid when the job was finished. Advance + Paid on completion = Total bill.",
    emptyText: "No jobs completed",
  };
}

function jobTypes(d: ReportData): ReportSection {
  const s = d.summary;
  const fee = (code: string) => r2(d.jobs.filter((j) => j.service_code === code).reduce((n, j) => n + Number(j.service_fee), 0));
  const units = d.jobs.reduce((n, j) => n + j.job_parts.filter((p) => !p.is_warranty).reduce((m, p) => m + p.quantity, 0), 0);
  const warrantyUnits = d.jobs.reduce((n, j) => n + j.job_parts.filter((p) => p.is_warranty).reduce((m, p) => m + p.quantity, 0), 0);
  return {
    title: "Services & repairs",
    columns: [
      { header: "Type", kind: "text" },
      { header: "Count", kind: "int" },
      { header: "Income", kind: "money" },
      { header: "Our cost", kind: "money" },
    ],
    rows: [
      ...SERVICE_CODES.map((code) => [
        serviceLabel(code),
        d.jobs.filter((j) => j.service_code === code).length,
        fee(code),
        "",
      ]),
      ["Repairs (labour)", d.jobs.filter(isRepairJob).length, s.repairIncome, ""],
      ["Parts sold (units)", units, s.partsIncome, s.partsCost],
      ["Warranty parts given free (units)", warrantyUnits, 0, s.warrantyCost],
    ],
    emptyText: "No jobs",
  };
}

function partsUsed(d: ReportData): ReportSection {
  const map = new Map<
    string,
    { name: string; cat: string; qty: number; wqty: number; rev: number; cost: number; wcost: number }
  >();
  for (const j of d.jobs) {
    for (const p of j.job_parts) {
      const cur = map.get(p.product_id) ?? {
        name: p.products?.name ?? "Deleted product",
        cat: p.products ? categoryLabel(p.products.category) : "",
        qty: 0,
        wqty: 0,
        rev: 0,
        cost: 0,
        wcost: 0,
      };
      if (p.is_warranty) {
        cur.wqty += p.quantity;
        cur.wcost += p.quantity * Number(p.unit_cost);
      } else {
        cur.qty += p.quantity;
        cur.rev += Number(p.line_total);
        cur.cost += p.quantity * Number(p.unit_cost);
      }
      map.set(p.product_id, cur);
    }
  }
  const list = [...map.values()].sort((a, b) => b.qty + b.wqty - (a.qty + a.wqty));
  const rows = list.map((v) => [v.name, v.cat, v.qty, v.wqty, r2(v.rev), r2(v.cost + v.wcost), r2(v.rev - v.cost - v.wcost)]);
  const tot = (i: number) => r2(rows.reduce((n, r) => n + Number(r[i]), 0));
  return {
    title: "Parts used",
    columns: [
      { header: "Part", kind: "text" },
      { header: "Category", kind: "text" },
      { header: "Sold", kind: "int" },
      { header: "Warranty", kind: "int" },
      { header: "Revenue", kind: "money" },
      { header: "Cost", kind: "money" },
      { header: "Profit", kind: "money" },
    ],
    rows,
    foot: ["Total", "", tot(2), tot(3), tot(4), tot(5), tot(6)],
    emptyText: "No parts used",
  };
}

function warrantySection(d: ReportData, withDate: boolean): ReportSection {
  const rows: Cell[][] = [];
  for (const j of [...d.jobs].reverse()) {
    for (const p of j.job_parts.filter((x) => x.is_warranty)) {
      rows.push([
        ...(withDate ? [formatDate(j.completed_date ?? j.job_date)] : []),
        `#${j.job_no}`,
        [j.vehicle_no, j.bike_model].filter(Boolean).join(" · "),
        j.customer_name ?? "",
        p.products?.name ?? "Deleted product",
        p.quantity,
        r2(p.quantity * Number(p.unit_cost)),
      ]);
    }
  }
  return {
    title: "Warranty claims (given free)",
    columns: [
      ...dateCol(withDate),
      { header: "Job", kind: "text" },
      { header: "Vehicle", kind: "text" },
      { header: "Customer", kind: "text" },
      { header: "Part", kind: "text" },
      { header: "Qty", kind: "int" },
      { header: "Cost to us", kind: "money" },
    ],
    rows,
    foot: [
      ...(withDate ? [""] : []),
      "Total",
      "",
      "",
      "",
      rows.reduce((n, r) => n + Number(r[withDate ? 5 : 4]), 0),
      d.summary.warrantyCost,
    ],
    emptyText: "No warranty claims",
  };
}

function advancesSection(d: ReportData, withDate: boolean): ReportSection {
  return {
    title: "Advances received",
    columns: [
      ...dateCol(withDate),
      { header: "Job", kind: "text" },
      { header: "Vehicle", kind: "text" },
      { header: "Customer", kind: "text" },
      { header: "Job status", kind: "text" },
      { header: "Payment", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows: d.advances.map((a) => [
      ...(withDate ? [formatDate(a.advance_date ?? "")] : []),
      `#${a.job_no}`,
      a.vehicle_no ?? "",
      a.customer_name ?? "",
      a.status === "completed" ? "Completed" : "Not finished yet",
      paymentText(a.advance_method, a.advance_split),
      Number(a.advance),
    ]),
    foot: [...(withDate ? [""] : []), "Total", "", "", "", "", d.summary.advancesReceived],
    note: "Money taken before the job was finished. It is added to cash on the day it was taken. When the job is completed, only the rest of the bill is added.",
    emptyText: "No advances",
  };
}

function txnSection(d: ReportData, type: "income" | "expense", withDate: boolean): ReportSection {
  const list = [...d.transactions].reverse().filter((t) => t.type === type);
  return {
    title: type === "income" ? "Other income" : "Expenses",
    columns: [
      ...dateCol(withDate),
      { header: "Category", kind: "text" },
      { header: "Description", kind: "text" },
      { header: "Payment", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows: list.map((t) => [
      ...(withDate ? [formatDate(t.txn_date)] : []),
      t.category,
      t.description ?? "",
      paymentLabel(t.payment_method),
      Number(t.amount),
    ]),
    foot: [
      ...(withDate ? [""] : []),
      "Total",
      "",
      "",
      type === "income" ? d.summary.otherIncome : d.summary.expenses,
    ],
    emptyText: type === "income" ? "No other income" : "No expenses",
  };
}

function purchaseSection(d: ReportData, withDate: boolean): ReportSection {
  const rows: Cell[][] = [];
  for (const p of [...d.purchases].reverse()) {
    for (const i of p.purchase_items) {
      rows.push([
        ...(withDate ? [formatDate(p.received_date ?? p.purchase_date)] : []),
        i.products?.name ?? "Deleted product",
        p.supplier ?? "",
        i.quantity,
        Number(i.list_price),
        `${Number(i.discount_pct)}%`,
        Number(i.unit_cost),
        Number(i.line_total),
      ]);
    }
  }
  return {
    title: "Stock received",
    columns: [
      ...dateCol(withDate),
      { header: "Item", kind: "text" },
      { header: "Supplier", kind: "text" },
      { header: "Qty", kind: "int" },
      { header: "MRP", kind: "money" },
      { header: "Supplier disc.", kind: "text" },
      { header: "Unit cost", kind: "money" },
      { header: "Total", kind: "money" },
    ],
    rows,
    foot: [...(withDate ? [""] : []), "Total", "", "", "", "", "", d.summary.stockReceived],
    note: "Stock that came into the shop, at our cost. What was paid for it is in Paid to suppliers.",
    emptyText: "No stock received",
  };
}

function supplierPaymentSection(d: ReportData, withDate: boolean): ReportSection {
  const rows = [...d.supplierPayments].reverse().map((x) => [
    ...(withDate ? [formatDate(x.pay_date)] : []),
    x.purchases?.supplier ?? "",
    x.purchases?.invoice_no ?? "",
    x.purchases?.status === "ordered" ? "Advance (stock not received yet)" : "Stock received",
    paymentText(x.method, x.split),
    Number(x.amount),
  ]);
  return {
    title: "Paid to suppliers",
    columns: [
      ...dateCol(withDate),
      { header: "Supplier", kind: "text" },
      { header: "Invoice", kind: "text" },
      { header: "Purchase", kind: "text" },
      { header: "Payment", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows,
    foot: [...(withDate ? [""] : []), "Total", "", "", "", d.summary.supplierPayments],
    note: "Money paid for stock, on the day it was paid. An advance can be paid before the stock comes. Only the cash part lowers the cash balance.",
    emptyText: "No payments to suppliers",
  };
}

/** Money actually received/paid by method: job balances on completion, advances when taken. */
function paymentSection(d: ReportData): ReportSection {
  const map = new Map<string, { jobs: number; advances: number; income: number; expense: number; suppliers: number }>();
  const get = (k: string) => {
    if (!map.has(k)) map.set(k, { jobs: 0, advances: 0, income: 0, expense: 0, suppliers: 0 });
    return map.get(k)!;
  };
  d.jobs.forEach((j) => {
    const due = Math.max(0, jobBalance(j));
    if (due > 0) paymentParts(j.payment_method, j.payment_split, due).forEach((p) => (get(p.method).jobs += p.amount));
  });
  d.advances.forEach((a) =>
    paymentParts(a.advance_method, a.advance_split, Number(a.advance)).forEach((p) => (get(p.method).advances += p.amount)),
  );
  d.transactions.forEach((t) => (get(t.payment_method)[t.type] += Number(t.amount)));
  d.supplierPayments.forEach((x) =>
    paymentParts(x.method, x.split, Number(x.amount)).forEach((p) => (get(p.method).suppliers += p.amount)),
  );
  const rows = [...map.entries()].map(([k, v]) => [
    paymentLabel(k),
    r2(v.jobs),
    r2(v.advances),
    r2(v.income),
    r2(v.expense),
    r2(v.suppliers),
    r2(v.jobs + v.advances + v.income - v.expense - v.suppliers),
  ]);
  return {
    title: "By payment method",
    columns: [
      { header: "Method", kind: "text" },
      { header: "Paid on completion", kind: "money" },
      { header: "Advances", kind: "money" },
      { header: "Other income", kind: "money" },
      { header: "Expenses", kind: "money" },
      { header: "Paid to suppliers", kind: "money" },
      { header: "Net in", kind: "money" },
    ],
    rows,
    note: "Money received and paid in this period, by how it was paid.",
    emptyText: "No money movements",
  };
}

function dailyBreakdown(d: ReportData, month: string): ReportSection {
  const { days } = monthRange(month);
  const rows: Cell[][] = [];
  const tot = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let day = 1; day <= days; day++) {
    const iso = `${month}-${String(day).padStart(2, "0")}`;
    const jobs = d.jobs.filter((j) => j.completed_date === iso);
    const txns = d.transactions.filter((t) => t.txn_date === iso);
    const rev = jobs.reduce((n, j) => n + Number(j.total), 0);
    const cost = jobs.reduce((n, j) => n + Number(j.parts_cost), 0);
    const wcost = jobs.reduce((n, j) => n + Number(j.warranty_cost), 0);
    const inc = txns.filter((t) => t.type === "income").reduce((n, t) => n + Number(t.amount), 0);
    const exp = txns.filter((t) => t.type === "expense").reduce((n, t) => n + Number(t.amount), 0);
    const free = jobs.filter((j) => j.service_code === "free").length;
    const gp = rev - cost - wcost;
    const vals = [jobs.length, free, rev, cost, wcost, gp, inc, exp, gp + inc - exp].map(r2);
    if (vals.every((v) => v === 0)) continue;
    vals.forEach((v, i) => (tot[i] += v));
    rows.push([formatDate(iso), ...vals]);
  }
  return {
    title: "Day by day",
    columns: [
      { header: "Date", kind: "text" },
      { header: "Jobs", kind: "int" },
      { header: "Free svc", kind: "int" },
      { header: "Revenue", kind: "money" },
      { header: "Parts cost", kind: "money" },
      { header: "Warranty", kind: "money" },
      { header: "Gross profit", kind: "money" },
      { header: "Other income", kind: "money" },
      { header: "Expenses", kind: "money" },
      { header: "Net", kind: "money" },
    ],
    rows,
    foot: ["Total", ...tot.map(r2)],
    emptyText: "No activity this month",
  };
}

const isCash = (method: string | null) => (method ?? "cash") === "cash";

/**
 * Cash in and out on one day, as it moves the cash balance. Only the cash part of each
 * payment counts; card, bank transfer, cheque and other payments (and those parts of a
 * split payment) are shown in the "By payment method" table instead.
 */
function dayFlow(d: ReportData, iso: string) {
  let jobs = 0;
  for (const j of d.jobs.filter((x) => x.completed_date === iso)) {
    const due = Math.max(0, jobBalance(j));
    if (due <= 0) continue;
    jobs += cashAmount(j.payment_method, j.payment_split, due);
  }
  let advances = 0;
  for (const a of d.advances.filter((x) => x.advance_date === iso)) {
    advances += cashAmount(a.advance_method, a.advance_split, Number(a.advance));
  }
  const cashTxns = d.transactions.filter((t) => t.txn_date === iso && isCash(t.payment_method));
  const income = cashTxns.filter((t) => t.type === "income").reduce((n, t) => n + Number(t.amount), 0);
  const expenses = cashTxns.filter((t) => t.type === "expense").reduce((n, t) => n + Number(t.amount), 0);
  let purchases = 0;
  for (const x of d.supplierPayments.filter((p) => p.pay_date === iso)) {
    purchases += cashAmount(x.method, x.split, Number(x.amount));
  }
  const deposits = d.deposits.filter((x) => x.deposit_date === iso).reduce((n, x) => n + Number(x.amount), 0);
  return {
    jobs,
    advances,
    income,
    expenses,
    purchases,
    deposits,
    in: jobs + advances + income,
    out: expenses + purchases + deposits,
  };
}

const NO_BALANCE = "Enter the opening balance in Settings to see the cash balance";
const BEFORE_BALANCE = "Before the opening balance date";

/** Daily report: balance brought forward, the day's money in and out, balance carried forward. */
function cashBalanceDay(d: ReportData, date: string, balance: BalanceRange | null, hasOpening: boolean): ReportSection {
  const section: ReportSection = {
    title: "Cash balance",
    columns: [
      { header: "Item", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows: [],
    emptyText: hasOpening ? BEFORE_BALANCE : NO_BALANCE,
  };
  if (!balance) return section;
  const f = dayFlow(d, date);
  section.rows = [
    ["Opening balance (brought forward)", balance.opening],
    ["Add: paid on completion of jobs (cash)", r2(f.jobs)],
    ["Add: advances taken today (cash)", r2(f.advances)],
    ["Add: other income (cash)", r2(f.income)],
    ["Less: expenses (cash)", r2(f.expenses)],
    ["Less: paid to suppliers (cash)", r2(f.purchases)],
    ["Less: bank deposits", r2(f.deposits)],
  ];
  section.foot = ["Closing balance (carried forward)", r2(balance.opening + f.in - f.out)];
  section.note =
    "For a job with an advance, the advance is added on the day it was taken, and only the rest is added on the day the job is completed. So the full bill is counted once.";
  return section;
}

/** Monthly report: the balance carried from day to day. */
function cashBalanceByDay(d: ReportData, month: string, balance: BalanceRange | null, hasOpening: boolean): ReportSection {
  const section: ReportSection = {
    title: "Cash balance by day",
    columns: [
      { header: "Date", kind: "text" },
      { header: "Opening", kind: "money" },
      { header: "Cash in", kind: "money" },
      { header: "Cash out", kind: "money" },
      { header: "Closing", kind: "money" },
    ],
    rows: [],
    emptyText: hasOpening ? BEFORE_BALANCE : NO_BALANCE,
  };
  if (!balance) return section;
  const { days } = monthRange(month);
  let running = balance.opening;
  let totIn = 0;
  let totOut = 0;
  for (let day = 1; day <= days; day++) {
    const iso = `${month}-${String(day).padStart(2, "0")}`;
    if (iso < balance.start || iso > d.to) continue;
    const f = dayFlow(d, iso);
    const opening = r2(running);
    running = r2(running + f.in - f.out);
    totIn += f.in;
    totOut += f.out;
    if (f.in === 0 && f.out === 0) continue; // nothing moved: same balance as the day before
    section.rows.push([formatDate(iso), opening, r2(f.in), r2(f.out), running]);
  }
  section.foot = ["Month", balance.opening, r2(totIn), r2(totOut), running];
  return section;
}

function depositSection(d: ReportData, withDate: boolean): ReportSection {
  const rows = [...d.deposits]
    .sort((a, b) => a.deposit_date.localeCompare(b.deposit_date) || a.deposit_time.localeCompare(b.deposit_time))
    .map((x) => [...(withDate ? [formatDate(x.deposit_date)] : []), x.deposit_time.slice(0, 5), x.note ?? "", r2(Number(x.amount))]);
  const total = r2(d.deposits.reduce((n, x) => n + Number(x.amount), 0));
  return {
    title: "Bank deposits",
    columns: [
      ...dateCol(withDate),
      { header: "Time", kind: "text" },
      { header: "Note", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows,
    foot: [...(withDate ? [""] : []), "Total", "", total],
    emptyText: "No bank deposits",
  };
}

function expenseByCategory(d: ReportData): ReportSection {
  const map = new Map<string, number>();
  d.transactions
    .filter((t) => t.type === "expense")
    .forEach((t) => map.set(t.category, (map.get(t.category) ?? 0) + Number(t.amount)));
  const rows = [...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r2(v)]);
  return {
    title: "Expenses by category",
    columns: [
      { header: "Category", kind: "text" },
      { header: "Amount", kind: "money" },
    ],
    rows,
    foot: ["Total", d.summary.expenses],
    emptyText: "No expenses",
  };
}

export type BalanceInfo = { range: BalanceRange | null; hasOpening: boolean };

export function buildDailyReport(d: ReportData, date: string, balance: BalanceInfo): ReportModel {
  return {
    kind: "daily",
    title: "Daily report",
    period: formatDate(date),
    fileBase: `daily-report-${date}`,
    summary: summaryRows(d),
    counts: countRows(d),
    sections: [
      cashBalanceDay(d, date, balance.range, balance.hasOpening),
      jobsDetail(d, false),
      partsUsed(d),
      warrantySection(d, false),
      advancesSection(d, false),
      txnSection(d, "income", false),
      txnSection(d, "expense", false),
      purchaseSection(d, false),
      supplierPaymentSection(d, false),
      depositSection(d, false),
      paymentSection(d),
    ],
  };
}

export function buildMonthlyReport(d: ReportData, month: string, balance: BalanceInfo): ReportModel {
  return {
    kind: "monthly",
    title: "Monthly report",
    period: formatMonth(month),
    fileBase: `monthly-report-${month}`,
    summary: summaryRows(d),
    counts: countRows(d),
    sections: [
      dailyBreakdown(d, month),
      cashBalanceByDay(d, month, balance.range, balance.hasOpening),
      jobTypes(d),
      partsUsed(d),
      warrantySection(d, true),
      expenseByCategory(d),
      paymentSection(d),
      jobsDetail(d, true),
      advancesSection(d, true),
      txnSection(d, "income", true),
      txnSection(d, "expense", true),
      purchaseSection(d, true),
      supplierPaymentSection(d, true),
      depositSection(d, true),
    ],
  };
}
