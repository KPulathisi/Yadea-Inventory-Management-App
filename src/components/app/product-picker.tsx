"use client";

import { useMemo, useRef, useState } from "react";
import { Plus, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { categoryLabel } from "@/lib/constants";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProductThumb } from "./product-thumb";

export function ProductPicker({
  products,
  onPick,
  priceField,
  disableOutOfStock = false,
}: {
  products: Product[];
  onPick: (p: Product) => void;
  priceField: "selling_price" | "list_price";
  disableOutOfStock?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? products.filter((p) =>
          [p.name, p.sku].some((v) => v?.toLowerCase().includes(q)),
        )
      : products;
    return list.slice(0, 30);
  }, [products, query]);

  const show = focused || query.length > 0;

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-5 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder="Search a product to add…"
        className="h-10 pl-9"
        aria-label="Search product to add"
      />
      {show && (
        <ul className="absolute inset-x-0 top-11 z-20 max-h-72 overflow-y-auto rounded-lg border bg-popover shadow-lg">
          {matches.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">No matching products</li>
          )}
          {matches.map((p) => {
            const disabled = disableOutOfStock && p.quantity <= 0;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onPick(p);
                    setQuery("");
                    inputRef.current?.blur();
                    setFocused(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted",
                    disabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <ProductThumb product={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {categoryLabel(p.category)}
                      {p.sku && ` · ${p.sku}`} · {p.quantity > 0 ? `${p.quantity} in stock` : "out of stock"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums">
                    {money(p[priceField])}
                    <Plus className="size-4 text-primary" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
