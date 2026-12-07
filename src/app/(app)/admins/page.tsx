import type { Metadata } from "next";
import type { User } from "@supabase/supabase-js";
import { TriangleAlert, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfirmDelete } from "@/components/app/confirm-delete";
import { PageHeader, SectionCard } from "@/components/app/ui-bits";
import { requireMainAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createAdminClient, listAllUsers } from "@/lib/supabase/admin";
import { deleteLogin, removeAdmin } from "./actions";
import { AddAdminDialog, GrantAccessButton, RoleButton, SetPasswordDialog } from "./admin-dialogs";

export const metadata: Metadata = { title: "Admins" };

type AdminRow = { email: string; is_owner: boolean; role: "admin" | "viewer"; created_at: string };

function lastSignIn(user: User | undefined) {
  if (!user) return "No login yet";
  return user.last_sign_in_at ? `Last signed in ${formatDateTime(user.last_sign_in_at)}` : "Never signed in";
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export default async function AdminsPage() {
  const { supabase, email: myEmail } = await requireMainAdmin();
  const me = myEmail.toLowerCase();

  const { data, error } = await supabase
    .from("admins")
    .select("email, is_owner, role, created_at")
    .order("is_owner", { ascending: false })
    .order("email");
  const admins = (data ?? []) as AdminRow[];

  // Logins live in Supabase Auth, which needs the secret key to read.
  const adminClient = createAdminClient();
  let users: User[] = [];
  let usersError: string | null = null;
  if (adminClient) {
    try {
      users = await listAllUsers(adminClient);
    } catch (e) {
      usersError = e instanceof Error ? e.message : "Could not load logins";
    }
  }
  const canManage = Boolean(adminClient) && !usersError;

  const userByEmail = new Map(users.map((u) => [u.email?.toLowerCase() ?? "", u]));
  const adminEmails = new Set(admins.map((a) => a.email));
  const loginsWithoutAccess = users.filter((u) => !adminEmails.has(u.email?.toLowerCase() ?? ""));

  return (
    <>
      <PageHeader
        title="Admins & users"
        description="Admins can use every part of the app. View-only users can see everything but cannot change anything. Only you, the main admin, can see this page."
        actions={<AddAdminDialog disabled={!canManage} />}
      />

      {!adminClient && (
        <Notice>
          Adding and removing admins needs the <strong>SUPABASE_SECRET_KEY</strong> GitHub secret. Add it (Supabase
          → Project Settings → API Keys → Secret keys) and run the deploy workflow again. See README → “Adding another
          admin”.
        </Notice>
      )}
      {usersError && <Notice>Could not load logins from Supabase: {usersError}</Notice>}
      {error && <Notice>Could not load admins: {error.message}</Notice>}

      <SectionCard title={`Users (${admins.length})`}>
        <ul className="divide-y">
          {admins.map((a) => {
            const user = userByEmail.get(a.email);
            const isMe = a.email === me;
            return (
              <li key={a.email} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-medium" title={a.email}>
                      {a.email}
                    </span>
                    {a.is_owner ? (
                      <Badge>Main admin</Badge>
                    ) : a.role === "viewer" ? (
                      <Badge variant="outline">View only</Badge>
                    ) : (
                      <Badge variant="secondary">Admin</Badge>
                    )}
                    {isMe && <Badge variant="secondary">You</Badge>}
                    {canManage && !user && <Badge variant="destructive">No login</Badge>}
                  </div>
                  {canManage && <p className="mt-0.5 text-xs text-muted-foreground">{lastSignIn(user)}</p>}
                </div>
                {canManage && (
                  <div className="flex shrink-0 items-center gap-1">
                    {!a.is_owner && !isMe && <RoleButton email={a.email} role={a.role} />}
                    <SetPasswordDialog email={a.email} hasLogin={Boolean(user)} />
                    {!a.is_owner && !isMe && (
                      <ConfirmDelete
                        title={`Remove ${a.email}?`}
                        description="They lose access straight away and their login is deleted. Jobs, purchases and other records they entered stay."
                        label="Remove admin"
                        successMessage="Admin removed"
                        action={removeAdmin.bind(null, a.email)}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </SectionCard>

      {canManage && loginsWithoutAccess.length > 0 && (
        <SectionCard title="Logins without access" className="mt-6">
          <p className="border-b px-4 py-3 text-sm text-muted-foreground">
            These logins can sign in but see no data, because they are not admins. Give them access or delete them.
          </p>
          <ul className="divide-y">
            {loginsWithoutAccess.map((u) => (
              <li key={u.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <UserX className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium" title={u.email}>
                      {u.email || u.phone || u.id}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{lastSignIn(u)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {u.email && <GrantAccessButton userId={u.id} />}
                  <ConfirmDelete
                    title={`Delete login ${u.email ?? ""}?`}
                    description="This login is removed from Supabase and can no longer sign in."
                    label="Delete login"
                    successMessage="Login deleted"
                    action={deleteLogin.bind(null, u.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <p className="mt-6 text-xs text-muted-foreground">
        To make someone else the main admin, change the ADMIN_EMAIL GitHub secret and run the deploy workflow. You will
        stay a normal admin.
      </p>
    </>
  );
}
