import type { Metadata } from "next";
import { EditOnly } from "@/components/app/role-context";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Minus,
  Plus,
  Truck,
  Wallet,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import {
  getBalanceRange,
  getSettings,
  getSupplierPayments,
  getTransactions,
  type SupplierPayment,
} from "@/lib/data";
import { paymentLabel, paymentText } from "@/lib/constants";
import {
  formatDate,
  isISOMonth,
  money,
  monthRange,
  thisMonthISO,
  todayISO,
} from "@/lib/format";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { deleteTransaction } from "./actions";
import { TxnDialog } from "./txn-dialog";

export const metadata: Metadata = { title: "Income & expenses" };

type Entry =
  | { kind: "txn"; row: Transaction }
  | { kind: "purchase"; row: SupplierPayment };

const entryDate = (e: Entry) =>
  e.kind === "txn" ? e.row.txn_date : e.row.pay_date;

/** Shop income/expenses and payments to suppliers in one list, newest first. */
function mergeEntries(txns: Transaction[], purchases: SupplierPayment[]): Entry[] {
  const entries: Entry[] = [
    ...txns.map((row) => ({ kind: "txn", row }) as const),
    ...purchases.map((row) => ({ kind: "purchase", row }) as const),
  ];
  return entries.sort(
    (a, b) =>
      entryDate(b).localeCompare(entryDate(a)) ||
      b.row.created_at.localeCompare(a.row.created_at),
  );
}

function purchaseSummary(p: SupplierPayment) {
  return [
    p.purchases?.supplier,
    p.purchases?.invoice_no && `Inv ${p.purchases.invoice_no}`,
    paymentText(p.method, p.split),
  ]
    .filter(Boolean)
    .join(" · ");
}

