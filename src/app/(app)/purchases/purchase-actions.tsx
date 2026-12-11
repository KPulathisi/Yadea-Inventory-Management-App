"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useCanEdit } from "@/components/app/role-context";
import { Field } from "@/components/app/ui-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, money, todayISO } from "@/lib/format";
import { initialPayment, PaymentInput, paymentError, paymentPayload, type PaymentState } from "../jobs/payment-input";
import { addPurchasePayment, receivePurchase } from "./actions";

/** Pay (part of) what is still owed to the supplier. */
export function PayDialog({ purchaseId, balance, minDate }: { purchaseId: string; balance: number; minDate: string }) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pay, setPay] = useState<PaymentState>(() => initialPayment("cash", null));

  if (!canEdit || balance <= 0) return null;

  function openDialog() {
    setDate(todayISO());
    setAmount(String(balance));
    setNote("");
    setPay(initialPayment("cash", null));
    setOpen(true);
  }

  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const tooMuch = value > balance;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (tooMuch) return toast.error(`The payment cannot be more than what is still owed (${money(balance)})`);
    const err = paymentError(pay, "payment", value);
    if (err) return toast.error(err);
    const payment = paymentPayload(pay);
    startTransition(async () => {
      const res = await addPurchasePayment(purchaseId, {
        pay_date: date,
        amount: value,
        method: payment.method,
        split: payment.split,
        note,
      });
      if (res.ok) {
        toast.success(`Payment saved · ${money(value)}`);
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <>
      <Button variant="outline" className="h-9" onClick={openDialog}>
        <Wallet /> Pay supplier
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pay supplier</DialogTitle>
            <DialogDescription>Still to pay: {money(balance)}</DialogDescription>
          </DialogHeader>
          <form id={`pay-${purchaseId}`} onSubmit={onSubmit} className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" htmlFor={`pdate-${purchaseId}`}>
                <Input
                  id={`pdate-${purchaseId}`}
                  type="date"
                  required
                  min={minDate}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10"
                />
              </Field>
              <Field label="Amount (Rs.)" htmlFor={`pamt-${purchaseId}`}>
                <Input
                  id={`pamt-${purchaseId}`}
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={tooMuch ? true : undefined}
                  className="h-10 text-right tabular-nums"
                />
              </Field>
            </div>
            {tooMuch && <p className="text-xs text-rose-600">More than what is still owed ({money(balance)})</p>}
            <PaymentInput value={pay} onChange={setPay} amount={value} label="Paid by" />
            <Field label="Note (optional)" htmlFor={`pnote-${purchaseId}`}>
              <Textarea
                id={`pnote-${purchaseId}`}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. cheque no."
              />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form={`pay-${purchaseId}`} disabled={pending || tooMuch || value <= 0}>
              {pending ? "Saving…" : "Save payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The stock of an ordered purchase has come in: add it to stock. */
export function ReceiveDialog({ purchaseId, minDate, units }: { purchaseId: string; minDate: string; units: number }) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState("");

  if (!canEdit) return null;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await receivePurchase(purchaseId, date);
      if (res.ok) {
        toast.success(`Stock added · ${units} unit(s)`);
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <>
      <Button
        className="h-9"
        onClick={() => {
          setDate(todayISO());
          setOpen(true);
        }}
      >
        <PackageCheck /> Stock received
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Stock received?</DialogTitle>
            <DialogDescription>
              {units} unit(s) will be added to stock and the average cost will be updated. Ordered on {formatDate(minDate)}.
            </DialogDescription>
          </DialogHeader>
          <form id={`recv-${purchaseId}`} onSubmit={onSubmit} className="grid gap-3">
            <Field label="Date received" htmlFor={`rdate-${purchaseId}`}>
              <Input
                id={`rdate-${purchaseId}`}
                type="date"
                required
                min={minDate}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-10"
              />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form={`recv-${purchaseId}`} disabled={pending}>
              {pending ? "Saving…" : "Add to stock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
