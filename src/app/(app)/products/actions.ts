"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import { PRODUCT_IMAGE_BUCKET } from "@/lib/constants";
import { todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

const num = (min = 0) => z.coerce.number().min(min).finite();

const productSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  sku: z.string().trim().max(100).optional().transform((v) => v || null),
  category: z.enum(["spare_part", "accessory"]),
  list_price: num(),
  discount_pct: num().max(100, "Discount must be 0–100"),
  cost_price: num(),
  selling_price: num(),
  quantity: z.coerce.number().int("Quantity must be a whole number").min(0),
  reorder_level: z.coerce.number().int().min(0),
  is_active: z.boolean().default(true),
});

export type ProductInput = z.input<typeof productSchema>;

/** Date the opening stock was bought. Empty means today; future dates are refused. */
const purchaseDateSchema = z
  .union([z.literal(""), z.iso.date("Pick a valid stock date")])
  .optional()
  .refine((d) => !d || d <= todayISO(), "The stock date cannot be in the future")
  .transform((d) => d || undefined);

function revalidate() {
  revalidatePath("/products");
  revalidatePath("/purchases");
  revalidatePath("/reports");
  revalidatePath("/finance");
  revalidatePath("/");
}

/**
 * Purchase line that reproduces the product's buying cost. create_purchase prices a
 * line as MRP − discount, so a hand-typed cost is turned back into a discount.
 */
function openingStockLine(p: z.output<typeof productSchema>) {
  if (p.list_price > 0) {
    const pct = Math.round((1 - p.cost_price / p.list_price) * 10000) / 100;
    return { list_price: p.list_price, discount_pct: Math.min(100, Math.max(0, pct)) };
  }
  // No MRP entered: book the stock at its buying cost.
  return { list_price: p.cost_price, discount_pct: 0 };
}

export async function saveProduct(
  id: string | null,
  input: ProductInput,
  options: { recordPurchase?: boolean; purchaseDate?: string } = {},
): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const date = purchaseDateSchema.safeParse(options.purchaseDate);
  if (!date.success) return { ok: false, error: date.error.issues[0].message };

  if (id) {
    const { error } = await supabase.from("products").update(parsed.data).eq("id", id).select("id").single();
    if (error) return { ok: false, error: friendlyError(error.message) };
    revalidate();
    return { ok: true, id };
  }

  const created = await insertProducts(supabase, [
    { data: parsed.data, recordPurchase: Boolean(options.recordPurchase), purchaseDate: date.data },
  ]);
  if (!created.ok) return created;

  revalidate();
  const warning = created.warnings[0];
  return warning
    ? { ok: true, id: created.ids[0], warning: `Stock was added, but no purchase was recorded: ${warning}` }
    : { ok: true, id: created.ids[0] };
}

type Client = NonNullable<Awaited<ReturnType<typeof getAuthedClient>>>;
type NewProduct = { data: z.output<typeof productSchema>; recordPurchase: boolean; purchaseDate?: string };

/**
 * Inserts all products in one statement (all or nothing). Products with opening stock
 * are created empty and the stock is added as a purchase, so it shows under Purchases
 * and in reports, not only in the stock count. Each product gets its own purchase.
 * Returns the new ids in input order, plus a warning per product whose purchase failed.
 */
async function insertProducts(
  supabase: Client,
  rows: NewProduct[],
): Promise<{ ok: true; ids: string[]; warnings: string[] } | { ok: false; error: string }> {
  // Ids are made here so each row maps to its product without relying on RETURNING order.
  const ids = rows.map(() => crypto.randomUUID());
  const viaPurchase = rows.map((r) => r.recordPurchase && r.data.quantity > 0);

  const { error } = await supabase
    .from("products")
    .insert(rows.map((r, i) => ({ ...r.data, id: ids[i], quantity: viaPurchase[i] ? 0 : r.data.quantity })));
  if (error) return { ok: false, error: friendlyError(error.message) };

  const warnings: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!viaPurchase[i]) continue;
    const { data } = rows[i];
    const { error: purchaseError } = await supabase.rpc("create_purchase", {
      p_purchase: { note: "Opening stock (added with the product)", purchase_date: rows[i].purchaseDate },
      p_items: [{ product_id: ids[i], quantity: data.quantity, ...openingStockLine(data) }],
    });
    if (purchaseError) {
      // Keep the stock count right even if the purchase record could not be made.
      await supabase.from("products").update({ quantity: data.quantity }).eq("id", ids[i]);
      warnings.push(rows.length > 1 ? `${data.name}: ${friendlyError(purchaseError.message)}` : friendlyError(purchaseError.message));
    }
  }
  return { ok: true, ids, warnings };
}

export type BulkResult =
  | { ok: true; ids: string[]; warnings: string[] }
  /** `row` is the 0-based index of the row to fix, when the problem is in one row. */
  | { ok: false; error: string; row?: number };

const MAX_BULK_ROWS = 50;

/** Adds several new products at once. Nothing is saved if any row is invalid. */
export async function createProducts(
  rows: { input: ProductInput; recordPurchase: boolean; purchaseDate?: string }[],
): Promise<BulkResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "Add at least one product" };
  if (rows.length > MAX_BULK_ROWS) return { ok: false, error: `Add at most ${MAX_BULK_ROWS} products at a time` };

  const valid: NewProduct[] = [];
  for (let i = 0; i < rows.length; i++) {
    const parsed = productSchema.safeParse(rows[i]?.input);
    if (!parsed.success) return { ok: false, row: i, error: `Product ${i + 1}: ${parsed.error.issues[0].message}` };
    const date = purchaseDateSchema.safeParse(rows[i].purchaseDate);
    if (!date.success) return { ok: false, row: i, error: `Product ${i + 1}: ${date.error.issues[0].message}` };
    valid.push({
      data: { ...parsed.data, is_active: true },
      recordPurchase: Boolean(rows[i].recordPurchase),
      purchaseDate: date.data,
    });
  }

  // Report SKU clashes against the exact row instead of a generic database error.
  const seen = new Map<string, number>();
  for (let i = 0; i < valid.length; i++) {
    const sku = valid[i].data.sku;
    if (!sku) continue;
    if (seen.has(sku)) {
      return { ok: false, row: i, error: `Product ${i + 1}: SKU “${sku}” is also used by product ${seen.get(sku)! + 1}` };
    }
    seen.set(sku, i);
  }
  if (seen.size > 0) {
    const { data: taken, error } = await supabase.from("products").select("sku").in("sku", [...seen.keys()]);
    if (error) return { ok: false, error: friendlyError(error.message) };
    const clash = taken?.[0]?.sku as string | undefined;
    if (clash) {
      const row = seen.get(clash)!;
      return { ok: false, row, error: `Product ${row + 1}: another product already uses SKU “${clash}”` };
    }
  }

  const created = await insertProducts(supabase, valid);
  if (!created.ok) return created;

  revalidate();
  return { ok: true, ids: created.ids, warnings: created.warnings };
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
