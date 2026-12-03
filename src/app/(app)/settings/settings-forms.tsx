"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { Field, SectionCard } from "@/components/app/ui-bits";
import type { BikeModel, ServiceType } from "@/lib/types";
import {
  addBikeModels,
  deleteBikeModel,
  renameBikeModel,
  saveOpeningBalance,
  savePurchaseDiscount,
  saveServicePrices,
} from "./actions";

export function ServicePricesForm({ services }: { services: ServiceType[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const initial = Object.fromEntries(services.map((s) => [s.code, String(Number(s.price))]));
  const [prices, setPrices] = useState<Record<string, string>>(initial);
  const dirty = services.some((s) => (prices[s.code] ?? "") !== initial[s.code]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveServicePrices({
        free: prices.free || "0",
        body: prices.body || "0",
        full: prices.full || "0",
      });
      if (res.ok) {
        toast.success("Service prices saved");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <SectionCard title="Service prices">
      <form onSubmit={onSubmit} className="grid gap-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {services.map((s) => (
            <Field key={s.code} label={`${s.name} (Rs.)`} htmlFor={`price-${s.code}`}>
              <Input
                id={`price-${s.code}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                required
                value={prices[s.code] ?? ""}
                onChange={(e) => setPrices((p) => ({ ...p, [s.code]: e.target.value }))}
                className="h-10 text-right tabular-nums"
              />
            </Field>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            New jobs use these prices. Completed jobs keep the price they were billed at. Free services are counted
            in reports even at Rs. 0.
          </p>
          <Button type="submit" className="h-10 shrink-0" disabled={pending || !dirty}>
            {pending ? "Saving…" : "Save prices"}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

export function PurchaseDiscountForm({ value }: { value: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pct, setPct] = useState(String(value));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await savePurchaseDiscount(pct || "0");
      if (res.ok) {
        toast.success("Default discount saved");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <SectionCard title="Purchases">
      <form onSubmit={onSubmit} className="grid gap-3 p-4 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
        <Field label="Default supplier discount (%)" htmlFor="pdisc">
          <Input
            id="pdisc"
            type="number"
            inputMode="decimal"
            min="0"
            max="100"
            step="0.01"
            required
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            className="h-10 text-right tabular-nums"
          />
        </Field>
        <p className="text-xs text-muted-foreground sm:pb-2.5">
          Pre-filled on every purchase line (MRP − discount = our cost). It can still be changed per line.
        </p>
        <Button type="submit" className="h-10" disabled={pending || pct === String(value)}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </form>
    </SectionCard>
  );
}

export function OpeningBalanceForm({
  amount: savedAmount,
  date: savedDate,
  today,
}: {
  amount: number;
  date: string | null;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amount, setAmount] = useState(savedDate ? String(savedAmount) : "");
  const [date, setDate] = useState(savedDate ?? `${today.slice(0, 7)}-01`);
  const dirty = !savedDate || amount !== String(savedAmount) || date !== savedDate;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveOpeningBalance({ amount: amount || "0", date });
      if (res.ok) {
        toast.success("Opening balance saved");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <SectionCard title="Opening balance">
      <form onSubmit={onSubmit} className="grid gap-3 p-4 sm:grid-cols-[12rem_12rem_1fr_auto] sm:items-end">
        <Field label="Money in hand (Rs.)" htmlFor="obal">
          <Input
            id="obal"
            type="number"
            inputMode="decimal"
            step="0.01"
            required
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-10 text-right tabular-nums"
          />
        </Field>
        <Field label="At the start of" htmlFor="obal-date">
          <Input
            id="obal-date"
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-10"
          />
        </Field>
        <p className="text-xs text-muted-foreground sm:pb-2.5">
          E.g. last month&apos;s closing cash, for the 1st of this month. From that day on, job payments, advances and
          other income are added and expenses, stock purchases and bank deposits taken away to show the balance.
        </p>
        <Button type="submit" className="h-10" disabled={pending || !dirty}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </form>
    </SectionCard>
  );
}

export function BikeModelsForm({ models }: { models: BikeModel[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");

  function onAdd(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addBikeModels(name);
      if (res.ok) {
        if (res.warning) toast.warning(res.warning);
        else toast.success("Model added");
        setName("");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <SectionCard title="Bike models">
      <div className="grid gap-3 p-4">
        <form onSubmit={onAdd} className="flex gap-2">
          <label htmlFor="new-model" className="sr-only">
            New model
          </label>
          <Input
            id="new-model"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Yadea G5 (or several, separated by commas)"
            className="h-10"
          />
          <Button type="submit" className="h-10 shrink-0" disabled={pending || !name.trim()}>
            <Plus /> Add
          </Button>
        </form>
        {models.length === 0 ? (
          <p className="text-sm text-muted-foreground">No models yet. They appear in the Model list on job cards.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {models.map((m) => (
              <ModelRow key={m.id} model={m} />
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Removing a model keeps it on jobs already saved with it.</p>
      </div>
    </SectionCard>
  );
}

function ModelRow({ model }: { model: BikeModel }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(model.name);
  const [pending, startTransition] = useTransition();

  function save() {
    if (name.trim() === model.name) return setEditing(false);
    startTransition(async () => {
      const res = await renameBikeModel(model.id, name);
      if (res.ok) {
        toast.success("Model renamed");
        setEditing(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      {editing ? (
        <>
          <label htmlFor={`m-${model.id}`} className="sr-only">
            Model name
          </label>
          <Input
            id={`m-${model.id}`}
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
              if (e.key === "Escape") {
                setName(model.name);
                setEditing(false);
              }
            }}
            className="h-9"
          />
          <Button variant="ghost" size="icon" aria-label="Save name" onClick={save} disabled={pending}>
            <Check className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cancel"
            onClick={() => {
              setName(model.name);
              setEditing(false);
            }}
            disabled={pending}
          >
            <X className="size-4" />
          </Button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-sm">{model.name}</span>
          <Button variant="ghost" size="icon" aria-label={`Rename ${model.name}`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </Button>
          <ConfirmDelete
            title={`Remove ${model.name}?`}
            description="It will no longer be offered on new jobs. Jobs already saved keep this model name."
            label="Remove"
            successMessage="Model removed"
            action={() => deleteBikeModel(model.id)}
          />
        </>
      )}
    </li>
  );
}
