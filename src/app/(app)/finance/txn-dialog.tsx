"use client";

import { useState, useTransition } from "react";
import { Minus, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, NativeSelect } from "@/components/app/ui-bits";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS } from "@/lib/constants";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { saveTransaction } from "./actions";

type Kind = "income" | "expense";

export function TxnDialog({
  txn,
  defaultType = "expense",
  today,
}: {
  txn?: Transaction;
  defaultType?: Kind;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<Kind>(txn?.type ?? defaultType);
  const [date, setDate] = useState(txn?.txn_date ?? today);
  const [category, setCategory] = useState(txn?.category ?? "");
  const [amount, setAmount] = useState(txn ? String(txn.amount) : "");
  const [payment, setPayment] = useState<string>(txn?.payment_method ?? "cash");
  const [description, setDescription] = useState(txn?.description ?? "");

  function openDialog() {
    setType(txn?.type ?? defaultType);
    setDate(txn?.txn_date ?? today);
    setCategory(txn?.category ?? "");
    setAmount(txn ? String(txn.amount) : "");
    setPayment(txn?.payment_method ?? "cash");
    setDescription(txn?.description ?? "");
    setOpen(true);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveTransaction(txn?.id ?? null, {
        txn_date: date,
        type,
        category,
        amount,
        payment_method: payment as "cash",
        description,
      });
      if (res.ok) {
        toast.success(txn ? "Entry updated" : type === "income" ? "Income added" : "Expense added");
        setOpen(false);
      } else {
        toast.error(res.error);
      }
    });
  }

  const suggestions = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const listId = `cats-${txn?.id ?? "new"}-${defaultType}`;

  return (
    <>
      {txn ? (
        <Button variant="ghost" size="icon" aria-label="Edit entry" onClick={openDialog}>
          <Pencil className="size-4" />
        </Button>
      ) : (
        <Button
          variant={defaultType === "income" ? "outline" : "default"}
          className="h-10 flex-1 sm:flex-none"
          onClick={openDialog}
        >
          {defaultType === "income" ? <Plus /> : <Minus />}
          {defaultType === "income" ? "Add income" : "Add expense"}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{txn ? "Edit entry" : type === "income" ? "Add income" : "Add expense"}</DialogTitle>
          </DialogHeader>

          <form id="txn-form" onSubmit={onSubmit} className="grid gap-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Type">
              {(["expense", "income"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={type === k}
                  onClick={() => setType(k)}
                  className={cn(
                    "h-9 rounded-md text-sm font-medium capitalize transition-colors",
                    type === k ? "bg-background shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" htmlFor="tdate">
                <Input id="tdate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="h-10" />
              </Field>
              <Field label="Amount (Rs.)" htmlFor="tamount">
                <Input
                  id="tamount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-10"
                />
              </Field>
            </div>
            <Field label="Category" htmlFor="tcat" hint="Pick a suggestion or type your own">
              <Input
                id="tcat"
                list={listId}
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10"
                autoComplete="off"
              />
              <datalist id={listId}>
                {suggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.slice(0, 6).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs",
                    category === c ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
            <Field label="Payment method" htmlFor="tpay">
              <NativeSelect id="tpay" value={payment} onChange={(e) => setPayment(e.target.value)}>
                {PAYMENT_METHODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Description" htmlFor="tdesc">
              <Textarea id="tdesc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="txn-form" className="h-10" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
