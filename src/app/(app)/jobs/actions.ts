"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

const payment = z.enum(["cash", "card", "bank_transfer", "cheque", "other"]);
const paymentPart = z.object({
  method: payment,
  amount: z.coerce.number().positive("Each part of a split payment must be more than zero").finite(),
});
const money = (label: string) => z.coerce.number().min(0, `${label} cannot be negative`).finite();
const optionalText = (max: number) => z.string().trim().max(max).optional();

const jobSchema = z.object({
  id: z.uuid().optional(),
  job_date: z.iso.date("Pick a valid date"),
  completed_date: z.iso.date("Pick a valid completion date").optional(),
  customer_name: optionalText(200),
  customer_phone: optionalText(50),
  vehicle_no: z.string().trim().toUpperCase().max(30).optional(),
  bike_model: optionalText(100),
  mileage: z
    .union([z.literal(""), z.coerce.number().int("Mileage must be a whole number").min(0, "Mileage cannot be negative")])
    .optional(),
  service_code: z.union([z.literal(""), z.enum(["free", "body", "full"])]).optional(),
  repair_description: optionalText(1000),
  repair_fee: money("Repair fee").default(0),
  discount: money("Discount").default(0),
  advance: money("Advance").default(0),
  advance_method: payment.optional(),
  advance_split: z.array(paymentPart).max(5).optional(),
  advance_date: z.iso
    .date("Pick a valid advance date")
    .refine((d) => d <= todayISO(), "The advance date cannot be in the future")
    .optional(),
  payment_method: payment,
  payment_split: z.array(paymentPart).max(5).optional(),
  note: optionalText(1000),
  parts: z
    .array(
      z.object({
        product_id: z.uuid(),
        quantity: z.coerce.number().int().positive("Part quantity must be at least 1"),
        unit_price: money("Part price"),
        is_warranty: z.boolean().default(false),
      }),
    )
    .max(100, "Too many parts on one job"),
});

export type JobInput = z.input<typeof jobSchema>;

function revalidate(id?: string) {
  revalidatePath("/jobs");
  if (id) revalidatePath(`/jobs/${id}`);
  revalidatePath("/products");
  revalidatePath("/reports");
  revalidatePath("/");
}

/** Saves a job. With `complete`, the parts are taken out of stock and the job is closed. */
export async function saveJob(input: JobInput, complete: boolean): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };

  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const { parts, ...job } = parsed.data;
  const { data, error } = await supabase.rpc("save_job", {
    p_job: { ...job, mileage: job.mileage === "" ? null : job.mileage },
    p_parts: parts,
    p_complete: complete,
  });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate(data as string);
  return { ok: true, id: data as string };
}

const uuid = z.uuid();

export async function reopenJob(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid job" };

  const { error } = await supabase.rpc("reopen_job", { p_job_id: id });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate(id);
  return { ok: true };
}

export async function deleteJob(id: string): Promise<ActionResult> {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid job" };

  const { error } = await supabase.rpc("delete_job", { p_job_id: id });
  if (error) return { ok: false, error: friendlyError(error.message) };

  revalidate(id);
  return { ok: true };
}
