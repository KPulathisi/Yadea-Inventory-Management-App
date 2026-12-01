import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** For pages/layouts: redirects to /login when not signed in. */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { supabase, email: (data.claims.email as string | undefined) ?? "" };
}

/** For server actions: returns null instead of redirecting. */
export async function getAuthedClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  return supabase;
}

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** True when the signed-in user is the main admin (the ADMIN_EMAIL owner). */
export async function isMainAdmin(supabase: ServerClient) {
  const { data, error } = await supabase.rpc("is_owner");
  return !error && data === true;
}

/** For main-admin-only pages: everyone else is sent to the dashboard. */
export async function requireMainAdmin() {
  const ctx = await requireUser();
  if (!(await isMainAdmin(ctx.supabase))) redirect("/");
  return ctx;
}

/** Turns Postgres/Supabase errors into readable messages. */
export function friendlyError(message: string | undefined) {
  if (!message) return "Something went wrong";
  if (message.includes("duplicate key") && message.includes("sku")) {
    return "Another product already uses this SKU";
  }
  if (message.includes("foreign key constraint") || message.includes("still referenced")) {
    return "This product has sales or purchases recorded. Mark it inactive instead of deleting.";
  }
  if (message.includes("row-level security")) {
    return "Your account is not allowed to make changes (not in the admins list)";
  }
  return message;
}
