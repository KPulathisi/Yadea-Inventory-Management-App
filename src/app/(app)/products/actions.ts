"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

const num = (min = 0) => z.coerce.number().min(min).finite();

const productSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  sku: z.string().trim().max(100).optional().transform((v) => v || null),
  category: z.enum(["bike", "spare_part", "accessory"]),
  model: z.string().trim().max(100).optional().transform((v) => v || null),
  color: z.string().trim().max(50).optional().transform((v) => v || null),
  list_price: num(),
  discount_pct: num().max(100, "Discount must be 0–100"),
  cost_price: num(),
  selling_price: num(),
  quantity: z.coerce.number().int("Quantity must be a whole number").min(0),
  reorder_level: z.coerce.number().int().min(0),
  is_active: z.boolean().default(true),
});

export type ProductInput = z.input<typeof productSchema>;

function revalidate() {
  revalidatePath("/products");
  revalidatePath("/");
}

export async function saveProduct(id: string | null, input: ProductInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const query = id
    ? supabase.from("products").update(parsed.data).eq("id", id).select("id").single()
    : supabase.from("products").insert(parsed.data).select("id").single();

  const { data, error } = await query;
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true, id: data.id };
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
