"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { productImageUrl } from "@/lib/constants";
import { todayISO } from "@/lib/format";
import { useCanEdit } from "@/components/app/role-context";
import type { Product } from "@/lib/types";
import { removeProductImage, saveProduct, uploadProductImage } from "./actions";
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
} from "./product-fields";

export function ProductDialog({
  product,
  label = "Add product",
  defaultDiscount,
}: {
  product?: Product;
  label?: string;
  /** Default supplier discount from Settings, for new products. */
  defaultDiscount?: number;
}) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const defaults = defaultDiscount !== undefined ? { discount_pct: String(defaultDiscount) } : undefined;
  const [draft, setDraft] = useState<ProductDraft>(() => newDraft(product, defaults));
  const [pending, startTransition] = useTransition();
  const isEdit = Boolean(product);
  // New products: book the opening stock as a purchase so it appears under Purchases and in reports.
  const [recordPurchase, setRecordPurchase] = useState(true);
  const [today, setToday] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");

  // Photo: a newly picked (already compressed) file, or a request to remove the saved one.
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const savedPhoto = photoRemoved ? null : productImageUrl(product?.image_path);
  const previewSrc = photo?.preview ?? savedPhoto;

  function clearPhoto() {
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto(null);
  }

  function set<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    setDraft((prev) => editDraft(prev, key, value));
  }

  function onOpenChange(next: boolean) {
    if (next) {
      setDraft(newDraft(product, defaults));
      setPhotoRemoved(false);
      setRecordPurchase(true);
      const now = todayISO();
      setToday(now);
      setPurchaseDate(now);
    }
    clearPhoto();
    setOpen(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveProduct(product?.id ?? null, toProductInput(draft.form), {
        recordPurchase: !isEdit && recordPurchase,
        purchaseDate: !isEdit && recordPurchase ? purchaseDate : undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      const productId = res.id ?? product?.id;
      let photoError: string | null = null;
      if (productId && photo) {
        const fd = new FormData();
        fd.append("file", new File([photo.blob], "photo.jpg", { type: "image/jpeg" }));
        const up = await uploadProductImage(productId, fd);
        if (!up.ok) photoError = up.error;
      } else if (productId && photoRemoved && product?.image_path) {
        const rm = await removeProductImage(productId);
        if (!rm.ok) photoError = rm.error;
      }

      if (res.warning) toast.warning(res.warning);
      if (photoError) toast.warning(`Product saved, but the photo was not: ${photoError}`);
      else if (!res.warning) toast.success(isEdit ? "Product updated" : "Product added");
      onOpenChange(false);
      router.refresh();
    });
  }

  if (!canEdit) return null;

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
              Name, part no. and a photo are enough to identify a part. Stock comes in through Purchases.
            </DialogDescription>
          </DialogHeader>

          <form id="product-form" onSubmit={onSubmit} className="grid gap-4">
            <PhotoPicker
              previewSrc={previewSrc}
              disabled={pending}
              onBusyChange={setCompressing}
              onPicked={(p) => {
                clearPhoto();
                setPhoto(p);
                setPhotoRemoved(false);
              }}
              onRemove={() => {
                clearPhoto();
                setPhotoRemoved(true);
              }}
            />

            <ProductFields draft={draft} onChange={set} isEdit={isEdit} idPrefix="pd" />

            {!isEdit && (
              <RecordPurchaseToggle
                form={draft.form}
                checked={recordPurchase}
                onChange={setRecordPurchase}
                date={purchaseDate}
                onDateChange={setPurchaseDate}
                maxDate={today}
              />
            )}

            {isEdit && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={draft.form.is_active}
                  onChange={(e) => set("is_active", e.target.checked)}
                />
                Active (uncheck to hide from new jobs and purchases)
              </label>
            )}
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="product-form" className="h-10" disabled={pending || compressing}>
              {pending ? "Saving…" : "Save product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
