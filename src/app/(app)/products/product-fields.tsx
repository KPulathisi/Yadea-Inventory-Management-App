"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { CATEGORIES, DEFAULT_DISCOUNT_PCT } from "@/lib/constants";
import { discountedCost, money } from "@/lib/format";
import { compressImage } from "@/lib/image";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { ProductInput } from "./actions";

export type ProductForm = {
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

/** The form plus whether cost/selling price were typed by hand (then they stop following MRP). */
export type ProductDraft = { form: ProductForm; costTouched: boolean; priceTouched: boolean };

export function newDraft(p?: Product, defaults?: Partial<ProductForm>): ProductDraft {
  return {
    form: {
      name: p?.name ?? "",
      sku: p?.sku ?? "",
      category: p?.category ?? defaults?.category ?? "spare_part",
      model: p?.model ?? "",
      color: p?.color ?? "",
      list_price: p ? String(p.list_price) : "",
      discount_pct: p ? String(p.discount_pct) : (defaults?.discount_pct ?? String(DEFAULT_DISCOUNT_PCT)),
      cost_price: p ? String(p.cost_price) : "",
      selling_price: p ? String(p.selling_price) : "",
      quantity: p ? String(p.quantity) : "0",
      reorder_level: p ? String(p.reorder_level) : "1",
      is_active: p?.is_active ?? true,
    },
    costTouched: Boolean(p),
    priceTouched: Boolean(p),
  };
}

/** Applies one field change. Until edited by hand, cost = MRP − discount and selling price = MRP. */
export function editDraft<K extends keyof ProductForm>(d: ProductDraft, key: K, value: ProductForm[K]): ProductDraft {
  const costTouched = d.costTouched || key === "cost_price";
  const priceTouched = d.priceTouched || key === "selling_price";
  const form = { ...d.form, [key]: value };
  if ((key === "list_price" || key === "discount_pct") && !costTouched) {
    const lp = Number(form.list_price) || 0;
    const disc = Number(form.discount_pct) || 0;
    form.cost_price = form.list_price ? String(discountedCost(lp, disc)) : "";
  }
  if (key === "list_price" && !priceTouched) form.selling_price = form.list_price;
  return { form, costTouched, priceTouched };
}

export function toProductInput(form: ProductForm): ProductInput {
  return {
    ...form,
    category: form.category as "bike",
    cost_price: form.cost_price || "0",
    selling_price: form.selling_price || "0",
    list_price: form.list_price || "0",
  };
}

/** Name, category, prices and stock inputs. Ids are prefixed so several can share a page. */
export function ProductFields({
  draft,
  onChange,
  isEdit = false,
  idPrefix = "p",
  className,
}: {
  draft: ProductDraft;
  onChange: <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => void;
  isEdit?: boolean;
  idPrefix?: string;
  className?: string;
}) {
  const { form } = draft;
  const id = (name: string) => `${idPrefix}-${name}`;
  const margin = (Number(form.selling_price) || 0) - (Number(form.cost_price) || 0);

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      <Field label="Name *" htmlFor={id("name")} className="sm:col-span-2">
        <Input
          id={id("name")}
          required
          value={form.name}
          onChange={(e) => onChange("name", e.target.value)}
          placeholder="e.g. Yadea G5 / Brake pad set"
          className="h-10"
        />
      </Field>
      <Field label="Category *" htmlFor={id("category")}>
        <NativeSelect id={id("category")} value={form.category} onChange={(e) => onChange("category", e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="SKU / part no." htmlFor={id("sku")}>
        <Input id={id("sku")} value={form.sku} onChange={(e) => onChange("sku", e.target.value)} className="h-10" />
      </Field>
      <Field label="Model" htmlFor={id("model")}>
        <Input id={id("model")} value={form.model} onChange={(e) => onChange("model", e.target.value)} className="h-10" />
      </Field>
      <Field label="Color" htmlFor={id("color")}>
        <Input id={id("color")} value={form.color} onChange={(e) => onChange("color", e.target.value)} className="h-10" />
      </Field>

      <Field label="List price / MRP (Rs.)" htmlFor={id("list_price")}>
        <Input
          id={id("list_price")}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={form.list_price}
          onChange={(e) => onChange("list_price", e.target.value)}
          className="h-10"
        />
      </Field>
      <Field label="Supplier discount when buying (%)" htmlFor={id("discount_pct")}>
        <Input
          id={id("discount_pct")}
          type="number"
          inputMode="decimal"
          min="0"
          max="100"
          step="0.01"
          value={form.discount_pct}
          onChange={(e) => onChange("discount_pct", e.target.value)}
          className="h-10"
        />
      </Field>
      <Field
        label="Buying cost (Rs.)"
        htmlFor={id("cost_price")}
        hint={isEdit ? "Average cost. Updated automatically by purchases." : "Auto: MRP − discount"}
      >
        <Input
          id={id("cost_price")}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={form.cost_price}
          onChange={(e) => onChange("cost_price", e.target.value)}
          className="h-10"
        />
      </Field>
      <Field
        label="Selling price to customers (Rs.)"
        htmlFor={id("selling_price")}
        hint={`No discount applied. Profit per unit: ${money(margin)}`}
      >
        <Input
          id={id("selling_price")}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={form.selling_price}
          onChange={(e) => onChange("selling_price", e.target.value)}
          className="h-10"
        />
      </Field>

      <Field
        label={isEdit ? "Quantity in stock" : "Opening stock"}
        htmlFor={id("quantity")}
        hint={isEdit ? "Change only to correct a stock count. Use Stock in for new stock." : "Units you have now"}
      >
        <Input
          id={id("quantity")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={form.quantity}
          onChange={(e) => onChange("quantity", e.target.value)}
          className="h-10"
        />
      </Field>
      <Field label="Low-stock alert at" htmlFor={id("reorder_level")}>
        <Input
          id={id("reorder_level")}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={form.reorder_level}
          onChange={(e) => onChange("reorder_level", e.target.value)}
          className="h-10"
        />
      </Field>
    </div>
  );
}

/** "Record opening stock as a purchase" tick box, shown for new products with stock. */
export function RecordPurchaseToggle({
  form,
  checked,
  onChange,
  className,
}: {
  form: ProductForm;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  if (!(Number(form.quantity) > 0)) return null;
  return (
    <label className={cn("flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-sm", className)}>
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        Record this stock as a purchase today
        <span className="block text-xs text-muted-foreground">
          {checked
            ? `Shows under Purchases and in reports as ${money((Number(form.quantity) || 0) * (Number(form.cost_price) || 0))} spent.`
            : "Untick only for stock you already had before using this app."}
        </span>
      </span>
    </label>
  );
}

export type PickedPhoto = { blob: Blob; preview: string };

/** Photo preview with Add/Change/Remove. Photos are compressed in the browser before upload. */
export function PhotoPicker({
  previewSrc,
  onPicked,
  onRemove,
  onBusyChange,
  disabled,
  size = "lg",
}: {
  previewSrc: string | null;
  onPicked: (photo: PickedPhoto) => void;
  onRemove: () => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "lg";
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setCompressing(true);
    onBusyChange?.(true);
    try {
      const blob = await compressImage(file);
      onPicked({ blob, preview: URL.createObjectURL(blob) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not use this photo");
    } finally {
      setCompressing(false);
      onBusyChange?.(false);
    }
  }

  const busy = compressing || disabled;
  return (
    <div className="flex items-center gap-4">
      <div
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted text-muted-foreground",
          size === "lg" ? "size-24" : "size-16",
        )}
      >
        {previewSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewSrc} alt="Product photo" className="size-full object-cover" />
        ) : (
          <Camera className={size === "lg" ? "size-8" : "size-6"} aria-hidden />
        )}
      </div>
      <div className="grid gap-2">
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={onPick} />
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus /> {compressing ? "Processing…" : previewSrc ? "Change photo" : "Add photo"}
          </Button>
          {previewSrc && (
            <Button
              type="button"
              variant="ghost"
              className="h-10 text-muted-foreground"
              disabled={busy}
              onClick={onRemove}
            >
              <Trash2 /> Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Optional. Resized automatically before upload.</p>
      </div>
    </div>
  );
}
