"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/app/ui-bits";
import { money, nowTimeHM, todayISO } from "@/lib/format";
import { createDeposit } from "./actions";
import { useCanEdit } from "@/components/app/role-context";

export function DepositDialog({ balance, minDate }: { balance: number | null; minDate: string | null }) {
  const canEdit = useCanEdit();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [today, setToday] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  function openDialog() {
    const now = todayISO();
    setToday(now);
    setDate(now);
    setTime(nowTimeHM());
    setAmount("");
    setNote("");
    setOpen(true);
  }

  const value = Number(amount) || 0;
  const tooMuch = balance !== null && value > balance && date === today;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (tooMuch) return toast.error(`The deposit cannot be more than the balance (${money(balance)})`);
    startTransition(async () => {
      const res = await createDeposit({ deposit_date: date, deposit_time: time, amount, note });
      if (res.ok) {
        toast.success("Bank deposit added");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  if (!canEdit) return null;

  return (
    <>
      <Button className="h-10 w-full sm:w-auto" onClick={openDialog} disabled={minDate === null}>
        <Plus /> Add deposit
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add bank deposit</DialogTitle>
            {balance !== null && <DialogDescription>Balance now: {money(balance)}</DialogDescription>}
          </DialogHeader>

          <form id="deposit-form" onSubmit={onSubmit} className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" htmlFor="ddate">
                <Input
                  id="ddate"
                  type="date"
                  required
                  min={minDate ?? undefined}
                  max={today}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10"
                />
              </Field>
              <Field label="Time" htmlFor="dtime">
                <Input id="dtime" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="h-10" />
              </Field>
            </div>
            <Field label="Amount (Rs.)" htmlFor="damount">
              <Input
                id="damount"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-invalid={tooMuch ? true : undefined}
                className="h-10 text-right tabular-nums"
              />
            </Field>
            {tooMuch && <p className="text-xs text-rose-600">More than the balance ({money(balance)})</p>}
            <Field label="Note (optional)" htmlFor="dnote">
              <Textarea id="dnote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. BOC, slip no." />
            </Field>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="deposit-form" disabled={pending || tooMuch}>
              {pending ? "Saving…" : "Save deposit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
