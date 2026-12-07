"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, KeyRound, Plus, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/app/ui-bits";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addAdmin, grantAccess, setAdminPassword, setAdminRole, type AdminRole } from "./actions";

function PasswordInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        required
        minLength={8}
        maxLength={72}
        autoComplete="new-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 pr-11"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((v) => !v)}
        className="absolute top-1/2 right-0.5 -translate-y-1/2 text-muted-foreground"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </Button>
    </div>
  );
}

type AdminRow = { key: string; email: string; password: string; error?: string };

const MAX_ADMIN_ROWS = 10;
let seq = 0;
const newAdminRow = (): AdminRow => ({ key: `a${++seq}`, email: "", password: "" });

/** Add one or more admins (email + password each). Each is saved on its own. */
export function AddAdminDialog({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AdminRow[]>(() => [newAdminRow()]);
  const [role, setRole] = useState<AdminRole>("admin");
  const [pending, startTransition] = useTransition();

  function onOpenChange(next: boolean) {
    if (next) {
      setRows([newAdminRow()]);
      setRole("admin");
    }
    setOpen(next);
  }

  function update(key: string, patch: Partial<AdminRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch, error: undefined } : r)));
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const emails = rows.map((r) => r.email.trim().toLowerCase());
    const dupe = emails.findIndex((m, i) => emails.indexOf(m) !== i);
    if (dupe >= 0) {
      setRows((prev) => prev.map((r, i) => (i === dupe ? { ...r, error: "This email is already in the list above" } : r)));
      return;
    }

    startTransition(async () => {
      // Logins can't be created all-or-nothing, so each admin is added on its own.
      // Added rows disappear; rows that failed stay with their error to fix and retry.
      const failed: AdminRow[] = [];
      let added = 0;
      for (const row of rows) {
        const res = await addAdmin({ email: row.email, password: row.password, role });
        if (res.ok) {
          added++;
          if (res.warning) toast.warning(`${row.email}: ${res.warning}`);
        } else {
          failed.push({ ...row, error: res.error });
        }
      }

      if (added) toast.success(added === 1 ? "User added" : `${added} users added`);
      if (failed.length === 0) {
        setOpen(false);
        return;
      }
      toast.error(failed.length === 1 ? "1 user was not added" : `${failed.length} users were not added`);
      setRows(failed);
    });
  }

  return (
    <>
      <Button className="h-10 w-full sm:w-auto" onClick={() => onOpenChange(true)} disabled={disabled}>
        <UserPlus /> Add users
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add users</DialogTitle>
            <DialogDescription>
              Share each email and password with them yourself; no email is sent.
            </DialogDescription>
          </DialogHeader>

          <form id="add-admins-form" onSubmit={onSubmit} className="grid gap-3">
            <div role="radiogroup" aria-label="Access" className="grid grid-cols-2 gap-2">
              {(
                [
                  ["admin", "Admin", "Can use every part of the app"],
                  ["viewer", "View only", "Can see everything, cannot change anything"],
                ] as const
              ).map(([value, label, hint]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={role === value}
                  onClick={() => setRole(value)}
                  className={cn(
                    "rounded-lg border p-3 text-left text-sm",
                    role === value ? "border-primary bg-primary/5 ring-3 ring-primary/20" : "hover:bg-muted/50",
                  )}
                >
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </button>
              ))}
            </div>
            {rows.map((r, i) => (
              <div
                key={r.key}
                className={cn("grid gap-3 rounded-lg border p-3", r.error && "border-destructive ring-3 ring-destructive/20")}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">User {i + 1}</span>
                  {rows.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove admin ${i + 1}`}
                      disabled={pending}
                      onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                      className="-my-1 -mr-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
                {r.error && <p className="text-sm font-medium text-destructive">{r.error}</p>}
                <Field label="Email" htmlFor={`${r.key}-email`}>
                  <Input
                    id={`${r.key}-email`}
                    type="email"
                    required
                    autoComplete="off"
                    inputMode="email"
                    value={r.email}
                    onChange={(e) => update(r.key, { email: e.target.value })}
                    placeholder="name@example.com"
                    className="h-10"
                  />
                </Field>
                <Field label="Password" htmlFor={`${r.key}-password`} hint="At least 8 characters.">
                  <PasswordInput
                    id={`${r.key}-password`}
                    value={r.password}
                    onChange={(password) => update(r.key, { password })}
                  />
                </Field>
              </div>
            ))}
            {rows.length < MAX_ADMIN_ROWS && (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={pending}
                onClick={() => setRows((prev) => [...prev, newAdminRow()])}
              >
                <Plus /> Add another admin
              </Button>
            )}
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="add-admins-form" className="h-10" disabled={pending}>
              {pending ? "Saving…" : rows.length === 1 ? "Add user" : `Add ${rows.length} users`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Set the password of an existing admin (creates the login if they have none). */
function PasswordDialog({ email, trigger }: { email: string; trigger: (open: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const formId = `password-form-${email}`;

  function onOpenChange(next: boolean) {
    if (next) setPassword("");
    setOpen(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await setAdminPassword({ email, password });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.warning) toast.warning(res.warning);
      else toast.success("Password updated");
      setOpen(false);
    });
  }

  return (
    <>
      {trigger(() => onOpenChange(true))}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Set password</DialogTitle>
            <DialogDescription>New password for {email}. Share it with them yourself; no email is sent.</DialogDescription>
          </DialogHeader>

          <form id={formId} onSubmit={onSubmit} className="grid gap-4">
            <Field label="Password" htmlFor={`${formId}-password`} hint="At least 8 characters.">
              <PasswordInput id={`${formId}-password`} value={password} onChange={setPassword} />
            </Field>
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form={formId} className="h-10" disabled={pending}>
              {pending ? "Saving…" : "Save password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SetPasswordDialog({ email, hasLogin }: { email: string; hasLogin: boolean }) {
  const label = hasLogin ? "Set password" : "Create login";
  return (
    <PasswordDialog
      email={email}
      trigger={(open) => (
        <Button variant="outline" size="sm" className="h-9" onClick={open}>
          <KeyRound /> {label}
        </Button>
      )}
    />
  );
}

export function GrantAccessButton({ userId }: { userId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-9"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res: ActionResult = await grantAccess(userId);
          if (res.ok) toast.success("Admin access given");
          else toast.error(res.error);
        })
      }
    >
      <ShieldCheck /> {pending ? "Saving…" : "Give admin access"}
    </Button>
  );
}

/** Switches a user between admin and view-only. */
export function RoleButton({ email, role }: { email: string; role: AdminRole }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next: AdminRole = role === "viewer" ? "admin" : "viewer";
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-9"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await setAdminRole(email, next);
          if (res.ok) {
            toast.success(next === "viewer" ? "Changed to view only" : "Changed to admin");
            router.refresh();
          } else toast.error(res.error);
        })
      }
    >
      {pending ? "Saving…" : next === "viewer" ? "Make view only" : "Make admin"}
    </Button>
  );
}
