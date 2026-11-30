"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

const saleSchema = z.object({
  sale_date: z.iso.date("Pick a valid date"),
  customer_name: z.string().trim().max(200).optional(),
  customer_phone: z.string().trim().max(50).optional(),
  payment_method: z.enum(["cash", "card", "bank_transfer", "cheque", "other"]),
  note: z.string().trim().max(1000).optional(),
  discount: z.coerce.number().min(0, "Discount cannot be negative").finite().default(0),
  items: z
    .array(
      z.object({
        product_id: z.uuid(),
        quantity: z.coerce.number().int().positive("Quantity must be at least 1"),
        unit_price: z.coerce.number().min(0, "Price cannot be negative").finite(),
        chassis_no: z.string().trim().toUpperCase().max(100).optional(),
        motor_no: z.string().trim().toUpperCase().max(100).optional(),
      }),
    )
    .min(1, "Add at least one item"),
});

export type SaleInput = z.input<typeof saleSchema>;

function revalidate() {
  revalidatePath("/sales");
  revalidatePath("/sales/new");
  revalidatePath("/products");
  revalidatePath("/reports");
  revalidatePath("/");
}

export async function createSale(input: SaleInput): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { items, ...sale } = parsed.data;
  const { data, error } = await supabase.rpc("create_sale", { p_sale: sale, p_items: items });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true, id: data as string };
}

export async function deleteSale(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const { error } = await supabase.rpc("delete_sale", { p_sale_id: id });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate();
  return { ok: true };
}
