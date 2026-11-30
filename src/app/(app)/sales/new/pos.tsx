"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Bike,
  ChevronDown,
  ChevronUp,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Field } from "@/components/app/ui-bits";
import { CATEGORIES, PAYMENT_METHODS, productImageUrl, type Category, type PaymentMethod } from "@/lib/constants";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { createSale } from "../actions";

type Line = {
  key: string;
  product: Product;
  quantity: number;
  unit_price: string;
  chassis_no: string;
  motor_no: string;
};

type DiscountMode = "rs" | "pct";

const FALLBACK_ICON = { bike: Bike, spare_part: Wrench, accessory: Package } as const;
const PAYMENT_SHORT: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank",
  cheque: "Cheque",
  other: "Other",
};

const r2 = (n: number) => Math.round(n * 100) / 100;
let seq = 0;

export function Pos({ products, today }: { products: Product[]; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Product browsing
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const searchRef = useRef<HTMLInputElement>(null);

  // Current sale
  const [lines, setLines] = useState<Line[]>([]);
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("rs");
  const [discountInput, setDiscountInput] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [saleDate, setSaleDate] = useState(today);
  const [note, setNote] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false); // phone/tablet cart sheet

  // On a computer, put the cursor in the search box (also catches barcode scanners).
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) searchRef.current?.focus();
  }, []);

  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    lines.forEach((l) => m.set(l.product.id, (m.get(l.product.id) ?? 0) + l.quantity));
    return m;
  }, [lines]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter(
      (p) =>
        (category === "all" || p.category === category) &&
        (!q || [p.name, p.sku, p.model, p.color].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [products, query, category]);

  function addProduct(p: Product) {
    if ((inCart.get(p.id) ?? 0) >= p.quantity) {
      toast.error(p.quantity <= 0 ? `${p.name} is out of stock` : `Only ${p.quantity} of ${p.name} in stock`);
      return;
    }
    if (p.category === "bike") setDetailsOpen(true); // bikes need the customer's name
    setLines((prev) => {
      // Bikes get one line per unit (each has its own chassis/motor no.)
      const existing = p.category !== "bike" && prev.find((l) => l.product.id === p.id);
      if (existing) {
        return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        { key: `l${++seq}`, product: p, quantity: 1, unit_price: String(p.selling_price), chassis_no: "", motor_no: "" },
      ];
    });
  }

  /** Enter in the search box: add the product whose SKU matches (barcode scan) or the only match. */
  function onSearchEnter() {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const bySku = products.find((p) => p.sku?.toLowerCase() === q);
    const pick = bySku ?? (visible.length === 1 ? visible[0] : null);
    if (pick) {
      addProduct(pick);
      setQuery("");
    } else {
      toast.error(visible.length === 0 ? "No product matches" : "Several products match. Tap one.");
    }
  }

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function changeQty(line: Line, delta: number) {
    const next = line.quantity + delta;
    if (next < 1) {
      setLines((prev) => prev.filter((l) => l.key !== line.key));
      return;
    }
    if (delta > 0 && (inCart.get(line.product.id) ?? 0) >= line.product.quantity) {
      toast.error(`Only ${line.product.quantity} in stock`);
      return;
    }
    update(line.key, { quantity: next });
  }

  function resetSale() {
    setLines([]);
    setPayment("cash");
    setDiscountMode("rs");
    setDiscountInput("");
    setCashReceived("");
    setCustomerName("");
    setCustomerPhone("");
    setSaleDate(today);
    setNote("");
    setDetailsOpen(false);
  }

  // Totals
  const itemCount = lines.reduce((n, l) => n + l.quantity, 0);
  const subtotal = r2(lines.reduce((n, l) => n + l.quantity * (Number(l.unit_price) || 0), 0));
  const discountValue = Number(discountInput) || 0;
  const discount = r2(discountMode === "pct" ? (subtotal * discountValue) / 100 : discountValue);
  const discountError =
    discountValue < 0
      ? "Discount cannot be negative"
      : discountMode === "pct" && discountValue > 100
        ? "Discount cannot be more than 100%"
        : discount > subtotal
          ? "Discount is more than the bill"
          : null;
  const total = r2(subtotal - (discountError ? 0 : discount));
  const received = Number(cashReceived) || 0;
  const change = r2(received - total);
  const badPrice = lines.some((l) => l.unit_price.trim() === "" || Number(l.unit_price) < 0);

  function charge() {
    if (lines.length === 0) return toast.error("Add at least one product");
    if (badPrice) return toast.error("Check the item prices");
    if (discountError) return toast.error(discountError);
    startTransition(async () => {
      const res = await createSale({
        sale_date: saleDate,
        customer_name: customerName,
        customer_phone: customerPhone,
        payment_method: payment,
        note,
        discount,
        items: lines.map((l) => ({
          product_id: l.product.id,
          quantity: l.quantity,
          unit_price: l.unit_price,
          chassis_no: l.chassis_no,
          motor_no: l.motor_no,
        })),
      });
      if (res.ok) {
        toast.success(`Sale saved · ${money(total)}`, {
          action: { label: "View sales", onClick: () => router.push("/sales") },
        });
        resetSale();
        setCartOpen(false);
        router.refresh(); // fresh stock counts for the next customer
      } else {
        toast.error(res.error);
      }
    });
  }

  const renderCart = (onClose?: () => void) => (
    <Cart
      onClose={onClose}
      lines={lines}
      itemCount={itemCount}
      onClear={() => setLines([])}
      onQty={changeQty}
      onUpdate={update}
      onRemove={(key) => setLines((prev) => prev.filter((l) => l.key !== key))}
      subtotal={subtotal}
      discountMode={discountMode}
      setDiscountMode={setDiscountMode}
      discountInput={discountInput}
      setDiscountInput={setDiscountInput}
      discount={discount}
      discountError={discountError}
      total={total}
      payment={payment}
      setPayment={setPayment}
      cashReceived={cashReceived}
      setCashReceived={setCashReceived}
      change={change}
      detailsOpen={detailsOpen}
      setDetailsOpen={setDetailsOpen}
      customerName={customerName}
      setCustomerName={setCustomerName}
      customerPhone={customerPhone}
      setCustomerPhone={setCustomerPhone}
      saleDate={saleDate}
      setSaleDate={setSaleDate}
      note={note}
      setNote={setNote}
      hasBike={lines.some((l) => l.product.category === "bike")}
      pending={pending}
      onCharge={charge}
    />
  );

  return (
    <>
      <div className="lg:grid lg:h-[calc(100dvh-6rem)] lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        {/* Products */}
        <section className="flex min-h-0 flex-col gap-3" aria-label="Products">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">New sale</h1>
            <span className="text-xs text-muted-foreground">Tap a product to add it</span>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSearchEnter();
                }
              }}
              placeholder="Search name, SKU or model… (or scan a barcode)"
              aria-label="Search products"
              className="h-11 pr-9 pl-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" role="group" aria-label="Category">
            {[{ value: "all" as const, label: "All" }, ...CATEGORIES].map((c) => {
              const count =
                c.value === "all" ? products.length : products.filter((p) => p.category === c.value).length;
              const active = category === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(c.value)}
                  className={cn(
                    "h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                  )}
                >
                  {c.label} <span className={cn("ml-1 text-xs", active ? "opacity-80" : "text-muted-foreground")}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 pb-24 lg:overflow-y-auto lg:pr-1 lg:pb-2">
            {visible.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 py-12 text-center">
                <Search className="mb-3 size-8 text-muted-foreground" />
                <p className="font-medium">No products found</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {products.length === 0 ? "Add products first under Products & stock." : "Try another name or category."}
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3 xl:grid-cols-4">
                {visible.map((p) => (
                  <li key={p.id}>
                    <ProductTile product={p} count={inCart.get(p.id) ?? 0} onAdd={() => addProduct(p)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Cart, always visible on a computer */}
        <aside className="hidden min-h-0 flex-col overflow-hidden rounded-xl border bg-card lg:flex" aria-label="Current sale">
          {renderCart()}
        </aside>
      </div>

      {/* Phone / tablet: cart bar above the bottom tabs, opens the cart sheet */}
      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem_+_env(safe-area-inset-bottom))] z-30 px-3 pb-2 md:bottom-[calc(1rem_+_env(safe-area-inset-bottom))] md:pl-[16rem] lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex h-14 w-full items-center justify-between gap-3 rounded-xl bg-primary px-4 text-primary-foreground shadow-lg active:translate-y-px"
          >
            <span className="flex items-center gap-2 font-medium">
              <span className="relative">
                <ShoppingCart className="size-5" />
                <span className="absolute -top-2 -right-2.5 grid min-w-5 place-items-center rounded-full bg-white px-1 text-[11px] font-semibold text-primary tabular-nums">
                  {itemCount}
                </span>
              </span>
              <span className="ml-2">View cart</span>
            </span>
            <span className="flex items-center gap-1 text-lg font-semibold tabular-nums">
              {money(total)} <ChevronUp className="size-5" />
            </span>
          </button>
        </div>
      )}

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[92dvh] lg:hidden" showCloseButton={false}>
          <SheetTitle className="sr-only">Current sale</SheetTitle>
          {renderCart(() => setCartOpen(false))}
        </SheetContent>
      </Sheet>
    </>
  );
}

function ProductTile({ product: p, count, onAdd }: { product: Product; count: number; onAdd: () => void }) {
  const src = productImageUrl(p.image_path);
  const Icon = FALLBACK_ICON[p.category] ?? Package;
  const out = p.quantity <= 0;
  const left = p.quantity - count;
  const low = !out && p.quantity <= p.reorder_level;

  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={out}
      className={cn(
        "group relative flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition",
        "hover:border-primary hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.98]",
        count > 0 && "border-primary ring-1 ring-primary",
        out && "cursor-not-allowed opacity-50",
      )}
    >
      <span className="flex aspect-[3/2] w-full items-center justify-center overflow-hidden bg-muted text-muted-foreground">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <Icon className="size-10 opacity-60" aria-hidden />
        )}
      </span>
      <span className="flex flex-1 flex-col gap-0.5 p-2.5">
        <span className="line-clamp-2 text-sm leading-snug font-medium">{p.name}</span>
        {p.sku && <span className="truncate text-xs text-muted-foreground">{p.sku}</span>}
        <span className="mt-auto grid pt-1">
          <span className="truncate font-semibold tabular-nums">{money(p.selling_price)}</span>
          <span
            className={cn(
              "text-xs tabular-nums",
              out || left <= 0 ? "font-medium text-rose-600" : low ? "font-medium text-amber-600" : "text-muted-foreground",
            )}
          >
            {out ? "Out of stock" : left <= 0 ? "All in cart" : `${left} left`}
          </span>
        </span>
      </span>
      {count > 0 && (
        <span className="absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-primary px-1.5 text-sm font-semibold text-primary-foreground shadow tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
}

type CartProps = {
  lines: Line[];
  itemCount: number;
  onClear: () => void;
  onQty: (line: Line, delta: number) => void;
  onUpdate: (key: string, patch: Partial<Line>) => void;
  onRemove: (key: string) => void;
  subtotal: number;
  discountMode: DiscountMode;
  setDiscountMode: (m: DiscountMode) => void;
  discountInput: string;
  setDiscountInput: (v: string) => void;
  discount: number;
  discountError: string | null;
  total: number;
  payment: PaymentMethod;
  setPayment: (p: PaymentMethod) => void;
  cashReceived: string;
  setCashReceived: (v: string) => void;
  change: number;
  detailsOpen: boolean;
  setDetailsOpen: (v: boolean) => void;
  customerName: string;
  setCustomerName: (v: string) => void;
  customerPhone: string;
  setCustomerPhone: (v: string) => void;
  saleDate: string;
  setSaleDate: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  hasBike: boolean;
  pending: boolean;
  onCharge: () => void;
  /** Phone sheet only: closes it. */
  onClose?: () => void;
};

/** The bill: items, discount, payment and the Charge button. Rendered in the side panel or the phone sheet. */
function Cart(props: CartProps) {
  const { lines, itemCount, total, pending } = props;
  const id = useId(); // unique ids: this component is rendered twice (side panel + phone sheet)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        {props.onClose && (
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close cart"
            className="-ml-2 grid size-9 shrink-0 place-items-center rounded-md hover:bg-muted"
          >
            <ChevronDown className="size-5" />
          </button>
        )}
        <h2 className="mr-auto font-semibold">
          Current sale{" "}
          {itemCount > 0 && (
            <span className="font-normal text-muted-foreground">
              · {itemCount} item{itemCount === 1 ? "" : "s"}
            </span>
          )}
        </h2>
        {lines.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={props.onClear} className="text-muted-foreground">
            <Trash2 /> Clear
          </Button>
        )}
      </div>

      {/* Items */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
            <ShoppingCart className="size-8" />
            <p className="text-sm">No items yet. Tap a product to add it.</p>
          </div>
        ) : (
          <>
            <ul className="divide-y border-b">
              {lines.map((l) => (
                <CartLine key={l.key} line={l} idPrefix={id} {...props} />
              ))}
            </ul>
            <div className="p-4">
              <div className="rounded-lg border bg-card">
                <button
                  type="button"
                  onClick={() => props.setDetailsOpen(!props.detailsOpen)}
                  aria-expanded={props.detailsOpen}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <span className="min-w-0 truncate text-left">
                    <span className="font-medium">Customer, date & note</span>
                    {!props.detailsOpen && (props.customerName || props.customerPhone) && (
                      <span className="text-muted-foreground"> · {props.customerName || props.customerPhone}</span>
                    )}
                  </span>
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", props.detailsOpen && "rotate-180")} />
                </button>
                {props.detailsOpen && (
                  <div className="grid grid-cols-2 gap-3 border-t p-3">
                    <Field label={props.hasBike ? "Customer name" : "Customer name (optional)"} htmlFor={`${id}-name`} className="col-span-2 sm:col-span-1">
                      <Input id={`${id}-name`} value={props.customerName} onChange={(e) => props.setCustomerName(e.target.value)} className="h-10" />
                    </Field>
                    <Field label="Phone" htmlFor={`${id}-phone`} className="col-span-2 sm:col-span-1">
                      <Input
                        id={`${id}-phone`}
                        type="tel"
                        inputMode="tel"
                        value={props.customerPhone}
                        onChange={(e) => props.setCustomerPhone(e.target.value)}
                        className="h-10"
                      />
                    </Field>
                    <Field label="Date" htmlFor={`${id}-date`} className="col-span-2 sm:col-span-1">
                      <Input
                        id={`${id}-date`}
                        type="date"
                        required
                        value={props.saleDate}
                        onChange={(e) => props.setSaleDate(e.target.value)}
                        className="h-10"
                      />
                    </Field>
                    <Field label="Note" htmlFor={`${id}-note`} className="col-span-2">
                      <Textarea id={`${id}-note`} rows={2} value={props.note} onChange={(e) => props.setNote(e.target.value)} />
                    </Field>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Checkout */}
      <div className="grid gap-3 border-t bg-muted/30 p-4" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <div className="grid gap-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="tabular-nums">{money(props.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={`${id}-disc`} className="text-muted-foreground">
              Discount
            </label>
            <div className="flex items-center gap-1.5">
              <div className="flex h-9 overflow-hidden rounded-lg border bg-card text-xs font-medium" role="group" aria-label="Discount type">
                {(["rs", "pct"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={props.discountMode === m}
                    onClick={() => props.setDiscountMode(m)}
                    className={cn("w-10", props.discountMode === m ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
                  >
                    {m === "rs" ? "Rs." : "%"}
                  </button>
                ))}
              </div>
              <Input
                id={`${id}-disc`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0"
                value={props.discountInput}
                onChange={(e) => props.setDiscountInput(e.target.value)}
                aria-invalid={props.discountError ? true : undefined}
                className="h-9 w-28 text-right tabular-nums"
              />
            </div>
          </div>
          {props.discountError ? (
            <p className="text-right text-xs text-rose-600">{props.discountError}</p>
          ) : (
            props.discountMode === "pct" && props.discount > 0 && (
              <p className="text-right text-xs text-emerald-700 tabular-nums">− {money(props.discount)}</p>
            )
          )}
          <div className="mt-1 flex items-baseline justify-between border-t pt-2">
            <span className="text-base font-semibold">Total</span>
            <span className="text-2xl font-bold tabular-nums">{money(total)}</span>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Payment method">
          {PAYMENT_METHODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={props.payment === p.value}
              title={p.label}
              onClick={() => props.setPayment(p.value)}
              className={cn(
                "h-10 rounded-lg border text-xs font-medium transition-colors sm:text-sm",
                props.payment === p.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
              )}
            >
              {PAYMENT_SHORT[p.value]}
            </button>
          ))}
        </div>

        {props.payment === "cash" && lines.length > 0 && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <label htmlFor={`${id}-cash`} className="text-muted-foreground">
              Cash received
            </label>
            <div className="flex items-center gap-2">
              {props.cashReceived !== "" && (
                <span className={cn("text-xs font-medium tabular-nums", props.change < 0 ? "text-rose-600" : "text-emerald-700")}>
                  {props.change < 0 ? `Short ${money(-props.change)}` : `Change ${money(props.change)}`}
                </span>
              )}
              <Input
                id={`${id}-cash`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="Optional"
                value={props.cashReceived}
                onChange={(e) => props.setCashReceived(e.target.value)}
                className="h-9 w-28 text-right tabular-nums"
              />
            </div>
          </div>
        )}

        <Button
          type="button"
          size="lg"
          onClick={props.onCharge}
          disabled={pending || lines.length === 0}
          className="h-14 text-base font-semibold"
        >
          {pending ? "Saving…" : lines.length === 0 ? "Add items to charge" : `Charge ${money(total)}`}
        </Button>
      </div>
    </div>
  );
}

function CartLine({
  line: l,
  idPrefix,
  onQty,
  onUpdate,
  onRemove,
}: { line: Line; idPrefix: string } & Pick<CartProps, "onQty" | "onUpdate" | "onRemove">) {
  const isBike = l.product.category === "bike";
  const price = Number(l.unit_price) || 0;
  const priceChanged = l.unit_price.trim() !== "" && price !== Number(l.product.selling_price);
  const pid = `${idPrefix}-${l.key}`;

  return (
    <li className="grid gap-2 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm leading-snug font-medium">{l.product.name}</p>
        <button
          type="button"
          aria-label={`Remove ${l.product.name}`}
          onClick={() => onRemove(l.key)}
          className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        {isBike ? (
          <span className="text-xs text-muted-foreground">1 unit</span>
        ) : (
          <div className="flex h-9 items-center rounded-lg border bg-card">
            <button
              type="button"
              aria-label={l.quantity === 1 ? `Remove ${l.product.name}` : "One less"}
              onClick={() => onQty(l, -1)}
              className="grid h-full w-9 place-items-center rounded-l-lg hover:bg-muted"
            >
              {l.quantity === 1 ? <Trash2 className="size-3.5" /> : <Minus className="size-4" />}
            </button>
            <span className="w-8 text-center text-sm font-medium tabular-nums">{l.quantity}</span>
            <button
              type="button"
              aria-label="One more"
              onClick={() => onQty(l, 1)}
              className="grid h-full w-9 place-items-center rounded-r-lg hover:bg-muted"
            >
              <Plus className="size-4" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">×</span>
          <label htmlFor={`${pid}-price`} className="sr-only">
            Unit price for {l.product.name}
          </label>
          <Input
            id={`${pid}-price`}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={l.unit_price}
            onChange={(e) => onUpdate(l.key, { unit_price: e.target.value })}
            onBlur={() => {
              if (l.unit_price.trim() === "") onUpdate(l.key, { unit_price: String(l.product.selling_price) });
            }}
            className={cn("h-9 w-28 text-right tabular-nums", priceChanged && "border-amber-500")}
          />
        </div>
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">
          {priceChanged ? `Usual price ${money(l.product.selling_price)}` : `${l.product.quantity} in stock`}
        </span>
        <span className="text-sm font-semibold tabular-nums">{money(l.quantity * price)}</span>
      </div>

      {isBike && (
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <label htmlFor={`${pid}-ch`} className="text-xs text-muted-foreground">
              Chassis no.
            </label>
            <Input
              id={`${pid}-ch`}
              value={l.chassis_no}
              onChange={(e) => onUpdate(l.key, { chassis_no: e.target.value })}
              className="h-9 uppercase"
            />
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${pid}-mo`} className="text-xs text-muted-foreground">
              Motor no.
            </label>
            <Input
              id={`${pid}-mo`}
              value={l.motor_no}
              onChange={(e) => onUpdate(l.key, { motor_no: e.target.value })}
              className="h-9 uppercase"
            />
          </div>
        </div>
      )}
    </li>
  );
}
