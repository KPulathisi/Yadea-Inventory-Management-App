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

export type Role = "owner" | "admin" | "viewer";

/** The signed-in user's role, or null when they are not on the admins list. */
export async function getRole(supabase: ServerClient, email: string): Promise<Role | null> {
  if (!email) return null;
  const { data } = await supabase
    .from("admins")
    .select("role, is_owner")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  if (!data) return null;
  if (data.is_owner) return "owner";
  return data.role === "viewer" ? "viewer" : "admin";
}

/** For pages that only add or change data: view-only users are sent to the dashboard. */
export async function requireEditor() {
  const ctx = await requireUser();
  const role = await getRole(ctx.supabase, ctx.email);
  if (role === "viewer") redirect("/");
  return ctx;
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
    return "This product is used on jobs or purchases. Mark it inactive instead of deleting.";
  }
  if (message.includes("row-level security") || message.includes("Not authorized")) {
    return "Your account is not allowed to make changes (view-only or not in the admins list)";
  }
  return message;
}
