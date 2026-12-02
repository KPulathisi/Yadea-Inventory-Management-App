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

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) {
      toast.error("Add at least one product");
      return;
    }
    startTransition(async () => {
      const res = await createPurchase({
        purchase_date: date,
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
        toast.success(`Stock added · ${money(total)}`);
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
            <Field label="Date" htmlFor="pdate">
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
            <Button type="submit" size="lg" className="mt-3 h-11" disabled={pending || lines.length === 0}>
              {pending ? "Saving…" : "Save stock in"}
            </Button>
          </div>
        </SectionCard>
      </div>
    </form>
  );
}
