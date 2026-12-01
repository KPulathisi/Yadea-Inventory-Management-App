import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

/**
 * Supabase client with the project's SECRET key (bypasses RLS and can manage logins).
 * Server-only. Use it ONLY after checking that the caller is the main admin, and only
 * for auth.admin calls (creating, deleting and updating logins). Table reads and
 * writes go through the signed-in user's client so RLS still applies.
 * Returns null when SUPABASE_SECRET_KEY is not configured.
 */
export function createAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Every login in the project (a small shop has a handful, so paging is cheap). */
export async function listAllUsers(admin: SupabaseClient): Promise<User[]> {
  const perPage = 200;
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < perPage) return users;
  }
}

export async function findUserByEmail(admin: SupabaseClient, email: string): Promise<User | null> {
  const target = email.trim().toLowerCase();
  const users = await listAllUsers(admin);
  return users.find((u) => u.email?.toLowerCase() === target) ?? null;
}
