"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

const methodSchema = z.enum(["cash", "card", "bank_transfer", "cheque", "other"]);
const splitSchema = z
  .array(z.object({ method: methodSchema, amount: z.coerce.number().positive("Each part of the split must be more than zero") }))
  .optional();

const purchaseSchema = z.object({
  purchase_date: z.iso.date("Pick a valid date"),
  /** false: only an advance is paid now, the stock comes later. */
  receive: z.boolean(),
  paid: z.coerce.number().min(0, "The amount paid cannot be negative").finite(),
  paid_method: methodSchema,
  paid_split: splitSchema,
  supplier: z.string().trim().max(200).optional(),
  invoice_no: z.string().trim().max(100).optional(),
  note: z.string().trim().max(1000).optional(),
  items: z
    .array(
      z.object({
        product_id: z.uuid(),
        quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
        list_price: z.coerce.number().min(0, "Price cannot be negative").finite(),
        discount_pct: z.coerce.number().min(0).max(100, "Discount must be 0–100"),
      }),
    )
    .min(1, "Add at least one item"),
});

export type PurchaseInput = z.input<typeof purchaseSchema>;

function revalidate() {
  revalidatePath("/purchases");
  revalidatePath("/products");
  revalidatePath("/reports");
  revalidatePath("/finance");
  revalidatePath("/");
}

export async function createPurchase(input: PurchaseInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { items, ...purchase } = parsed.data;
  const { data, error } = await supabase.rpc("create_purchase", {
    p_purchase: purchase,
    p_items: items,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true, id: data as string };
}

const paymentSchema = z.object({
  pay_date: z.iso.date("Pick a valid date"),
  amount: z.coerce.number().positive("The payment must be more than zero").finite(),
  method: methodSchema,
  split: splitSchema,
  note: z.string().trim().max(500).optional(),
});

export type PurchasePaymentInput = z.input<typeof paymentSchema>;

export async function addPurchasePayment(purchaseId: string, input: PurchasePaymentInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { data, error } = await supabase.rpc("add_purchase_payment", {
    p_purchase_id: purchaseId,
    p_payment: parsed.data,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true, id: data as string };
}

export async function deletePurchasePayment(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.rpc("delete_purchase_payment", { p_payment_id: id });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}

export async function receivePurchase(id: string, date: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = z.iso.date("Pick a valid date").safeParse(date);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { error } = await supabase.rpc("receive_purchase", { p_purchase_id: id, p_date: parsed.data });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  revalidatePath("/jobs");
  return { ok: true };
}

export async function deletePurchase(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.rpc("delete_purchase", { p_purchase_id: id });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
