"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import { SERVICE_CODES } from "@/lib/constants";
import { todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

const price = z.coerce.number().min(0, "Prices cannot be negative").max(10_000_000).finite();

const pricesSchema = z.object({ free: price, body: price, full: price });

function revalidate() {
  revalidatePath("/settings");
  revalidatePath("/jobs", "layout");
  revalidatePath("/purchases/new");
  revalidatePath("/products/new");
  revalidatePath("/finance");
  revalidatePath("/");
}

export async function saveServicePrices(input: z.input<typeof pricesSchema>): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  const parsed = pricesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  for (const code of SERVICE_CODES) {
    const { error } = await supabase
      .from("service_types")
      .update({ price: parsed.data[code] })
      .eq("code", code)
      .select("code")
      .single();
    if (error) return { ok: false, error: friendlyError(error.message) };
  }
  revalidate();
  return { ok: true };
}

const discountSchema = z.coerce.number().min(0, "Discount must be 0–100").max(100, "Discount must be 0–100").finite();

export async function savePurchaseDiscount(input: string | number): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  const parsed = discountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { error } = await supabase
    .from("settings")
    .upsert({ id: true, purchase_discount_pct: parsed.data })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidate();
  return { ok: true };
}

const openingBalanceSchema = z.object({
  amount: z.coerce.number().min(-100_000_000).max(100_000_000, "Amount is too large").finite(),
  date: z.iso.date("Pick a valid date").refine((d) => d <= todayISO(), "The date cannot be in the future"),
});

export async function saveOpeningBalance(input: z.input<typeof openingBalanceSchema>): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  const parsed = openingBalanceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { error } = await supabase
    .from("settings")
    .upsert({ id: true, opening_balance: Math.round(parsed.data.amount * 100) / 100, opening_balance_date: parsed.data.date })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidate();
  return { ok: true };
}

const modelName = z.string().trim().min(1, "Enter a model name").max(100, "Model name is too long");

export async function addBikeModels(input: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  // Several models can be pasted at once, one per line or separated by commas.
  const names = [...new Set(String(input ?? "").split(/[\n,]/).map((n) => n.trim()).filter(Boolean))];
  if (names.length === 0) return { ok: false, error: "Enter a model name" };
  if (names.length > 50) return { ok: false, error: "Add at most 50 models at a time" };
  for (const n of names) {
    const parsed = modelName.safeParse(n);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  }

  const { data: existing, error: readError } = await supabase.from("bike_models").select("name");
  if (readError) return { ok: false, error: friendlyError(readError.message) };
  const taken = new Set((existing ?? []).map((m) => String(m.name).trim().toLowerCase()));
  const fresh = names.filter((n) => !taken.has(n.toLowerCase()));
  if (fresh.length === 0) return { ok: false, error: names.length === 1 ? "That model is already in the list" : "Those models are already in the list" };

  const { error } = await supabase.from("bike_models").insert(fresh.map((name) => ({ name })));
  if (error) {
    return { ok: false, error: error.message.includes("duplicate key") ? "That model is already in the list" : friendlyError(error.message) };
  }
  revalidate();
  const skipped = names.length - fresh.length;
  return skipped > 0 ? { ok: true, warning: `${fresh.length} added, ${skipped} already in the list` } : { ok: true };
}

const uuid = z.uuid();

export async function renameBikeModel(id: string, name: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid model" };
  const parsed = modelName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { error } = await supabase.from("bike_models").update({ name: parsed.data }).eq("id", id).select("id").single();
  if (error) {
    return { ok: false, error: error.message.includes("duplicate key") ? "That model is already in the list" : friendlyError(error.message) };
  }
  revalidate();
  return { ok: true };
}

/** Old jobs keep the model name they were saved with. */
export async function deleteBikeModel(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid model" };

  const { error } = await supabase.from("bike_models").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };
  revalidate();
  return { ok: true };
}
