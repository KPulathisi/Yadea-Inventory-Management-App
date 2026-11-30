"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import { PRODUCT_IMAGE_BUCKET } from "@/lib/constants";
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

  const { data: existing } = await supabase.from("products").select("image_path").eq("id", id).maybeSingle();

  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return { ok: false, error: friendlyError(error.message) };

  if (existing?.image_path) {
    await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove([existing.image_path]);
  }

  revalidate();
  return { ok: true };
}

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // matches the bucket's file_size_limit
const uuid = z.uuid();

/** Uploads (or replaces) a product's single photo. Expects FormData with a "file" field. */
export async function uploadProductImage(productId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(productId).success) return { ok: false, error: "Invalid product" };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "No photo selected" };
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { ok: false, error: "Photo must be a JPEG, PNG or WebP image" };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: "Photo is too large (max 2 MB)" };

  const { data: product, error: readError } = await supabase
    .from("products")
    .select("image_path")
    .eq("id", productId)
    .single();
  if (readError) return { ok: false, error: friendlyError(readError.message) };

  const key = `${productId}/${crypto.randomUUID()}.${ext}`;
  const bucket = supabase.storage.from(PRODUCT_IMAGE_BUCKET);
  const { error: uploadError } = await bucket.upload(key, file, { contentType: file.type, upsert: false });
  if (uploadError) return { ok: false, error: friendlyError(uploadError.message) };

  const { error: updateError } = await supabase.from("products").update({ image_path: key }).eq("id", productId);
  if (updateError) {
    await bucket.remove([key]);
    return { ok: false, error: friendlyError(updateError.message) };
  }
  if (product.image_path) await bucket.remove([product.image_path]);

  revalidate();
  return { ok: true };
}

export async function removeProductImage(productId: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(productId).success) return { ok: false, error: "Invalid product" };

  const { data: product, error: readError } = await supabase
    .from("products")
    .select("image_path")
    .eq("id", productId)
    .single();
  if (readError) return { ok: false, error: friendlyError(readError.message) };
  if (!product.image_path) return { ok: true };

  const { error } = await supabase.from("products").update({ image_path: null }).eq("id", productId);
  if (error) return { ok: false, error: friendlyError(error.message) };
  await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove([product.image_path]);

  revalidate();
  return { ok: true };
}
