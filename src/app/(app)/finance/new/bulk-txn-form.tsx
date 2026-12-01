"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS, type PaymentMethod } from "@/lib/constants";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveTransactions } from "../actions";

type Kind = "income" | "expense";

type Row = {
  key: string;
  type: Kind;
  date: string;
  amount: string;
  category: string;
  payment: PaymentMethod;
  description: string;
  error?: string;
};

const MAX_ROWS = 100;
let seq = 0;

function newRow({ type, date, payment }: Pick<Row, "type" | "date" | "payment">): Row {
  return { key: `t${++seq}`, type, date, payment, amount: "", category: "", description: "" };
}

export function BulkTxnForm({ defaultType, today }: { defaultType: Kind; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Row[]>(() => [newRow({ type: defaultType, date: today, payment: "cash" })]);
  const listRef = useRef<HTMLOListElement>(null);

  function update(key: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch, error: undefined } : r)));
  }

  function addRow() {
    if (rows.length >= MAX_ROWS) {
      toast.error(`Add at most ${MAX_ROWS} entries at a time`);
      return;
    }
    setRows((prev) => {
      const last = prev[prev.length - 1];
      return [...prev, newRow(last ?? { type: defaultType, date: today, payment: "cash" })];
    });
    // Focus the new row's amount so typing can continue straight away.
    requestAnimationFrame(() => {
      const inputs = listRef.current?.querySelectorAll<HTMLInputElement>('input[id$="-amount"]');
      inputs?.[inputs.length - 1]?.focus();
    });
  }

  function removeRow(key: string) {
    setRows((prev) => {
      const next = prev.filter((r) => r.key !== key);
      return next.length ? next : [newRow({ type: defaultType, date: today, payment: "cash" })];
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveTransactions(
        rows.map((r) => ({
          txn_date: r.date,
          type: r.type,
          category: r.category,
          amount: r.amount,
          payment_method: r.payment,
          description: r.description,
        })),
      );
      if (!res.ok) {
        if (res.row !== undefined) {
          const index = res.row;
          setRows((prev) => prev.map((r, i) => (i === index ? { ...r, error: res.error } : r)));
          (listRef.current?.children[index] as HTMLElement | undefined)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }
        toast.error(res.error);
        return;
      }
      toast.success(res.count === 1 ? "1 entry added" : `${res.count} entries added`);
      router.push(`/finance?month=${rows[0].date.slice(0, 7)}`);
    });
  }

  const total = (kind: Kind) =>
    rows.filter((r) => r.type === kind).reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const income = total("income");
  const expense = total("expense");

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <datalist id="cats-income">
        {INCOME_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="cats-expense">
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <ol ref={listRef} className="grid gap-3">
        {rows.map((r, i) => {
          const id = (name: string) => `${r.key}-${name}`;
          return (
            <li
              key={r.key}
              className={cn(
                "rounded-xl border bg-card p-3",
                r.error && "border-destructive ring-3 ring-destructive/20",
              )}
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="text-sm font-medium text-muted-foreground">#{i + 1}</span>
                <div className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-muted p-1 sm:max-w-56" role="radiogroup" aria-label={`Type of entry ${i + 1}`}>
                  {(["expense", "income"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={r.type === k}
                      onClick={() => update(r.key, { type: k })}
                      className={cn(
                        "h-8 rounded-md text-sm font-medium capitalize transition-colors",
                        r.type === k
                          ? cn("bg-background shadow-sm", k === "income" ? "text-emerald-600" : "text-rose-600")
                          : "text-muted-foreground",
                      )}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove entry ${i + 1}`}
                  disabled={pending}
                  onClick={() => removeRow(r.key)}
                  className="ml-auto text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>

              {r.error && <p className="mb-3 text-sm font-medium text-destructive">{r.error}</p>}

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-[10rem_9rem_1fr_10rem_1fr]">
                <Field label="Date" htmlFor={id("date")}>
                  <Input
                    id={id("date")}
                    type="date"
                    required
                    value={r.date}
                    onChange={(e) => update(r.key, { date: e.target.value })}
                    className="h-10"
                  />
                </Field>
                <Field label="Amount (Rs.)" htmlFor={id("amount")}>
                  <Input
                    id={id("amount")}
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    required
                    value={r.amount}
                    onChange={(e) => update(r.key, { amount: e.target.value })}
                    className="h-10"
                  />
                </Field>
                <Field label="Category" htmlFor={id("category")} className="col-span-2 lg:col-span-1">
                  <Input
                    id={id("category")}
                    list={`cats-${r.type}`}
                    required
                    value={r.category}
                    onChange={(e) => update(r.key, { category: e.target.value })}
                    placeholder="Pick or type"
                    className="h-10"
                    autoComplete="off"
                  />
                </Field>
                <Field label="Payment" htmlFor={id("payment")}>
                  <NativeSelect
                    id={id("payment")}
                    value={r.payment}
                    onChange={(e) => update(r.key, { payment: e.target.value as PaymentMethod })}
                  >
                    {PAYMENT_METHODS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Note" htmlFor={id("note")}>
                  <Input
                    id={id("note")}
                    value={r.description}
                    onChange={(e) => update(r.key, { description: e.target.value })}
                    className="h-10"
                  />
                </Field>
              </div>
            </li>
          );
        })}
      </ol>

      <Button type="button" variant="outline" className="h-11 sm:w-fit" onClick={addRow} disabled={pending}>
        <Plus /> Add another entry
      </Button>

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-6 text-sm">
          <div>
            <p className="text-muted-foreground">Income</p>
            <p className="font-semibold text-emerald-600 tabular-nums">+{money(income)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Expenses</p>
            <p className="font-semibold text-rose-600 tabular-nums">−{money(expense)}</p>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" className="h-11" onClick={() => router.push("/finance")} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" size="lg" className="h-11" disabled={pending}>
            {pending ? "Saving…" : rows.length === 1 ? "Save entry" : `Save ${rows.length} entries`}
          </Button>
        </div>
      </div>
    </form>
  );
}
