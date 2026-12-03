"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import { getBalanceRange, getSettings } from "@/lib/data";
import { money, todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

const depositSchema = z.object({
  deposit_date: z.iso.date("Pick a valid date"),
  deposit_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Pick a valid time"),
  amount: z.coerce.number().positive("Amount must be greater than zero").max(100_000_000, "Amount is too large").finite(),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
});

export type DepositInput = z.input<typeof depositSchema>;

function revalidate() {
  revalidatePath("/deposits");
  revalidatePath("/finance");
  revalidatePath("/reports");
  revalidatePath("/");
}

export async function createDeposit(input: DepositInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = depositSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const deposit = { ...parsed.data, amount: Math.round(parsed.data.amount * 100) / 100 };
  const today = todayISO();
  if (deposit.deposit_date > today) return { ok: false, error: "The date cannot be in the future" };

  const settings = await getSettings(supabase);
  if (!settings.openingBalanceDate) {
    return { ok: false, error: "Enter the opening balance in Settings first" };
  }
  if (deposit.deposit_date < settings.openingBalanceDate) {
    return { ok: false, error: "The date is before the opening balance date in Settings" };
  }

  // The deposit cannot be more than the balance on its day, and (for a past date)
  // it must not push today's balance below zero either.
  const [onDay, now] = await Promise.all([
    getBalanceRange(supabase, settings, deposit.deposit_date, deposit.deposit_date),
    getBalanceRange(supabase, settings, today, today),
  ]);
  const available = Math.min(onDay?.closing ?? 0, now?.closing ?? 0);
  if (deposit.amount > available) {
    return {
      ok: false,
      error:
        available > 0
          ? `Only ${money(available)} is in the balance, so the deposit cannot be more than that`
          : "There is no balance to deposit",
    };
  }

  const { error } = await supabase.from("bank_deposits").insert(deposit);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}

const uuid = z.uuid();

export async function deleteDeposit(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid entry" };

  const { error } = await supabase.from("bank_deposits").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
