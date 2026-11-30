"use client";

import { useMemo, useState } from "react";
import { Package, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, NativeSelect } from "@/components/app/ui-bits";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { ProductPhotoButton } from "@/components/app/product-thumb";
import { CATEGORIES, categoryLabel } from "@/lib/constants";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { deleteProduct } from "./actions";
import { ProductDialog } from "./product-dialog";

function StockBadge({ p }: { p: Product }) {
  if (p.quantity === 0) return <Badge variant="destructive">Out of stock</Badge>;
  if (p.quantity <= p.reorder_level) return <Badge variant="secondary" className="bg-amber-100 text-amber-800">{p.quantity} · low</Badge>;
  return <Badge variant="secondary">{p.quantity} in stock</Badge>;
}

export function ProductsTable({
  products,
  initialLowOnly,
}: {
  products: Product[];
  initialLowOnly: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [stock, setStock] = useState(initialLowOnly ? "low" : "all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== "all" && p.category !== category) return false;
      if (stock === "low" && p.quantity > p.reorder_level) return false;
      if (stock === "inactive" && p.is_active) return false;
      if (stock !== "inactive" && !p.is_active) return false;
      if (!q) return true;
      return [p.name, p.sku, p.model, p.color].some((v) => v?.toLowerCase().includes(q));
    });
  }, [products, query, category, stock]);

  const totalUnits = filtered.reduce((n, p) => n + p.quantity, 0);
  const totalValue = filtered.reduce((n, p) => n + p.quantity * Number(p.cost_price), 0);

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search name, SKU, model…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-10 pl-9"
            aria-label="Search products"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="all">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={stock} onChange={(e) => setStock(e.target.value)} aria-label="Stock filter">
            <option value="all">All stock</option>
            <option value="low">Low / out</option>
            <option value="inactive">Inactive</option>
          </NativeSelect>
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        {filtered.length} product(s) · {totalUnits} unit(s) · stock value {money(totalValue)}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title={products.length === 0 ? "No products yet" : "No products match"}
          description={
            products.length === 0 ? "Add your bikes, spare parts and accessories to start tracking stock." : undefined
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <ul className="grid gap-2 md:hidden">
            {filtered.map((p) => (
              <li key={p.id} className="rounded-xl border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <ProductPhotoButton product={p} className="size-14" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {categoryLabel(p.category)}
                      {p.sku && ` · ${p.sku}`}
                      {p.model && ` · ${p.model}`}
                      {p.color && ` · ${p.color}`}
                    </p>
                  </div>
                  <div className="-mt-1 -mr-1 flex shrink-0">
                    <ProductDialog product={p} />
                    <ConfirmDelete
                      title={`Delete ${p.name}?`}
                      description="This cannot be undone. Products with sales or purchases cannot be deleted. Mark them inactive instead."
                      action={() => deleteProduct(p.id)}
                    />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <StockBadge p={p} />
                  <span className="tabular-nums">
                    <span className="text-muted-foreground">Buy </span>
                    {money(p.cost_price)}
                    <span className="text-muted-foreground"> · Sell </span>
                    <span className="font-semibold">{money(p.selling_price)}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden rounded-xl border bg-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">MRP</TableHead>
                  <TableHead className="text-right">Buy disc.</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Selling</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => (
                  <TableRow key={p.id} className={cn(!p.is_active && "opacity-60")}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <ProductPhotoButton product={p} />
                        <div className="min-w-0">
                          <p className="font-medium">{p.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {[p.sku, p.model, p.color].filter(Boolean).join(" · ") || "-"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{categoryLabel(p.category)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.list_price)}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(p.discount_pct)}%</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.cost_price)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{money(p.selling_price)}</TableCell>
                    <TableCell className="text-right">
                      <StockBadge p={p} />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <ProductDialog product={p} />
                        <ConfirmDelete
                          title={`Delete ${p.name}?`}
                          description="This cannot be undone. Products with sales or purchases cannot be deleted. Mark them inactive instead."
                          action={() => deleteProduct(p.id)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