export default async function FinancePage(props: PageProps<"/finance">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month =
    typeof params.month === "string" && isISOMonth(params.month)
      ? params.month
      : thisMonthISO();
  const { from, to } = monthRange(month);
  const today = todayISO();
  const isCurrentMonth = month === thisMonthISO();
  const [txns, purchases, settings] = await Promise.all([
    getTransactions(supabase, from, to),
    getSupplierPayments(supabase, from, to),
    getSettings(supabase),
  ]);
  // For this month the closing figure is "now" (up to today), not the end of the month.
  const balance = await getBalanceRange(
    supabase,
    settings,
    from,
    isCurrentMonth && today < to ? today : to,
  );

  const income = txns
    .filter((t) => t.type === "income")
    .reduce((n, t) => n + Number(t.amount), 0);
  const expense = txns
    .filter((t) => t.type === "expense")
    .reduce((n, t) => n + Number(t.amount), 0);
  const stockBought = purchases.reduce((n, p) => n + Number(p.amount), 0);
  const moneyOut = expense + stockBought;
  const entries = mergeEntries(txns, purchases);

  const byCategory = Object.entries(
    txns
      .filter((t) => t.type === "expense")
      .reduce<Record<string, number>>((acc, t) => {
        acc[t.category] = (acc[t.category] ?? 0) + Number(t.amount);
        return acc;
      }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        title="Income & expenses"
        description="Add other income and shop expenses here. Service and repair income comes from Jobs. Payments to suppliers for stock (advances too) are listed as money out; profit counts the stock cost when the parts are used on jobs (see Reports)."
        actions={
          <>
            <MonthFilter value={month} />
            <EditOnly>
              <div className="flex w-full gap-2 sm:w-auto">
                <Link
                  href="/finance/new?type=expense"
                  className={cn(buttonVariants(), "h-10 flex-1 sm:flex-none")}
                >
                  <Minus /> Add expenses
                </Link>
                <Link
                  href="/finance/new?type=income"
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "h-10 flex-1 sm:flex-none",
                  )}
                >
                  <Plus /> Add income
                </Link>
              </div>
            </EditOnly>
          </>
        }
      />

      {balance ? (
        <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Opening balance"
            value={money(balance.opening)}
            sub={`At the start of ${formatDate(balance.start)}`}
          />
          <StatCard
            label={isCurrentMonth ? "Balance now" : "Closing balance"}
            value={money(balance.closing)}
            tone={balance.closing < 0 ? "negative" : "default"}
            sub="After jobs, advances, income, expenses, stock & deposits"
          />
        </div>
      ) : (
        !settings.openingBalanceDate && (
          <p className="mb-3 rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            To see the money in hand, enter your opening balance in{" "}
            <Link href="/settings" className="text-primary hover:underline">
              Settings
            </Link>
            .
          </p>
        )
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Other income" value={money(income)} tone="positive" />
        <StatCard label="Expenses" value={money(expense)} tone="negative" />
        <StatCard
          label="Stock purchases"
          value={money(stockBought)}
          tone="negative"
          sub={`${purchases.length} payment(s) to suppliers`}
        />
        <StatCard
          label="Money out"
          value={money(moneyOut)}
          sub="Expenses + stock"
        />
      </div>

      {moneyOut > 0 && (
        <div className="mb-4 rounded-xl border bg-card p-4">
          <p className="mb-3 text-sm font-medium">Money out by category</p>
          <ul className="grid gap-2">
            {stockBought > 0 && (
              <li className="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_auto]">
                <span className="truncate">Stock purchases</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-amber-500"
                    style={{
                      width: `${Math.max(2, (stockBought / moneyOut) * 100)}%`,
                    }}
                  />
                </span>
                <span className="tabular-nums">{money(stockBought)}</span>
              </li>
            )}
            {byCategory.map(([cat, amt]) => (
              <li
                key={cat}
                className="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_auto]"
              >
                <span className="truncate">{cat}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-rose-500"
                    style={{ width: `${Math.max(2, (amt / moneyOut) * 100)}%` }}
                  />
                </span>
                <span className="tabular-nums">{money(amt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState icon={Wallet} title="No entries in this month" />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {entries.map((e) => {
            if (e.kind === "purchase") {
              const p = e.row;
              return (
                <li key={`p-${p.id}`} className="flex items-center gap-3 p-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                    <Truck className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {p.purchases?.status === "ordered"
                        ? "Stock advance (not received yet)"
                        : "Paid for stock"}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(p.pay_date)} · {purchaseSummary(p)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-rose-600 tabular-nums">
                    −{money(p.amount)}
                  </span>
                  <Link
                    href={p.purchases?.status === "ordered" ? "/purchases" : `/purchases?month=${month}`}
                    aria-label="View in Purchases"
                    title="View in Purchases"
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "icon" }),
                      "shrink-0 text-muted-foreground",
                    )}
                  >
                    <ExternalLink className="size-4" />
                  </Link>
                </li>
              );
            }
            const t = e.row;
            return (
              <li key={t.id} className="flex items-center gap-3 p-3">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full",
                    t.type === "income"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-rose-100 text-rose-700",
                  )}
                >
                  {t.type === "income" ? (
                    <ArrowDownLeft className="size-4" />
                  ) : (
                    <ArrowUpRight className="size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <p className="truncate text-sm font-medium">{t.category}</p>
                    <Badge
                      variant="secondary"
                      className="hidden sm:inline-flex"
                    >
                      {paymentLabel(t.payment_method)}
                    </Badge>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDate(t.txn_date)}
                    {t.description && ` · ${t.description}`}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-sm font-semibold tabular-nums",
                    t.type === "income" ? "text-emerald-600" : "text-rose-600",
                  )}
                >
                  {t.type === "income" ? "+" : "−"}
                  {money(t.amount)}
                </span>
                <div className="flex shrink-0">
                  <TxnDialog txn={t} />
                  <ConfirmDelete
                    title="Delete this entry?"
                    description={`${t.category} · ${money(t.amount)} on ${formatDate(t.txn_date)}`}
                    action={deleteTransaction.bind(null, t.id)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
