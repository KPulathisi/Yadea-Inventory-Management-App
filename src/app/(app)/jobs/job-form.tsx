"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Minus, Plus, Save, ShieldCheck, Trash2, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect, SectionCard } from "@/components/app/ui-bits";
import { ProductPicker } from "@/components/app/product-picker";
import { ProductThumb } from "@/components/app/product-thumb";
import type { ServiceCode } from "@/lib/constants";
import { money } from "@/lib/format";
import type { Job, Product, ShopSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { saveJob } from "./actions";
import { initialPayment, PaymentInput, paymentError, paymentPayload, type PaymentState } from "./payment-input";

type Line = {
  key: string;
  product: Product;
  quantity: number;
  /** Price the customer pays per unit when not under warranty. */
  unit_price: string;
  is_warranty: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
let seq = 0;

export function JobForm({
  job,
  products,
  settings,
  today,
}: {
  /** An open job to edit; omitted for a new job. */
  job?: Job;
  /** Every product (inactive ones are only used to show parts already on the job). */
  products: Product[];
  settings: ShopSettings;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"save" | "complete" | null>(null);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const pickable = useMemo(() => products.filter((p) => p.is_active), [products]);

  // Vehicle & customer
  const [jobDate, setJobDate] = useState(job?.job_date ?? today);
  const [vehicleNo, setVehicleNo] = useState(job?.vehicle_no ?? "");
  const [bikeModel, setBikeModel] = useState(job?.bike_model ?? "");
  const [mileage, setMileage] = useState(job?.mileage != null ? String(job.mileage) : "");
  const [customerName, setCustomerName] = useState(job?.customer_name ?? "");
  const [customerPhone, setCustomerPhone] = useState(job?.customer_phone ?? "");

  // Work
  const [serviceCode, setServiceCode] = useState<ServiceCode | "">(job?.service_code ?? "");
  const [repairDescription, setRepairDescription] = useState(job?.repair_description ?? "");
  const [repairFee, setRepairFee] = useState(job && Number(job.repair_fee) > 0 ? String(job.repair_fee) : "");
  const [lines, setLines] = useState<Line[]>(() =>
    (job?.job_parts ?? []).flatMap((p) => {
      const product = byId.get(p.product_id);
      if (!product) return [];
      return [
        {
          key: p.id, // stable on server and client (no hydration mismatch)
          product,
          quantity: p.quantity,
          unit_price: String(p.is_warranty ? product.selling_price : p.unit_price),
          is_warranty: p.is_warranty,
        },
      ];
    }),
  );

  // Money
  const [discountInput, setDiscountInput] = useState(job && Number(job.discount) > 0 ? String(job.discount) : "");
  const [advanceInput, setAdvanceInput] = useState(job && Number(job.advance) > 0 ? String(job.advance) : "");
  const [advancePay, setAdvancePay] = useState<PaymentState>(() =>
    initialPayment(job?.advance_method ?? null, job?.advance_split ?? null),
  );
  const [advanceDate, setAdvanceDate] = useState(job?.advance_date ?? today);
  const [balancePay, setBalancePay] = useState<PaymentState>(() =>
    initialPayment(job?.payment_method ?? null, job?.payment_split ?? null),
  );
  const [completedDate, setCompletedDate] = useState(today);
  const [note, setNote] = useState(job?.note ?? "");

  const modelOptions = useMemo(() => {
    const names = settings.bikeModels.map((m) => m.name);
    if (bikeModel && !names.some((n) => n.toLowerCase() === bikeModel.toLowerCase())) names.unshift(bikeModel);
    return names;
  }, [settings.bikeModels, bikeModel]);

  function addProduct(p: Product) {
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === p.id && !l.is_warranty);
      if (existing) return prev.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
      return [
        ...prev,
        { key: `l${++seq}`, product: p, quantity: 1, unit_price: String(p.selling_price), is_warranty: false },
      ];
    });
  }

  function update(key: string, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function changeQty(line: Line, delta: number) {
    const next = line.quantity + delta;
    if (next < 1) setLines((prev) => prev.filter((l) => l.key !== line.key));
    else update(line.key, { quantity: next });
  }

  // Totals
  const service = settings.services.find((s) => s.code === serviceCode);
  const serviceFee = Number(service?.price ?? 0);
  const repair = Number(repairFee) || 0;
  const partsTotal = r2(lines.reduce((n, l) => n + (l.is_warranty ? 0 : l.quantity * (Number(l.unit_price) || 0)), 0));
  const warrantyCost = r2(lines.reduce((n, l) => n + (l.is_warranty ? l.quantity * Number(l.product.cost_price) : 0), 0));
  const subtotal = r2(serviceFee + repair + partsTotal);
  const discount = r2(Number(discountInput) || 0);
  const total = r2(subtotal - discount);
  const advance = r2(Number(advanceInput) || 0);
  const balance = r2(total - advance);

  // Parts that are short right now (same part on two lines counts once).
  const shortages = useMemo(() => {
    const need = new Map<string, { name: string; need: number; have: number }>();
    for (const l of lines) {
      const cur = need.get(l.product.id) ?? { name: l.product.name, need: 0, have: l.product.quantity };
      cur.need += l.quantity;
      need.set(l.product.id, cur);
    }
    return [...need.values()].filter((s) => s.need > s.have);
  }, [lines]);

  const errors = {
    repair: repair < 0 ? "Repair fee cannot be negative" : null,
    discount: discount < 0 ? "Discount cannot be negative" : discount > subtotal ? "Discount is more than the bill" : null,
    advance: advance < 0 ? "Advance cannot be negative" : null,
    advanceDate:
      advance > 0 && !advanceDate
        ? "Pick the date the advance was taken"
        : advance > 0 && advanceDate > today
          ? "The advance date cannot be in the future"
          : null,
    advancePay: advance > 0 ? paymentError(advancePay, "advance", advance) : null,
    balancePay: paymentError(balancePay, "payment"),
    price: lines.some((l) => !l.is_warranty && (l.unit_price.trim() === "" || Number(l.unit_price) < 0))
      ? "Check the part prices"
      : null,
  };
  const firstError = Object.values(errors).find(Boolean) ?? null;
  const empty = !serviceCode && !repairDescription.trim() && repair === 0 && lines.length === 0;
  /** Saved with only an advance: the work and the bill are added later. */
  const advanceOnly = empty && advance > 0;
  const needContact = advanceOnly && (!customerName.trim() || !customerPhone.trim());

  function submit(complete: boolean) {
    if (empty && (complete || advance <= 0)) {
      return toast.error(
        complete ? "Add a service, a repair or a part before completing" : "Add a service, a repair, a part or an advance",
      );
    }
    if (needContact) return toast.error("Enter the customer name and phone number for an advance-only job");
    if (firstError) return toast.error(firstError);
    if (complete && shortages.length > 0) {
      return toast.error("Some parts are out of stock. Save the job as open and complete it when they arrive.");
    }
    if (complete && advance > total) return toast.error("The advance is more than the bill");
    if (complete && balance > 0) {
      const err = paymentError(balancePay, "payment", balance);
      if (err) return toast.error(err);
    }
    const adv = paymentPayload(advancePay);
    const bal = paymentPayload(balancePay);

    startTransition(async () => {
      setBusy(complete ? "complete" : "save");
      const res = await saveJob(
        {
          id: job?.id,
          job_date: jobDate,
          completed_date: completedDate,
          customer_name: customerName,
          customer_phone: customerPhone,
          vehicle_no: vehicleNo,
          bike_model: bikeModel,
          mileage,
          service_code: serviceCode,
          repair_description: repairDescription,
          repair_fee: repair,
          discount,
          advance,
          advance_method: adv.method,
          advance_split: advance > 0 ? adv.split : undefined,
          advance_date: advance > 0 ? advanceDate : undefined,
          payment_method: bal.method,
          payment_split: balance > 0 ? bal.split : undefined,
          note,
          parts: lines.map((l) => ({
            product_id: l.product.id,
            quantity: l.quantity,
            unit_price: l.is_warranty ? 0 : Number(l.unit_price) || 0,
            is_warranty: l.is_warranty,
          })),
        },
        complete,
      );
      setBusy(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (complete) {
        toast.success(balance > 0 ? `Job completed · collect ${money(balance)}` : "Job completed");
        router.push(`/jobs/${res.id}`);
      } else {
        toast.success(
          advanceOnly
            ? "Advance saved. Add the work and complete the job when you know the bill."
            : job
              ? "Job updated"
              : "Job saved. Complete it when the work is done.",
        );
        router.push("/jobs");
      }
    });
  }

  return (
    <div className="grid gap-4 pb-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="grid min-w-0 gap-4">
        {/* Vehicle & customer */}
        <SectionCard title="Vehicle & customer">
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
            <Field label="Vehicle no." htmlFor="vehicle" className="col-span-2 sm:col-span-1">
              <Input
                id="vehicle"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder="e.g. BKT-4521"
                autoCapitalize="characters"
                className="h-10 uppercase"
              />
            </Field>
            <Field
              label="Model"
              htmlFor="model"
              className="col-span-2 sm:col-span-1"
              hint={
                settings.bikeModels.length === 0 ? (
                  <Link href="/settings" className="text-primary hover:underline">
                    Add models in Settings
                  </Link>
                ) : undefined
              }
            >
              <NativeSelect id="model" value={bikeModel} onChange={(e) => setBikeModel(e.target.value)}>
                <option value="">Not set</option>
                {modelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Mileage (km)" htmlFor="mileage" className="col-span-2 sm:col-span-1">
              <Input
                id="mileage"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
                className="h-10"
              />
            </Field>
            <Field
              label={advanceOnly ? "Customer name (needed)" : "Customer name"}
              htmlFor="cname"
              className="col-span-2 sm:col-span-1"
            >
              <Input
                id="cname"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                aria-invalid={advanceOnly && !customerName.trim() ? true : undefined}
                className="h-10"
              />
            </Field>
            <Field label={advanceOnly ? "Phone (needed)" : "Phone"} htmlFor="cphone" className="col-span-2 sm:col-span-1">
              <Input
                id="cphone"
                type="tel"
                inputMode="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                aria-invalid={advanceOnly && !customerPhone.trim() ? true : undefined}
                className="h-10"
              />
            </Field>
            <Field label="Job date" htmlFor="jdate" className="col-span-2 sm:col-span-1">
              <Input id="jdate" type="date" required value={jobDate} onChange={(e) => setJobDate(e.target.value)} className="h-10" />
            </Field>
          </div>
        </SectionCard>

        {/* Service */}
        <SectionCard
          title="Service"
          actions={
            <Link href="/settings" className="text-xs text-muted-foreground hover:text-primary">
              Prices in Settings
            </Link>
          }
        >
          <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4" role="radiogroup" aria-label="Service">
            {[{ code: "" as const, name: "No service", price: null as number | null }, ...settings.services].map((s) => {
              const active = serviceCode === s.code;
              return (
                <button
                  key={s.code || "none"}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setServiceCode(s.code)}
                  className={cn(
                    "flex min-h-16 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors",
                    active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
                  )}
                >
                  <span className="text-sm font-medium">{s.name}</span>
                  {s.price !== null && (
                    <span className={cn("text-xs tabular-nums", active ? "opacity-90" : "text-muted-foreground")}>
                      {Number(s.price) === 0 ? "Free" : money(s.price)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </SectionCard>

        {/* Repair */}
        <SectionCard title="Repair">
          <div className="grid gap-3 p-4 sm:grid-cols-[1fr_12rem]">
            <Field label="What was repaired" htmlFor="rdesc">
              <Textarea
                id="rdesc"
                rows={2}
                value={repairDescription}
                onChange={(e) => setRepairDescription(e.target.value)}
                placeholder="e.g. Brake adjustment, wiring fix"
              />
            </Field>
            <Field label="Repair fee (Rs.)" htmlFor="rfee" hint="Labour only. Parts are added below.">
              <Input
                id="rfee"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0"
                value={repairFee}
                onChange={(e) => setRepairFee(e.target.value)}
                aria-invalid={errors.repair ? true : undefined}
                className="h-10 text-right tabular-nums"
              />
            </Field>
          </div>
        </SectionCard>

        {/* Parts */}
        <SectionCard title="New parts" className="overflow-visible">
          <div className="grid gap-3 p-4">
            <ProductPicker products={pickable} onPick={addProduct} priceField="selling_price" />
            {lines.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No parts. Search above to add parts fitted on this job. Out-of-stock parts can be added and ordered.
              </p>
            ) : (
              <ul className="grid gap-2">
                {lines.map((l) => (
                  <PartLine key={l.key} line={l} onQty={changeQty} onUpdate={update} onRemove={(key) => setLines((p) => p.filter((x) => x.key !== key))} />
                ))}
              </ul>
            )}
            {shortages.length > 0 && (
              <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-medium">Waiting for parts</p>
                  <ul className="mt-0.5">
                    {shortages.map((s) => (
                      <li key={s.name}>
                        {s.name}: need {s.need}, {s.have} in stock (order {s.need - s.have})
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs">
                    Take an advance and save the job as open. When the parts arrive, enter them under Purchases and
                    complete the job.
                  </p>
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        {/* Advance & note */}
        <SectionCard title="Advance & note">
          <div className="grid gap-3 p-4">
            <p className="text-xs text-muted-foreground">
              Don&apos;t know the bill yet? You can save the job with only an advance. Enter the customer name and
              phone. Add the work later, then complete the job to collect the rest.
            </p>
            <div className="grid gap-3 sm:grid-cols-[12rem_1fr] sm:items-start">
              <Field label="Advance taken (Rs.)" htmlFor="advance">
                <Input
                  id="advance"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  value={advanceInput}
                  onChange={(e) => setAdvanceInput(e.target.value)}
                  aria-invalid={errors.advance ? true : undefined}
                  className="h-10 text-right tabular-nums"
                />
              </Field>
              {advance > 0 && (
                <div className="sm:pt-6">
                  <PaymentInput value={advancePay} onChange={setAdvancePay} amount={advance} label="Advance paid by" />
                </div>
              )}
            </div>
            {advance > 0 && (
              <Field label="Advance taken on" htmlFor="adate" className="sm:max-w-[12rem]">
                <Input
                  id="adate"
                  type="date"
                  required
                  max={today}
                  value={advanceDate}
                  onChange={(e) => setAdvanceDate(e.target.value)}
                  aria-invalid={errors.advanceDate ? true : undefined}
                  className="h-10"
                />
              </Field>
            )}
            <Field label="Note" htmlFor="note">
              <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </SectionCard>
      </div>

      {/* Bill */}
      <SectionCard title="Bill" className="lg:sticky lg:top-8">
        <div className="grid gap-3 p-4">
          <dl className="grid gap-1.5 text-sm">
            <Row label={service ? service.name : "Service"} value={service ? money(serviceFee) : "-"} />
            <Row label="Repair fee" value={money(repair)} />
            <Row label="Parts" value={money(partsTotal)} />
            {warrantyCost > 0 && (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <ShieldCheck className="size-3.5" /> Warranty parts free to customer (our cost ~{money(warrantyCost)})
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="disc" className="text-muted-foreground">
                Discount (Rs.)
              </label>
              <Input
                id="disc"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                aria-invalid={errors.discount ? true : undefined}
                className="h-9 w-28 text-right tabular-nums"
              />
            </div>
            {errors.discount && <p className="text-right text-xs text-rose-600">{errors.discount}</p>}
            <div className="mt-1 flex items-baseline justify-between border-t pt-2">
              <dt className="text-base font-semibold">Total</dt>
              <dd className="text-2xl font-bold tabular-nums">{money(total)}</dd>
            </div>
            {advanceOnly && (
              <p className="rounded-lg bg-violet-50 p-2 text-xs text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
                Advance only. The bill is not set yet. Save the job now, then add the work and complete it later. The
                rest is worked out from the final total.
              </p>
            )}
            {advance > 0 && !advanceOnly && (
              <>
                <Row label="Advance paid" value={`−${money(advance)}`} />
                <div className="flex items-baseline justify-between">
                  <dt className="font-medium">Balance to collect</dt>
                  <dd className={cn("text-lg font-semibold tabular-nums", balance < 0 && "text-rose-600")}>{money(balance)}</dd>
                </div>
              </>
            )}
          </dl>

          {balance > 0 && (
            <div className="grid gap-1.5">
              <p className="text-xs text-muted-foreground">Balance paid by (on completion)</p>
              <PaymentInput value={balancePay} onChange={setBalancePay} amount={balance} label="Balance paid by" />
            </div>
          )}

          {!advanceOnly && (
            <Field label="Completed on" htmlFor="cdate">
              <Input
                id="cdate"
                type="date"
                value={completedDate}
                onChange={(e) => setCompletedDate(e.target.value)}
                className="h-10"
              />
            </Field>
          )}

          <Button
            type="button"
            size="lg"
            className="h-12 text-base font-semibold"
            onClick={() => submit(true)}
            disabled={pending || shortages.length > 0 || empty}
          >
            <CheckCircle2 />
            {busy === "complete"
              ? "Completing…"
              : shortages.length > 0
                ? "Waiting for parts"
                : balance > 0
                  ? `Complete · collect ${money(balance)}`
                  : "Complete job"}
          </Button>
          <Button
            type="button"
            variant={advanceOnly ? "default" : "outline"}
            className="h-11"
            onClick={() => submit(false)}
            disabled={pending || (empty && advance <= 0)}
          >
            <Save />{" "}
            {busy === "save"
              ? "Saving…"
              : advanceOnly
                ? "Save advance (bill later)"
                : job
                  ? "Save changes (keep open)"
                  : "Save as open job"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Parts are taken out of stock when the job is completed.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function PartLine({
  line: l,
  onQty,
  onUpdate,
  onRemove,
}: {
  line: Line;
  onQty: (line: Line, delta: number) => void;
  onUpdate: (key: string, patch: Partial<Line>) => void;
  onRemove: (key: string) => void;
}) {
  const price = Number(l.unit_price) || 0;
  const priceChanged = !l.is_warranty && l.unit_price.trim() !== "" && price !== Number(l.product.selling_price);
  const short = l.quantity > l.product.quantity;
  const id = `part-${l.key}`;

  return (
    <li className={cn("grid gap-2 rounded-lg border p-3", l.is_warranty && "border-sky-300 bg-sky-50/50 dark:border-sky-900 dark:bg-sky-950/20")}>
      <div className="flex items-start gap-3">
        <ProductThumb product={l.product} />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium">{l.product.name}</p>
          <p className={cn("text-xs", short ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
            {l.product.sku && `${l.product.sku} · `}
            {l.product.quantity <= 0 ? "Out of stock · to order" : short ? `Only ${l.product.quantity} in stock · order more` : `${l.product.quantity} in stock`}
          </p>
        </div>
        <button
          type="button"
          aria-label={`Remove ${l.product.name}`}
          onClick={() => onRemove(l.key)}
          className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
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
          <button type="button" aria-label="One more" onClick={() => onQty(l, 1)} className="grid h-full w-9 place-items-center rounded-r-lg hover:bg-muted">
            <Plus className="size-4" />
          </button>
        </div>

        {l.is_warranty ? (
          <span className="text-sm font-medium text-sky-700 dark:text-sky-300">Free (warranty)</span>
        ) : (
          <div className="flex items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">×</span>
            <label htmlFor={`${id}-price`} className="sr-only">
              Price for {l.product.name}
            </label>
            <Input
              id={`${id}-price`}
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
        )}
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={l.is_warranty}
            onChange={(e) => onUpdate(l.key, { is_warranty: e.target.checked })}
          />
          <span className="flex items-center gap-1">
            <Wrench className="size-3.5" aria-hidden /> Warranty claim (free to customer)
          </span>
        </label>
        <span className="text-sm font-semibold tabular-nums">
          {l.is_warranty ? money(0) : money(l.quantity * price)}
        </span>
      </div>
      {priceChanged && <p className="text-xs text-muted-foreground">Usual price {money(l.product.selling_price)}</p>}
    </li>
  );
}
