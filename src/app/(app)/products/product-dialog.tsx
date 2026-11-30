"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { CATEGORIES, DEFAULT_DISCOUNT_PCT } from "@/lib/constants";
import { discountedCost, money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { saveProduct } from "./actions";

type FormState = {
  name: string;
  sku: string;
  category: string;
  model: string;
  color: string;
  list_price: string;
  discount_pct: string;
  cost_price: string;
  selling_price: string;
  quantity: string;
  reorder_level: string;
  is_active: boolean;
};

function initialState(p?: Product): FormState {
  return {
    name: p?.name ?? "",
    sku: p?.sku ?? "",
    category: p?.category ?? "spare_part",
    model: p?.model ?? "",
    color: p?.color ?? "",
    list_price: p ? String(p.list_price) : "",
    discount_pct: p ? String(p.discount_pct) : String(DEFAULT_DISCOUNT_PCT),
    cost_price: p ? String(p.cost_price) : "",
    selling_price: p ? String(p.selling_price) : "",
    quantity: p ? String(p.quantity) : "0",
    reorder_level: p ? String(p.reorder_level) : "1",
    is_active: p?.is_active ?? true,
  };
}

export function ProductDialog({ product, label = "Add product" }: { product?: Product; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => initialState(product));
  // Until the user edits cost/selling price by hand, keep them in sync with MRP & discount.
  const [costTouched, setCostTouched] = useState(Boolean(product));
  const [priceTouched, setPriceTouched] = useState(Boolean(product));
  const [pending, startTransition] = useTransition();
  const isEdit = Boolean(product);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if ((key === "list_price" || key === "discount_pct") && !costTouched) {
        const lp = Number(next.list_price) || 0;
        const d = Number(next.discount_pct) || 0;
        next.cost_price = next.list_price ? String(discountedCost(lp, d)) : "";
      }
      if (key === "list_price" && !priceTouched) next.selling_price = next.list_price;
      return next;
    });
  }

  function onOpenChange(next: boolean) {
    if (next) {
      setForm(initialState(product));
      setCostTouched(Boolean(product));
      setPriceTouched(Boolean(product));
    }
    setOpen(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveProduct(product?.id ?? null, {
        ...form,
        category: form.category as "bike",
        cost_price: form.cost_price || "0",
        selling_price: form.selling_price || "0",
        list_price: form.list_price || "0",
      });
      if (res.ok) {
        toast.success(isEdit ? "Product updated" : "Product added");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  const margin = (Number(form.selling_price) || 0) - (Number(form.cost_price) || 0);

  return (
    <>
      {isEdit ? (
        <Button variant="ghost" size="icon" aria-label="Edit product" onClick={() => onOpenChange(true)}>
          <Pencil className="size-4" />
        </Button>
      ) : (
        <Button className="h-10 w-full sm:w-auto" onClick={() => onOpenChange(true)}>
          <Plus /> {label}
        </Button>
      )}

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{isEdit ? "Edit product" : "Add product"}</DialogTitle>
            <DialogDescription>
              The discount is what your supplier gives you when you buy (default 30%). Customers pay the selling price.
            </DialogDescription>
          </DialogHeader>

          <form id="product-form" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
            <Field label="Name *" htmlFor="name" className="sm:col-span-2">
              <Input
                id="name"
                required
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="e.g. Yadea G5 / Brake pad set"
                className="h-10"
              />
            </Field>
            <Field label="Category *" htmlFor="category">
              <NativeSelect
                id="category"
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="SKU / part no." htmlFor="sku">
              <Input id="sku" value={form.sku} onChange={(e) => set("sku", e.target.value)} className="h-10" />
            </Field>
            <Field label="Model" htmlFor="model">
              <Input id="model" value={form.model} onChange={(e) => set("model", e.target.value)} className="h-10" />
            </Field>
            <Field label="Color" htmlFor="color">
              <Input id="color" value={form.color} onChange={(e) => set("color", e.target.value)} className="h-10" />
            </Field>

            <Field label="List price / MRP (Rs.)" htmlFor="list_price">
              <Input
                id="list_price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.list_price}
                onChange={(e) => set("list_price", e.target.value)}
                className="h-10"
              />
            </Field>
            <Field label="Supplier discount when buying (%)" htmlFor="discount_pct">
              <Input
                id="discount_pct"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.01"
                value={form.discount_pct}
                onChange={(e) => set("discount_pct", e.target.value)}
                className="h-10"
              />
            </Field>
            <Field
              label="Buying cost (Rs.)"
              htmlFor="cost_price"
              hint={isEdit ? "Average cost. Updated automatically by purchases." : "Auto: MRP − discount"}
            >
              <Input
                id="cost_price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.cost_price}
                onChange={(e) => {
                  setCostTouched(true);
                  set("cost_price", e.target.value);
                }}
                className="h-10"
              />
            </Field>
            <Field
              label="Selling price to customers (Rs.)"
              htmlFor="selling_price"
              hint={`No discount applied. Profit per unit: ${money(margin)}`}
            >
              <Input
                id="selling_price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.selling_price}
                onChange={(e) => {
                  setPriceTouched(true);
                  set("selling_price", e.target.value);
                }}
                className="h-10"
              />
            </Field>

            <Field
              label={isEdit ? "Quantity in stock" : "Opening stock"}
              htmlFor="quantity"
              hint={isEdit ? "Change only to correct a stock count" : "Use Purchases for new stock later"}
            >
              <Input
                id="quantity"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={form.quantity}
                onChange={(e) => set("quantity", e.target.value)}
                className="h-10"
              />
            </Field>
            <Field label="Low-stock alert at" htmlFor="reorder_level">
              <Input
                id="reorder_level"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={form.reorder_level}
                onChange={(e) => set("reorder_level", e.target.value)}
                className="h-10"
              />
            </Field>

            {isEdit && (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={form.is_active}
                  onChange={(e) => set("is_active", e.target.checked)}
                />
                Active (uncheck to hide from new sales and purchases)
              </label>
            )}
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" className="h-10" disabled={pending}>
              {pending ? "Saving…" : "Save product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
