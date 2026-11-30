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

export async function deleteTransaction(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.from("transactions").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
