import { categoryLabel, paymentLabel } from "./constants";
import type { ReportData } from "./data";
import { formatDate, formatMonth, monthRange } from "./format";

export type ColKind = "text" | "money" | "int";
export type Cell = string | number;

export type ReportSection = {
  title: string;
  columns: { header: string; kind: ColKind }[];
  rows: Cell[][];
  foot?: Cell[];
  emptyText?: string;
};

export type ReportModel = {
  kind: "daily" | "monthly";
  title: string;
  period: string;
  fileBase: string;
  summary: { label: string; value: number; emphasis?: boolean }[];
  sections: ReportSection[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function summaryRows(d: ReportData): ReportModel["summary"] {
  const s = d.summary;
  return [
    { label: "Sales revenue", value: s.salesRevenue },
    { label: "Cost of goods sold", value: s.cogs },
    { label: "Gross profit", value: s.grossProfit, emphasis: true },
    { label: "Other income", value: s.otherIncome },
    { label: "Expenses", value: s.expenses },
    { label: "Net profit", value: s.netProfit, emphasis: true },
    { label: "Stock purchases (cash out)", value: s.purchases },
  ];
}

function salesDetail(d: ReportData, withDate: boolean): ReportSection {
  // The bill-discount column only appears when some sale in the period had one.
  const withDisc = d.sales.some((s) => Number(s.discount) > 0);
  const rows: Cell[][] = [];
  for (const s of [...d.sales].reverse()) {
    for (const i of s.sale_items) {
      const ids = [i.chassis_no && `Ch: ${i.chassis_no}`, i.motor_no && `Mo: ${i.motor_no}`]
        .filter(Boolean)
        .join(" ");
      rows.push([
        ...(withDate ? [formatDate(s.sale_date)] : []),
        `${i.products?.name ?? "Deleted product"}${ids ? ` (${ids})` : ""}`,
        s.customer_name ?? "",
        paymentLabel(s.payment_method),
        i.quantity,
        Number(i.unit_price),
        ...(withDisc ? [Number(i.discount)] : []),
        Number(i.line_total),
        r2(Number(i.line_total) - i.quantity * Number(i.unit_cost)),
      ]);
    }
  }
  const qty = rows.reduce((n, r) => n + Number(r[withDate ? 4 : 3]), 0);
  const discTotal = r2(d.sales.reduce((n, s) => n + Number(s.discount), 0));
  return {
    title: "Sales",
    columns: [
      ...(withDate ? [{ header: "Date", kind: "text" as const }] : []),
      { header: "Item", kind: "text" },
      { header: "Customer", kind: "text" },
      { header: "Payment", kind: "text" },
      { header: "Qty", kind: "int" },
      { header: "Unit price", kind: "money" },
      ...(withDisc ? [{ header: "Discount", kind: "money" as const }] : []),
      { header: "Total", kind: "money" },
      { header: "Profit", kind: "money" },
    ],
    rows,
    foot: [
      ...(withDate ? [""] : []),
      "Total",
      "",
      "",
      qty,
      "",
      ...(withDisc ? [discTotal] : []),
      d.summary.salesRevenue,
      d.summary.grossProfit,
    ],
    emptyText: "No sales",
  };
}

function txnSection(d: ReportData, type: "income" | "expense", withDate: boolean): ReportSection {
  const list = [...d.transactions].reverse().filter((t) => t.type === type);
  return {
    title: type === "income" ? "Other income" : "Expenses",
    columns: [
      ...(withDate ? [{ header: "Date", kind: "text" as const }] : []),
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
        ...(withDate ? [formatDate(p.purchase_date)] : []),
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
    title: "Stock purchases",
    columns: [
      ...(withDate ? [{ header: "Date", kind: "text" as const }] : []),
      { header: "Item", kind: "text" },
      { header: "Supplier", kind: "text" },
      { header: "Qty", kind: "int" },
      { header: "MRP", kind: "money" },
      { header: "Supplier disc.", kind: "text" },
      { header: "Unit cost", kind: "money" },
      { header: "Total", kind: "money" },
    ],
    rows,
    foot: [...(withDate ? [""] : []), "Total", "", "", "", "", "", d.summary.purchases],
    emptyText: "No purchases",
  };
}

function paymentSection(d: ReportData): ReportSection {
  const map = new Map<string, { sales: number; income: number; expense: number }>();
  const get = (k: string) => {
    if (!map.has(k)) map.set(k, { sales: 0, income: 0, expense: 0 });
    return map.get(k)!;
  };
  d.sales.forEach((s) => (get(s.payment_method).sales += Number(s.total)));
  d.transactions.forEach((t) => (get(t.payment_method)[t.type] += Number(t.amount)));
  const rows = [...map.entries()].map(([k, v]) => [
    paymentLabel(k),
    r2(v.sales),
    r2(v.income),
    r2(v.expense),
    r2(v.sales + v.income - v.expense),
  ]);
  return {
    title: "By payment method",
    columns: [
      { header: "Method", kind: "text" },
      { header: "Sales", kind: "money" },
      { header: "Other income", kind: "money" },
      { header: "Expenses", kind: "money" },
      { header: "Net in", kind: "money" },
    ],
    rows,
    emptyText: "No money movements",
  };
}

function dailyBreakdown(d: ReportData, month: string): ReportSection {
  const { days } = monthRange(month);
  const rows: Cell[][] = [];
  const tot = [0, 0, 0, 0, 0, 0, 0];
  for (let day = 1; day <= days; day++) {
    const iso = `${month}-${String(day).padStart(2, "0")}`;
    const sales = d.sales.filter((s) => s.sale_date === iso);
    const txns = d.transactions.filter((t) => t.txn_date === iso);
    const rev = sales.reduce((n, s) => n + Number(s.total), 0);
    const cogs = sales.reduce((n, s) => n + Number(s.total_cost), 0);
    const inc = txns.filter((t) => t.type === "income").reduce((n, t) => n + Number(t.amount), 0);
    const exp = txns.filter((t) => t.type === "expense").reduce((n, t) => n + Number(t.amount), 0);
    const vals = [sales.length, rev, cogs, rev - cogs, inc, exp, rev - cogs + inc - exp].map(r2);
    if (vals.every((v) => v === 0)) continue;
    vals.forEach((v, i) => (tot[i] += v));
    rows.push([formatDate(iso), ...vals]);
  }
  return {
    title: "Day by day",
    columns: [
      { header: "Date", kind: "text" },
      { header: "Sales", kind: "int" },
      { header: "Revenue", kind: "money" },
      { header: "COGS", kind: "money" },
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

function productSales(d: ReportData): ReportSection {
  const map = new Map<string, { name: string; cat: string; qty: number; rev: number; cost: number }>();
  for (const s of d.sales) {
    for (const i of s.sale_items) {
      const cur = map.get(i.product_id) ?? {
        name: i.products?.name ?? "Deleted product",
        cat: i.products ? categoryLabel(i.products.category) : "",
        qty: 0,
        rev: 0,
        cost: 0,
      };
      cur.qty += i.quantity;
      cur.rev += Number(i.line_total);
      cur.cost += i.quantity * Number(i.unit_cost);
      map.set(i.product_id, cur);
    }
  }
  const rows = [...map.values()]
    .sort((a, b) => b.rev - a.rev)
    .map((v) => [v.name, v.cat, v.qty, r2(v.rev), r2(v.rev - v.cost)]);
  return {
    title: "Sales by product",
    columns: [
      { header: "Product", kind: "text" },
      { header: "Category", kind: "text" },
      { header: "Qty", kind: "int" },
      { header: "Revenue", kind: "money" },
      { header: "Profit", kind: "money" },
    ],
    rows,
    foot: ["Total", "", rows.reduce((n, r) => n + Number(r[2]), 0), d.summary.salesRevenue, d.summary.grossProfit],
    emptyText: "No sales",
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

export function buildDailyReport(d: ReportData, date: string): ReportModel {
  return {
    kind: "daily",
    title: "Daily report",
    period: formatDate(date),
    fileBase: `daily-report-${date}`,
    summary: summaryRows(d),
    sections: [
      salesDetail(d, false),
      txnSection(d, "income", false),
      txnSection(d, "expense", false),
      purchaseSection(d, false),
      paymentSection(d),
    ],
  };
}

export function buildMonthlyReport(d: ReportData, month: string): ReportModel {
  return {
    kind: "monthly",
    title: "Monthly report",
    period: formatMonth(month),
    fileBase: `monthly-report-${month}`,
    summary: summaryRows(d),
    sections: [
      dailyBreakdown(d, month),
      productSales(d),
      expenseByCategory(d),
      paymentSection(d),
      salesDetail(d, true),
      txnSection(d, "income", true),
      txnSection(d, "expense", true),
      purchaseSection(d, true),
    ],
  };
}
