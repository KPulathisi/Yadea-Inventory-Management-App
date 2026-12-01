"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

const txnSchema = z.object({
  txn_date: z.iso.date("Pick a valid date"),
  type: z.enum(["income", "expense"]),
  category: z.string().trim().min(1, "Category is required").max(100),
  amount: z.coerce.number().positive("Amount must be greater than zero").finite(),
  payment_method: z.enum(["cash", "card", "bank_transfer", "cheque", "other"]),
  description: z.string().trim().max(1000).optional().transform((v) => v || null),
});

export type TxnInput = z.input<typeof txnSchema>;

function revalidate() {
  revalidatePath("/finance");
  revalidatePath("/reports");
  revalidatePath("/");
}

export async function saveTransaction(id: string | null, input: TxnInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = txnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { error } = id
    ? await supabase.from("transactions").update(parsed.data).eq("id", id)
    : await supabase.from("transactions").insert(parsed.data);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}

export type BulkTxnResult =
  | { ok: true; count: number }
  /** `row` is the 0-based index of the row to fix, when the problem is in one row. */
  | { ok: false; error: string; row?: number };

const MAX_BULK_ROWS = 100;

/** Adds several income/expense entries in one statement. Nothing is saved if any row is invalid. */
export async function saveTransactions(inputs: TxnInput[]): Promise<BulkTxnResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!Array.isArray(inputs) || inputs.length === 0) return { ok: false, error: "Add at least one entry" };
  if (inputs.length > MAX_BULK_ROWS) return { ok: false, error: `Add at most ${MAX_BULK_ROWS} entries at a time` };

  const rows: z.output<typeof txnSchema>[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const parsed = txnSchema.safeParse(inputs[i]);
    if (!parsed.success) return { ok: false, row: i, error: `Entry ${i + 1}: ${parsed.error.issues[0].message}` };
    rows.push(parsed.data);
  }

  const { error } = await supabase.from("transactions").insert(rows);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true, count: rows.length };
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
