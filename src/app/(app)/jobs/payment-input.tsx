"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PAYMENT_METHODS, type PaymentMethod, type PaymentPart } from "@/lib/constants";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

const SHORT: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  bank_transfer: "Bank",
  cheque: "Cheque",
  other: "Other",
};

type SplitRow = { key: string; method: PaymentMethod; amount: string };

/** How a payment is made: one method, or several methods with an amount each. */
export type PaymentState = { method: PaymentMethod; split: boolean; rows: SplitRow[] };

let seq = 0;
const row = (method: PaymentMethod, amount = ""): SplitRow => ({ key: `p${++seq}`, method, amount });
const r2 = (n: number) => Math.round(n * 100) / 100;

function unusedMethod(rows: SplitRow[]): PaymentMethod {
  return PAYMENT_METHODS.find((p) => !rows.some((r) => r.method === p.value))?.value ?? "other";
}

export function initialPayment(method: PaymentMethod | null, split: PaymentPart[] | null): PaymentState {
  if (split && split.length >= 2) {
    return { method: split[0].method, split: true, rows: split.map((p) => row(p.method, String(p.amount))) };
  }
  return { method: method ?? "cash", split: false, rows: [] };
}

export function splitTotal(state: PaymentState) {
  return r2(state.rows.reduce((n, r) => n + (Number(r.amount) || 0), 0));
}

/** What to send to the server: the main method, plus the split when there is one. */
export function paymentPayload(state: PaymentState): { method: PaymentMethod; split?: PaymentPart[] } {
  if (!state.split) return { method: state.method };
  const parts = state.rows.map((r) => ({ method: r.method, amount: r2(Number(r.amount) || 0) }));
  const main = [...parts].sort((a, b) => b.amount - a.amount)[0]?.method ?? state.method;
  return { method: main, split: parts };
}

/** A message when the split is not right, or null. Pass `amount` to check the parts add up to it. */
export function paymentError(state: PaymentState, label: string, amount?: number): string | null {
  if (!state.split) return null;
  if (state.rows.some((r) => !(Number(r.amount) > 0))) return `Enter an amount for each ${label} method`;
  if (new Set(state.rows.map((r) => r.method)).size !== state.rows.length) {
    return `Pick a different method on each ${label} line`;
  }
  if (amount !== undefined && splitTotal(state) !== r2(amount)) {
    return `The ${label} split adds up to ${money(splitTotal(state))}, but it should be ${money(amount)}`;
  }
  return null;
}

export function PaymentInput({
  value,
  onChange,
  amount,
  label,
}: {
  value: PaymentState;
  onChange: (next: PaymentState) => void;
  /** The amount being paid. */
  amount: number;
  /** e.g. "Advance paid by" */
  label: string;
}) {
  const id = label.toLowerCase().replace(/\W+/g, "-");
  const total = splitTotal(value);
  const left = r2(amount - total);

  function toggleSplit(split: boolean) {
    if (!split) return onChange({ ...value, split: false });
    const first = row(value.method, amount > 0 ? String(amount) : "");
    const rows = value.rows.length >= 2 ? value.rows : [first, row(unusedMethod([first]))];
    onChange({ ...value, split: true, rows });
  }

  function updateRow(key: string, patch: Partial<SplitRow>) {
    onChange({ ...value, rows: value.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  }

  return (
    <div className="grid gap-2">
      {!value.split && (
        <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={label}>
          {PAYMENT_METHODS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={value.method === p.value}
              title={p.label}
              onClick={() => onChange({ ...value, method: p.value })}
              className={cn(
                "h-10 rounded-lg border text-xs font-medium transition-colors sm:text-sm",
                value.method === p.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
              )}
            >
              {SHORT[p.value]}
            </button>
          ))}
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={value.split}
          onChange={(e) => toggleSplit(e.target.checked)}
        />
        Paid with more than one method
      </label>

      {value.split && (
        <div className="grid gap-2 rounded-lg bg-muted/50 p-2">
          {value.rows.map((r, i) => (
            <div key={r.key} className="flex items-center gap-2">
              <select
                aria-label={`${label}: method ${i + 1}`}
                value={r.method}
                onChange={(e) => updateRow(r.key, { method: e.target.value as PaymentMethod })}
                className="h-10 min-w-0 flex-1 rounded-lg border bg-card px-2 text-sm"
              >
                {PAYMENT_METHODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <Input
                id={`${id}-${i}`}
                aria-label={`${label}: amount ${i + 1}`}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                placeholder="0"
                value={r.amount}
                onChange={(e) => updateRow(r.key, { amount: e.target.value })}
                onFocus={() => {
                  // An empty line fills with what is still left to pay.
                  if (!r.amount && left > 0) updateRow(r.key, { amount: String(left) });
                }}
                className="h-10 w-32 bg-card text-right tabular-nums"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove this method"
                disabled={value.rows.length <= 2}
                onClick={() => onChange({ ...value, rows: value.rows.filter((x) => x.key !== r.key) })}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {value.rows.length < PAYMENT_METHODS.length ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange({ ...value, rows: [...value.rows, row(unusedMethod(value.rows))] })}
              >
                <Plus /> Add method
              </Button>
            ) : (
              <span />
            )}
            <span className={cn("tabular-nums", left === 0 ? "text-emerald-600" : "text-rose-600")}>
              {left === 0
                ? `Adds up to ${money(amount)}`
                : left > 0
                  ? `${money(left)} still to enter`
                  : `${money(-left)} too much`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
