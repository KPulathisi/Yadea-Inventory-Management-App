import type { Metadata } from "next";
import Link from "next/link";
import { Landmark } from "lucide-react";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getBalanceRange, getDeposits, getSettings } from "@/lib/data";
import { formatDate, formatTime, isISOMonth, money, monthRange, thisMonthISO, todayISO } from "@/lib/format";
import { deleteDeposit } from "./actions";
import { DepositDialog } from "./deposit-dialog";

export const metadata: Metadata = { title: "Bank deposits" };

export default async function DepositsPage(props: PageProps<"/deposits">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const { from, to } = monthRange(month);
  const today = todayISO();

  const [deposits, settings] = await Promise.all([getDeposits(supabase, from, to), getSettings(supabase)]);
  const balance = await getBalanceRange(supabase, settings, today, today);
  const total = deposits.reduce((n, d) => n + Number(d.amount), 0);

  return (
    <>
      <PageHeader
        title="Bank deposits"
        description="Money taken from the shop balance and put in the bank. Each deposit lowers the balance."
        actions={
          <>
            <MonthFilter value={month} />
            <DepositDialog balance={balance?.closing ?? null} minDate={settings.openingBalanceDate} />
          </>
        }
      />

      {!settings.openingBalanceDate && (
        <p className="mb-3 rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
          Enter the opening balance in{" "}
          <Link href="/settings" className="text-primary hover:underline">
            Settings
          </Link>{" "}
          before adding deposits.
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Balance now"
          value={balance ? money(balance.closing) : "-"}
          tone={balance && balance.closing < 0 ? "negative" : "default"}
        />
        <StatCard label="Deposited this month" value={money(total)} sub={`${deposits.length} deposit(s)`} />
      </div>

      {deposits.length === 0 ? (
        <EmptyState icon={Landmark} title="No bank deposits in this month" />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {deposits.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700">
                <Landmark className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {formatDate(d.deposit_date)} · {formatTime(d.deposit_time)}
                </p>
                {d.note && <p className="truncate text-xs text-muted-foreground">{d.note}</p>}
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{money(d.amount)}</span>
              <ConfirmDelete
                title="Delete this deposit?"
                description={`${money(d.amount)} on ${formatDate(d.deposit_date)} at ${formatTime(d.deposit_time)}. The balance goes back up by this amount.`}
                action={deleteDeposit.bind(null, d.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
