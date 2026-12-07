import type { Metadata } from "next";
import { EditOnly } from "@/components/app/role-context";
import Link from "next/link";
import { Plus, Truck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getPurchases } from "@/lib/data";
import { formatDate, isISOMonth, money, monthRange, thisMonthISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePurchase } from "./actions";

export const metadata: Metadata = { title: "Purchases" };

export default async function PurchasesPage(props: PageProps<"/purchases">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const { from, to } = monthRange(month);
  const purchases = await getPurchases(supabase, from, to);

  const total = purchases.reduce((n, p) => n + Number(p.total_cost), 0);
  const units = purchases.reduce((n, p) => n + p.purchase_items.reduce((m, i) => m + i.quantity, 0), 0);

  return (
    <>
      <PageHeader
        title="Purchases (stock in)"
        actions={
          <>
            <MonthFilter value={month} />
            <EditOnly>
              <Link href="/purchases/new" className={cn(buttonVariants(), "h-10 w-full sm:w-auto")}>
                <Plus /> Stock in
              </Link>
            </EditOnly>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Purchases" value={String(purchases.length)} />
        <StatCard label="Units" value={String(units)} />
        <StatCard label="Total cost" value={money(total)} />
      </div>

      {purchases.length === 0 ? (
        <EmptyState icon={Truck} title="No purchases in this month" />
      ) : (
        <ul className="grid gap-2">
          {purchases.map((p) => (
            <li key={p.id} className="rounded-xl border bg-card p-3 md:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{formatDate(p.purchase_date)}</p>
                  <p className="text-sm text-muted-foreground">
                    {[p.supplier, p.invoice_no && `Inv ${p.invoice_no}`].filter(Boolean).join(" · ") || "-"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <p className="font-semibold tabular-nums">{money(p.total_cost)}</p>
                  <ConfirmDelete
                    title="Delete this purchase?"
                    description="The stock it added will be removed again. This fails if those items were already sold."
                    action={deletePurchase.bind(null, p.id)}
                  />
                </div>
              </div>
              <ul className="mt-2 divide-y rounded-lg bg-muted/50 text-sm">
                {p.purchase_items.map((i) => (
                  <li key={i.id} className="flex items-start justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate">{i.products?.name ?? "Deleted product"}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        MRP {money(i.list_price)} − {Number(i.discount_pct)}% = {money(i.unit_cost)}
                      </p>
                    </div>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {i.quantity} × {money(i.unit_cost)}
                    </span>
                  </li>
                ))}
              </ul>
              {p.note && <p className="mt-2 text-xs text-muted-foreground">{p.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
