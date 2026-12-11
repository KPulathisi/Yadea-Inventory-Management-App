import type { Metadata } from "next";
import { EditOnly } from "@/components/app/role-context";
import Link from "next/link";
import { Plus, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { paymentText } from "@/lib/constants";
import { getOrderedPurchases, getReceivedPurchases, purchaseBalance, purchasePaid } from "@/lib/data";
import { formatDate, isISOMonth, money, monthRange, thisMonthISO } from "@/lib/format";
import type { Purchase } from "@/lib/types";
import { cn } from "@/lib/utils";
import { deletePurchase, deletePurchasePayment } from "./actions";
import { PayDialog, ReceiveDialog } from "./purchase-actions";

export const metadata: Metadata = { title: "Purchases" };

const units = (p: Purchase) => p.purchase_items.reduce((m, i) => m + i.quantity, 0);

function PurchaseCard({ p }: { p: Purchase }) {
  const ordered = p.status === "ordered";
  const paid = purchasePaid(p);
  const balance = purchaseBalance(p);
  return (
    <li className={cn("rounded-xl border bg-card p-3 md:p-4", ordered && "border-amber-300")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">
              {ordered
                ? `Ordered ${formatDate(p.purchase_date)}`
                : formatDate(p.received_date ?? p.purchase_date)}
            </p>
            {ordered && (
              <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                Waiting for stock
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {[p.supplier, p.invoice_no && `Inv ${p.invoice_no}`].filter(Boolean).join(" · ") || "-"}
          </p>
          {!ordered && p.received_date && p.received_date !== p.purchase_date && (
            <p className="text-xs text-muted-foreground">Ordered {formatDate(p.purchase_date)}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <p className="font-semibold tabular-nums">{money(p.total_cost)}</p>
          <ConfirmDelete
            title="Delete this purchase?"
            description={
              ordered
                ? "The purchase and its payments will be removed. No stock was added yet."
                : "The stock it added and its payments will be removed. This fails if those items were already used on jobs."
            }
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

      <div className="mt-2 grid gap-1 text-sm">
        {p.purchase_payments.map((x) => (
          <div key={x.id} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-muted-foreground">
              {ordered || (p.received_date && x.pay_date < p.received_date) ? "Advance" : "Paid"} {formatDate(x.pay_date)} ·{" "}
              {paymentText(x.method, x.split)}
              {x.note && ` · ${x.note}`}
            </span>
            <span className="flex shrink-0 items-center tabular-nums">
              {money(x.amount)}
              <ConfirmDelete
                title="Delete this payment?"
                description={`${money(x.amount)} paid on ${formatDate(x.pay_date)}. It will be added back to what is owed.`}
                action={deletePurchasePayment.bind(null, x.id)}
                label="Delete payment"
              />
            </span>
          </div>
        ))}
        <div className="flex justify-between">
          <span className="text-muted-foreground">{paid > 0 ? "Still to pay" : "Not paid yet"}</span>
          <span className={cn("tabular-nums", balance > 0 ? "font-semibold text-rose-600" : "text-emerald-600")}>
            {balance > 0 ? money(balance) : "Paid in full"}
          </span>
        </div>
      </div>

      {p.note && <p className="mt-2 text-xs text-muted-foreground">{p.note}</p>}

      {(ordered || balance > 0) && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <PayDialog purchaseId={p.id} balance={balance} minDate={p.purchase_date} />
          {ordered && <ReceiveDialog purchaseId={p.id} minDate={p.purchase_date} units={units(p)} />}
        </div>
      )}
    </li>
  );
}

export default async function PurchasesPage(props: PageProps<"/purchases">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const { from, to } = monthRange(month);
  const [ordered, purchases] = await Promise.all([getOrderedPurchases(supabase), getReceivedPurchases(supabase, from, to)]);

  const total = purchases.reduce((n, p) => n + Number(p.total_cost), 0);
  const unitCount = purchases.reduce((n, p) => n + units(p), 0);
  const advances = ordered.reduce((n, p) => n + purchasePaid(p), 0);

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

      {ordered.length > 0 && (
        <section className="mb-6">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Waiting for stock ({ordered.length})</h2>
            <p className="text-sm text-muted-foreground">Advances paid {money(advances)}</p>
          </div>
          <ul className="grid gap-2">
            {ordered.map((p) => (
              <PurchaseCard key={p.id} p={p} />
            ))}
          </ul>
        </section>
      )}

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Stock received" value={String(purchases.length)} sub="purchase(s)" />
        <StatCard label="Units" value={String(unitCount)} />
        <StatCard label="Total cost" value={money(total)} />
      </div>

      {purchases.length === 0 ? (
        <EmptyState icon={Truck} title="No stock received in this month" />
      ) : (
        <ul className="grid gap-2">
          {purchases.map((p) => (
            <PurchaseCard key={p.id} p={p} />
          ))}
        </ul>
      )}
    </>
  );
}
