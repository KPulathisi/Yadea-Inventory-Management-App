import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ShoppingCart } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getSales } from "@/lib/data";
import { paymentLabel } from "@/lib/constants";
import { formatDate, isISOMonth, money, monthRange, thisMonthISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteSale } from "./actions";

export const metadata: Metadata = { title: "Sales" };

export default async function SalesPage(props: PageProps<"/sales">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const { from, to } = monthRange(month);
  const sales = await getSales(supabase, from, to);

  const revenue = sales.reduce((n, s) => n + Number(s.total), 0);
  const profit = sales.reduce((n, s) => n + Number(s.total) - Number(s.total_cost), 0);

  return (
    <>
      <PageHeader
        title="Sales"
        actions={
          <>
            <MonthFilter value={month} />
            <Link href="/sales/new" className={cn(buttonVariants(), "h-10 w-full sm:w-auto")}>
              <Plus /> New sale
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Sales" value={String(sales.length)} />
        <StatCard label="Revenue" value={money(revenue)} />
        <StatCard label="Gross profit" value={money(profit)} tone={profit >= 0 ? "positive" : "negative"} />
      </div>

      {sales.length === 0 ? (
        <EmptyState icon={ShoppingCart} title="No sales in this month" />
      ) : (
        <ul className="grid gap-2">
          {sales.map((s) => (
            <li key={s.id} className="rounded-xl border bg-card p-3 md:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{formatDate(s.sale_date)}</span>
                    <Badge variant="secondary">{paymentLabel(s.payment_method)}</Badge>
                  </div>
                  {(s.customer_name || s.customer_phone) && (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {[s.customer_name, s.customer_phone].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{money(s.total)}</p>
                    <p className="text-xs text-emerald-600 tabular-nums">
                      +{money(Number(s.total) - Number(s.total_cost))}
                    </p>
                  </div>
                  <ConfirmDelete
                    title="Delete this sale?"
                    description="The items will be returned to stock and the revenue removed from reports."
                    action={deleteSale.bind(null, s.id)}
                  />
                </div>
              </div>
              <ul className="mt-2 divide-y rounded-lg bg-muted/50 text-sm">
                {s.sale_items.map((i) => (
                  <li key={i.id} className="flex items-start justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate">{i.products?.name ?? "Deleted product"}</p>
                      {(i.chassis_no || i.motor_no) && (
                        <p className="text-xs text-muted-foreground">
                          {i.chassis_no && `Chassis ${i.chassis_no}`}
                          {i.chassis_no && i.motor_no && " · "}
                          {i.motor_no && `Motor ${i.motor_no}`}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {i.quantity} × {money(i.unit_price)}
                    </span>
                  </li>
                ))}
              </ul>
              {Number(s.discount) > 0 && (
                <p className="mt-2 flex justify-between px-3 text-sm text-muted-foreground">
                  <span>Bill discount</span>
                  <span className="tabular-nums">−{money(s.discount)}</span>
                </p>
              )}
              {s.note && <p className="mt-2 text-xs text-muted-foreground">{s.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
