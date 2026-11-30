import type { Metadata } from "next";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getTransactions } from "@/lib/data";
import { paymentLabel } from "@/lib/constants";
import { formatDate, isISOMonth, money, monthRange, thisMonthISO, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteTransaction } from "./actions";
import { TxnDialog } from "./txn-dialog";

export const metadata: Metadata = { title: "Income & expenses" };

export default async function FinancePage(props: PageProps<"/finance">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const { from, to } = monthRange(month);
  const txns = await getTransactions(supabase, from, to);
  const today = todayISO();

  const income = txns.filter((t) => t.type === "income").reduce((n, t) => n + Number(t.amount), 0);
  const expense = txns.filter((t) => t.type === "expense").reduce((n, t) => n + Number(t.amount), 0);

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
        description="Sales revenue is recorded automatically. Add other income and shop expenses here."
        actions={
          <>
            <MonthFilter value={month} />
            <div className="flex w-full gap-2 sm:w-auto">
              <TxnDialog defaultType="expense" today={today} />
              <TxnDialog defaultType="income" today={today} />
            </div>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Other income" value={money(income)} tone="positive" />
        <StatCard label="Expenses" value={money(expense)} tone="negative" />
        <StatCard label="Net" value={money(income - expense)} tone={income - expense >= 0 ? "positive" : "negative"} />
      </div>

      {byCategory.length > 0 && (
        <div className="mb-4 rounded-xl border bg-card p-4">
          <p className="mb-3 text-sm font-medium">Expenses by category</p>
          <ul className="grid gap-2">
            {byCategory.map(([cat, amt]) => (
              <li key={cat} className="grid grid-cols-[8rem_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_auto]">
                <span className="truncate">{cat}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-rose-500"
                    style={{ width: `${Math.max(2, (amt / expense) * 100)}%` }}
                  />
                </span>
                <span className="tabular-nums">{money(amt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {txns.length === 0 ? (
        <EmptyState icon={Wallet} title="No entries in this month" />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {txns.map((t) => (
            <li key={t.id} className="flex items-center gap-3 p-3">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full",
                  t.type === "income" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700",
                )}
              >
                {t.type === "income" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2">
                  <p className="truncate text-sm font-medium">{t.category}</p>
                  <Badge variant="secondary" className="hidden sm:inline-flex">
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
                <TxnDialog txn={t} today={today} />
                <ConfirmDelete
                  title="Delete this entry?"
                  description={`${t.category} · ${money(t.amount)} on ${formatDate(t.txn_date)}`}
                  action={deleteTransaction.bind(null, t.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
