"use client";

import { useState } from "react";
import { Bike, Package, Wrench } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { productImageUrl } from "@/lib/constants";
import { cn } from "@/lib/utils";

const FALLBACK_ICON = { bike: Bike, spare_part: Wrench, accessory: Package } as const;

type ThumbProduct = { name: string; category: string; image_path: string | null };

/** Small square photo (or a category icon when there is no photo). */
export function ProductThumb({ product, className }: { product: ThumbProduct; className?: string }) {
  const src = productImageUrl(product.image_path);
  const Icon = FALLBACK_ICON[product.category as keyof typeof FALLBACK_ICON] ?? Package;
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground",
        className,
      )}
    >
      {src ? (
        // Plain <img>: photos come from our own signed-in route, which next/image can't fetch.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <Icon className="size-1/2" aria-hidden />
      )}
    </span>
  );
}

/** Thumbnail that opens the full photo when tapped (falls back to a plain thumb). */
export function ProductPhotoButton({ product, className }: { product: ThumbProduct; className?: string }) {
  const [open, setOpen] = useState(false);
  const src = productImageUrl(product.image_path);
  if (!src) return <ProductThumb product={product} className={className} />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View photo of ${product.name}`}
        className="shrink-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <ProductThumb product={product} className={className} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="p-2 sm:max-w-2xl">
          <DialogTitle className="px-2 pt-1 pr-10 text-base">{product.name}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={product.name} className="max-h-[75dvh] w-full rounded-lg object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}
