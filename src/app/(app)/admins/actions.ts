"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { friendlyError, getAuthedClient, isMainAdmin } from "@/lib/auth";
import { createAdminClient, findUserByEmail } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/types";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters");

const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema });
const roleSchema = z.enum(["admin", "viewer"]);
export type AdminRole = z.infer<typeof roleSchema>;
const userIdSchema = z.uuid();

/**
 * Every action re-checks, on the server, that the caller is the main admin before
 * touching anything. The returned `supabase` is the caller's own client (RLS applies
 * to the admins table); `admin` holds the secret key and is used only for logins.
 */
async function mainAdminContext() {
  const supabase = await getAuthedClient();
  if (!supabase) return { ok: false, error: "Please sign in again" } as const;
  if (!(await isMainAdmin(supabase))) return { ok: false, error: "Only the main admin can manage admins" } as const;
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: "SUPABASE_SECRET_KEY is not set up yet (see README)" } as const;
  const { data } = await supabase.auth.getClaims();
  const myEmail = String(data?.claims.email ?? "").toLowerCase();
  return { ok: true, supabase, admin, myEmail } as const;
}

async function isAllowlisted(
  supabase: NonNullable<Awaited<ReturnType<typeof getAuthedClient>>>,
  email: string,
) {
  const { data, error } = await supabase.from("admins").select("email, is_owner").eq("email", email).maybeSingle();
  if (error) throw new Error(friendlyError(error.message));
  return data as { email: string; is_owner: boolean } | null;
}

function done(result: ActionResult = { ok: true }): ActionResult {
  revalidatePath("/admins");
  return result;
}

function failure(e: unknown): ActionResult {
  return { ok: false, error: e instanceof Error ? friendlyError(e.message) : "Something went wrong" };
}

/** Creates the login (or resets the password of an existing one) and gives it admin or view-only access. */
export async function addAdmin(input: { email: string; password: string; role?: AdminRole }): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };

  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  const role = roleSchema.catch("admin").parse(input.role);

  try {
    if (await isAllowlisted(ctx.supabase, email)) {
      return { ok: false, error: "This email already has access. Use “Set password” to change its password." };
    }

    const existing = await findUserByEmail(ctx.admin, email);
    let createdId: string | null = null;
    if (existing) {
      const { error } = await ctx.admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
      if (error) return { ok: false, error: error.message };
    } else {
      const { data, error } = await ctx.admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return { ok: false, error: error.message };
      createdId = data.user.id;
    }

    const { error: insertError } = await ctx.supabase.from("admins").insert({ email, role });
    if (insertError) {
      if (createdId) await ctx.admin.auth.admin.deleteUser(createdId);
      return { ok: false, error: friendlyError(insertError.message) };
    }

    return done(
      existing
        ? {
            ok: true,
            warning: `This email already had a login. It now has ${role === "viewer" ? "view-only" : "admin"} access and the password you entered.`,
          }
        : { ok: true },
    );
  } catch (e) {
    return failure(e);
  }
}

/** Sets a new password for an admin. Creates the login if the admin has none yet. */
export async function setAdminPassword(input: { email: string; password: string }): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };

  const parsed = credentialsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;

  try {
    if (!(await isAllowlisted(ctx.supabase, email))) return { ok: false, error: "This email is not an admin" };

    const user = await findUserByEmail(ctx.admin, email);
    const { error } = user
      ? await ctx.admin.auth.admin.updateUserById(user.id, { password, email_confirm: true })
      : await ctx.admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) return { ok: false, error: error.message };
    return done();
  } catch (e) {
    return failure(e);
  }
}

/** Removes admin access and deletes the login. The main admin cannot be removed. */
export async function removeAdmin(email: string): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };

  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: "Invalid email" };
  const target = parsed.data;
  if (target === ctx.myEmail) return { ok: false, error: "You cannot remove yourself" };

  try {
    const row = await isAllowlisted(ctx.supabase, target);
    if (!row) return { ok: false, error: "This email is not an admin" };
    if (row.is_owner) return { ok: false, error: "The main admin cannot be removed here" };

    // Access goes first: even if deleting the login fails, they can no longer see any data.
    const { data: removed, error } = await ctx.supabase.from("admins").delete().eq("email", target).select("email");
    if (error) return { ok: false, error: friendlyError(error.message) };
    if (!removed?.length) return { ok: false, error: "Could not remove this admin" };

    const user = await findUserByEmail(ctx.admin, target);
    if (user) {
      const { error: deleteError } = await ctx.admin.auth.admin.deleteUser(user.id);
      if (deleteError) {
        return done({
          ok: true,
          warning: `Access removed, but the login could not be deleted: ${deleteError.message}`,
        });
      }
    }
    return done();
  } catch (e) {
    return failure(e);
  }
}

/** Switches someone (not the main admin) between admin and view-only. */
export async function setAdminRole(email: string, role: AdminRole): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const parsedEmail = emailSchema.safeParse(email);
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedEmail.success || !parsedRole.success) return { ok: false, error: "Invalid request" };
  if (parsedEmail.data === ctx.myEmail) return { ok: false, error: "You cannot change your own access" };

  const { data, error } = await ctx.supabase
    .from("admins")
    .update({ role: parsedRole.data })
    .eq("email", parsedEmail.data)
    .eq("is_owner", false)
    .select("email");
  if (error) return { ok: false, error: friendlyError(error.message) };
  if (!data?.length) return { ok: false, error: "Could not change this user's access" };
  return done();
}

/** Gives admin access to an existing login that is not on the allowlist. */
export async function grantAccess(userId: string): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  if (!userIdSchema.safeParse(userId).success) return { ok: false, error: "Invalid login" };

  const { data, error } = await ctx.admin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) return { ok: false, error: error?.message ?? "Login not found" };

  const { error: insertError } = await ctx.supabase.from("admins").insert({ email: data.user.email.toLowerCase() });
  if (insertError) {
    if (insertError.message.includes("duplicate key")) return done();
    return { ok: false, error: friendlyError(insertError.message) };
  }
  return done();
}

/** Deletes a login that has no admin access. Admins are removed with removeAdmin instead. */
export async function deleteLogin(userId: string): Promise<ActionResult> {
  const ctx = await mainAdminContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  if (!userIdSchema.safeParse(userId).success) return { ok: false, error: "Invalid login" };

  try {
    const { data, error } = await ctx.admin.auth.admin.getUserById(userId);
    if (error || !data.user) return { ok: false, error: error?.message ?? "Login not found" };
    const email = data.user.email?.toLowerCase() ?? "";
    if (email && (await isAllowlisted(ctx.supabase, email))) {
      return { ok: false, error: "This login belongs to an admin. Remove the admin instead." };
    }

    const { error: deleteError } = await ctx.admin.auth.admin.deleteUser(userId);
    if (deleteError) return { ok: false, error: deleteError.message };
    return done();
  } catch (e) {
    return failure(e);
  }
}
