"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createProducts, uploadProductImage } from "../actions";
import {
  editDraft,
  newDraft,
  PhotoPicker,
  ProductFields,
  RecordPurchaseToggle,
  toProductInput,
  type PickedPhoto,
  type ProductDraft,
  type ProductForm,
} from "../product-fields";

type Row = {
  key: string;
  draft: ProductDraft;
  recordPurchase: boolean;
  /** Date the opening stock was bought (YYYY-MM-DD). */
  purchaseDate: string;
  photo: PickedPhoto | null;
  error?: string;
};

const MAX_ROWS = 50;
let seq = 0;

/** A new row copies the category, supplier discount and stock date of the row above. */
function newRow(prev: Row | undefined, defaultDiscount: number, today: string): Row {
  const defaults = prev
    ? { category: prev.draft.form.category, discount_pct: prev.draft.form.discount_pct }
    : { discount_pct: String(defaultDiscount) };
  return {
    key: `r${++seq}`,
    draft: newDraft(undefined, defaults),
    recordPurchase: true,
    purchaseDate: prev?.purchaseDate ?? today,
    photo: null,
  };
}

export function BulkProductsForm({ defaultDiscount, today }: { defaultDiscount: number; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>(() => [newRow(undefined, defaultDiscount, today)]);
  const [busyPhotos, setBusyPhotos] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);

  // Free photo previews when leaving the page.
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => () => rowsRef.current.forEach((r) => r.photo && URL.revokeObjectURL(r.photo.preview)), []);

  function update(key: string, patch: (r: Row) => Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch(r), error: undefined } : r)));
  }

  function setField<K extends keyof ProductForm>(key: string, field: K, value: ProductForm[K]) {
    update(key, (r) => ({ draft: editDraft(r.draft, field, value) }));
  }

  function setPhoto(key: string, photo: PickedPhoto | null) {
    update(key, (r) => {
      if (r.photo) URL.revokeObjectURL(r.photo.preview);
      return { photo };
    });
  }

  function addRow() {
    if (rows.length >= MAX_ROWS) {
      toast.error(`Add at most ${MAX_ROWS} products at a time`);
      return;
    }
    setRows((prev) => [...prev, newRow(prev[prev.length - 1], defaultDiscount, today)]);
    // Focus the new row's name so typing can continue straight away.
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLInputElement>('input[id$="-name"]');
      inputs?.[inputs.length - 1]?.focus();
    });
  }

  function removeRow(key: string) {
    setRows((prev) => {
      const row = prev.find((r) => r.key === key);
      if (row?.photo) URL.revokeObjectURL(row.photo.preview);
      const next = prev.filter((r) => r.key !== key);
      return next.length ? next : [newRow(undefined, defaultDiscount, today)];
    });
  }

  function showRowError(index: number, error: string) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, error } : r)));
    const el = listRef.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createProducts(
        rows.map((r) => ({
          input: toProductInput(r.draft.form),
          recordPurchase: r.recordPurchase,
          purchaseDate: r.recordPurchase ? r.purchaseDate : undefined,
        })),
      );
      if (!res.ok) {
        if (res.row !== undefined) showRowError(res.row, res.error);
        toast.error(res.error);
        return;
      }

      // Products are saved; now upload the photos one by one.
      const photoErrors: string[] = [];
      for (let i = 0; i < rows.length; i++) {
        const photo = rows[i].photo;
        if (!photo) continue;
        const fd = new FormData();
        fd.append("file", new File([photo.blob], "photo.jpg", { type: "image/jpeg" }));
        const up = await uploadProductImage(res.ids[i], fd);
        if (!up.ok) photoErrors.push(`${rows[i].draft.form.name}: ${up.error}`);
      }

      const n = res.ids.length;
      toast.success(n === 1 ? "1 product added" : `${n} products added`);
      for (const w of res.warnings) toast.warning(`Stock was added, but no purchase was recorded for ${w}`);
      if (photoErrors.length) {
        toast.warning(`Products saved, but some photos were not (add them with Edit): ${photoErrors.join("; ")}`);
      }
      router.push("/products");
    });
  }

  const busy = pending || busyPhotos > 0;

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <ol ref={listRef} className="grid gap-4">
        {rows.map((r, i) => (
          <li
            key={r.key}
            className={cn(
              "rounded-xl border bg-card",
              r.error && "border-destructive ring-3 ring-destructive/20",
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
              <h2 className="font-medium">
                Product {i + 1}
                {r.draft.form.name && (
                  <span className="font-normal text-muted-foreground"> · {r.draft.form.name}</span>
                )}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove product ${i + 1}`}
                disabled={pending}
                onClick={() => removeRow(r.key)}
                className="-mr-2 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="grid gap-4 p-4">
              {r.error && <p className="text-sm font-medium text-destructive">{r.error}</p>}
              <PhotoPicker
                size="sm"
                previewSrc={r.photo?.preview ?? null}
                disabled={pending}
                onBusyChange={(b) => setBusyPhotos((n) => n + (b ? 1 : -1))}
                onPicked={(p) => setPhoto(r.key, p)}
                onRemove={() => setPhoto(r.key, null)}
              />
              <ProductFields
                draft={r.draft}
                onChange={(field, value) => setField(r.key, field, value)}
                idPrefix={r.key}
                className="gap-3 lg:grid-cols-4"
              />
              <RecordPurchaseToggle
                form={r.draft.form}
                checked={r.recordPurchase}
                onChange={(checked) => update(r.key, () => ({ recordPurchase: checked }))}
                date={r.purchaseDate}
                onDateChange={(purchaseDate) => update(r.key, () => ({ purchaseDate }))}
                maxDate={today}
                idPrefix={r.key}
              />
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <Button type="button" variant="outline" className="h-11" onClick={addRow} disabled={pending}>
          <Plus /> Add another product
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" className="h-11" onClick={() => router.push("/products")} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" size="lg" className="h-11" disabled={busy}>
            {pending ? "Saving…" : rows.length === 1 ? "Save product" : `Save ${rows.length} products`}
          </Button>
        </div>
      </div>
    </form>
  );
}
