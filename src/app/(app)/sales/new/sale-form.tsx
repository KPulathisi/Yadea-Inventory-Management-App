"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, Field, NativeSelect, SectionCard } from "@/components/app/ui-bits";
import { ProductPicker } from "@/components/app/product-picker";
import { PAYMENT_METHODS } from "@/lib/constants";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { createSale } from "../actions";

type Line = {
  key: string;
  product: Product;
  quantity: number;
  unit_price: string;
  chassis_no: string;
  motor_no: string;
};

let seq = 0;

export function SaleForm({ products, today }: { products: Product[]; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lines, setLines] = useState<Line[]>([]);
  const [saleDate, setSaleDate] = useState(today);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [payment, setPayment] = useState("cash");
  const [note, setNote] = useState("");

  const usedQty = (productId: string) =>
    lines.filter((l) => l.product.id === productId).reduce((n, l) => n + l.quantity, 0);

  function addProduct(p: Product) {
    if (usedQty(p.id) >= p.quantity) {
      toast.error(`Only ${p.quantity} of ${p.name} in stock`);
      return;
    }
    setLines((prev) => {
      // Bikes get one line per unit (each has its own chassis/motor no.)
      const existing = p.category !== "bike" && prev.find((l) => l.product.id === p.id);
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key: `l${++seq}`,
          product: p,
          quantity: 1,
          unit_price: String(p.selling_price),
          chassis_no: "",
          motor_no: "",
        },
      ];
    });
  }

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function changeQty(line: Line, delta: number) {
    const next = line.quantity + delta;
    if (next < 1) return;
    if (delta > 0 && usedQty(line.product.id) >= line.product.quantity) {
      toast.error(`Only ${line.product.quantity} in stock`);
      return;
    }
    update(line.key, { quantity: next });
  }

  const total = lines.reduce((n, l) => n + l.quantity * (Number(l.unit_price) || 0), 0);
  const cost = lines.reduce((n, l) => n + l.quantity * Number(l.product.cost_price), 0);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) {
      toast.error("Add at least one product");
      return;
    }
    startTransition(async () => {
      const res = await createSale({
        sale_date: saleDate,
        customer_name: customerName,
        customer_phone: customerPhone,
        payment_method: payment as "cash",
        note,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: l.quantity,
          unit_price: l.unit_price || "0",
          chassis_no: l.chassis_no,
          motor_no: l.motor_no,
        })),
      });
      if (res.ok) {
        toast.success(`Sale saved · ${money(total)}`);
        router.push("/sales");
      } else {
        toast.error(res.error);
      }
    });
  }

  const hasBike = lines.some((l) => l.product.category === "bike");

  return (
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start">
      <SectionCard title="Items" className="overflow-visible">
        <div className="grid gap-3 p-4">
          <ProductPicker
            products={products}
            onPick={addProduct}
            priceField="selling_price"
            disableOutOfStock
          />

          {lines.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No items yet"
              description="Search above and tap a product to add it to this sale."
            />
          ) : (
            <ul className="grid gap-2">
              {lines.map((l) => (
                <li key={l.key} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{l.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.product.quantity} in stock · cost {money(l.product.cost_price)}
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

                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <Field label="Qty">
                      <div className="flex h-10 items-center rounded-lg border">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-full rounded-r-none"
                          aria-label="Decrease"
                          onClick={() => changeQty(l, -1)}
                          disabled={l.product.category === "bike"}
                        >
                          <Minus className="size-4" />
                        </Button>
                        <span className="flex-1 text-center tabular-nums">{l.quantity}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-full rounded-l-none"
                          aria-label="Increase"
                          onClick={() => changeQty(l, 1)}
                          disabled={l.product.category === "bike"}
                        >
                          <Plus className="size-4" />
                        </Button>
                      </div>
                    </Field>
                    <Field label="Unit price (Rs.)">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        required
                        value={l.unit_price}
                        onChange={(e) => update(l.key, { unit_price: e.target.value })}
                        className="h-10"
                      />
                    </Field>
                    {l.product.category === "bike" && (
                      <>
                        <Field label="Chassis no.">
                          <Input
                            value={l.chassis_no}
                            onChange={(e) => update(l.key, { chassis_no: e.target.value })}
                            className="h-10 uppercase"
                          />
                        </Field>
                        <Field label="Motor no.">
                          <Input
                            value={l.motor_no}
                            onChange={(e) => update(l.key, { motor_no: e.target.value })}
                            className="h-10 uppercase"
                          />
                        </Field>
                      </>
                    )}
                  </div>
                  <p className="mt-2 text-right text-sm">
                    Line total{" "}
                    <span className="font-semibold tabular-nums">
                      {money(l.quantity * (Number(l.unit_price) || 0))}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>

      <div className="grid gap-4 lg:sticky lg:top-8">
        <SectionCard title="Details">
          <div className="grid gap-3 p-4">
            <Field label="Date" htmlFor="sale_date">
              <Input
                id="sale_date"
                type="date"
                required
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="h-10"
              />
            </Field>
            <Field label={hasBike ? "Customer name" : "Customer name (optional)"} htmlFor="cname">
              <Input id="cname" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="h-10" />
            </Field>
            <Field label="Customer phone" htmlFor="cphone">
              <Input
                id="cphone"
                type="tel"
                inputMode="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="h-10"
              />
            </Field>
            <Field label="Payment method" htmlFor="payment">
              <NativeSelect id="payment" value={payment} onChange={(e) => setPayment(e.target.value)}>
                {PAYMENT_METHODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Note" htmlFor="note">
              <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </SectionCard>

        <SectionCard>
          <div className="grid gap-1 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Items</span>
              <span className="tabular-nums">{lines.reduce((n, l) => n + l.quantity, 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Est. profit</span>
              <span className="tabular-nums">{money(total - cost)}</span>
            </div>
            <div className="mt-1 flex justify-between text-base font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>
            <Button type="submit" size="lg" className="mt-3 h-11" disabled={pending || lines.length === 0}>
              {pending ? "Saving…" : "Save sale"}
            </Button>
          </div>
        </SectionCard>
      </div>
    </form>
  );
}
