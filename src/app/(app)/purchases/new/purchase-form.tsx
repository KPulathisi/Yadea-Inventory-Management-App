"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, Field, SectionCard } from "@/components/app/ui-bits";
import { ProductPicker } from "@/components/app/product-picker";
import { discountedCost, money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { initialPayment, PaymentInput, paymentError, paymentPayload, type PaymentState } from "../../jobs/payment-input";
import { createPurchase } from "../actions";

type Line = {
  key: string;
  product: Product;
  quantity: string;
  list_price: string;
  discount_pct: string;
};

let seq = 0;

export function PurchaseForm({
  products,
  today,
  defaultDiscount,
}: {
  products: Product[];
  today: string;
  /** Default supplier discount from Settings. */
  defaultDiscount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lines, setLines] = useState<Line[]>([]);
  const [date, setDate] = useState(today);
  const [supplier, setSupplier] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [note, setNote] = useState("");
  const [bulkDiscount, setBulkDiscount] = useState(String(defaultDiscount));
  /** true: stock is here now. false: only an advance is paid, stock comes later. */
  const [receive, setReceive] = useState(true);
  /** What is paid now. Empty means "the full cost" for stock in, "nothing" for an advance. */
  const [paidText, setPaidText] = useState("");
  const [pay, setPay] = useState<PaymentState>(() => initialPayment("cash", null));

  function addProduct(p: Product) {
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === p.id);
      if (existing) {
        return prev.map((l) =>
          l === existing ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l,
        );
      }
      return [
        ...prev,
        {
          key: `p${++seq}`,
          product: p,
          quantity: "1",
          list_price: String(p.list_price),
          discount_pct: String(defaultDiscount),
        },
      ];
    });
  }

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  const unitCost = (l: Line) => discountedCost(Number(l.list_price) || 0, Number(l.discount_pct) || 0);
  const lineTotal = (l: Line) => (Number(l.quantity) || 0) * unitCost(l);
  const total = lines.reduce((n, l) => n + lineTotal(l), 0);
  const mrpTotal = lines.reduce((n, l) => n + (Number(l.quantity) || 0) * (Number(l.list_price) || 0), 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const paid = r2(paidText === "" ? (receive ? total : 0) : Number(paidText) || 0);
  const owed = r2(total - paid);

  function setMode(next: boolean) {
    setReceive(next);
    setPaidText("");
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) {
      toast.error("Add at least one product");
      return;
    }
    if (paid > r2(total)) {
      toast.error(`The amount paid (${money(paid)}) is more than the total (${money(total)})`);
      return;
    }
    const payErr = paid > 0 ? paymentError(pay, "payment", paid) : null;
    if (payErr) {
      toast.error(payErr);
      return;
    }
    const payment = paymentPayload(pay);
    startTransition(async () => {
      const res = await createPurchase({
        purchase_date: date,
        receive,
        paid,
        paid_method: payment.method,
        paid_split: payment.split,
        supplier,
        invoice_no: invoiceNo,
        note,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: l.quantity,
          list_price: l.list_price || "0",
          discount_pct: l.discount_pct || "0",
        })),
      });
      if (res.ok) {
        toast.success(receive ? `Stock added · ${money(total)}` : `Purchase saved · advance ${money(paid)}`);
        router.push("/purchases");
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
      <SectionCard title="Items" className="overflow-visible">
        <div className="grid gap-3 p-4">
          <ProductPicker products={products} onPick={addProduct} priceField="list_price" />

          {lines.length > 1 && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/50 p-3">
              <Field label="Apply supplier discount % to all lines" htmlFor="bulk" className="flex-1">
                <Input
                  id="bulk"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  value={bulkDiscount}
                  onChange={(e) => setBulkDiscount(e.target.value)}
                  className="h-10"
                />
              </Field>
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => setLines((prev) => prev.map((l) => ({ ...l, discount_pct: bulkDiscount })))}
              >
                Apply
              </Button>
            </div>
          )}

          {lines.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No items yet"
              description="Search above and tap a product to add it. Use New product if it isn't in the list yet."
            />
          ) : (
            <ul className="grid gap-2">
              {lines.map((l) => (
                <li key={l.key} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{l.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Now {l.product.quantity} in stock · avg cost {money(l.product.cost_price)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove item"
                      onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                      className="-mt-1 -mr-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Field label="Qty">
                      <Input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        required
                        value={l.quantity}
                        onChange={(e) => update(l.key, { quantity: e.target.value })}
                        className="h-10"
                      />
                    </Field>
                    <Field label="MRP (Rs.)">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        required
                        value={l.list_price}
                        onChange={(e) => update(l.key, { list_price: e.target.value })}
                        className="h-10"
                      />
                    </Field>
                    <Field label="Supplier disc. %">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="0.01"
                        required
                        value={l.discount_pct}
                        onChange={(e) => update(l.key, { discount_pct: e.target.value })}
                        className="h-10"
                      />
                    </Field>
                  </div>
                  <div className="mt-2 flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      Unit cost <span className="tabular-nums">{money(unitCost(l))}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{money(lineTotal(l))}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <div className="grid gap-4 lg:sticky lg:top-8">
        <SectionCard title="Details">
          <div className="grid gap-3 p-4">
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Stock">
              {[
                { value: true, label: "Stock received now" },
                { value: false, label: "Advance only" },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={receive === o.value}
                  onClick={() => setMode(o.value)}
                  className={cn(
                    "h-10 rounded-lg border text-sm font-medium transition-colors",
                    receive === o.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {!receive && (
              <p className="text-xs text-muted-foreground">
                Pay an advance now. Stock is added later, when you mark it as received on the Purchases page.
              </p>
            )}
            <Field label={receive ? "Date" : "Order date"} htmlFor="pdate">
              <Input id="pdate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-10" />
            </Field>
            <Field label="Supplier" htmlFor="supplier">
              <Input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} className="h-10" />
            </Field>
            <Field label="Invoice / GRN no." htmlFor="invoice">
              <Input id="invoice" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} className="h-10" />
            </Field>
            <Field label="Note" htmlFor="pnote">
              <Textarea id="pnote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </SectionCard>

        <SectionCard>
          <div className="grid gap-1 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">MRP value</span>
              <span className="tabular-nums">{money(mrpTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Supplier discount</span>
              <span className="tabular-nums">−{money(mrpTotal - total)}</span>
            </div>
            <div className="mt-1 flex justify-between text-base font-semibold">
              <span>Total cost</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>

            <div className="mt-3 grid gap-2 border-t pt-3">
              <Field label={receive ? "Paid now (Rs.)" : "Advance paid now (Rs.)"} htmlFor="ppaid">
                <Input
                  id="ppaid"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder={receive ? String(r2(total)) : "0"}
                  value={paidText}
                  onChange={(e) => setPaidText(e.target.value)}
                  aria-invalid={paid > r2(total) ? true : undefined}
                  className="h-10 text-right tabular-nums"
                />
              </Field>
              {paid > 0 && <PaymentInput value={pay} onChange={setPay} amount={paid} label="Paid by" />}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Still to pay</span>
                <span className={cn("tabular-nums", owed < 0 ? "text-rose-600" : owed > 0 && "font-medium")}>
                  {money(owed)}
                </span>
              </div>
              {owed > 0 && (
                <p className="text-xs text-muted-foreground">You can pay the rest later, in one or more parts, on the Purchases page.</p>
              )}
            </div>

            <Button type="submit" size="lg" className="mt-3 h-11" disabled={pending || lines.length === 0}>
              {pending ? "Saving…" : receive ? "Save stock in" : "Save advance"}
            </Button>
          </div>
        </SectionCard>
      </div>
    </form>
  );
}
