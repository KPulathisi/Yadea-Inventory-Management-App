"use client";

import { useState, useTransition } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, UserPlus } from "lucide-react";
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
import { addAdmin, grantAccess, setAdminPassword } from "./actions";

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

/** Add a new admin (email + password), or set the password of an existing one. */
function CredentialsDialog({
  mode,
  email: fixedEmail,
  trigger,
}: {
  mode: "add" | "password";
  email?: string;
  trigger: (open: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();
  const isAdd = mode === "add";
  const formId = isAdd ? "add-admin-form" : `password-form-${fixedEmail}`;

  function onOpenChange(next: boolean) {
    if (next) {
      setEmail("");
      setPassword("");
    }
    setOpen(next);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = isAdd
        ? await addAdmin({ email, password })
        : await setAdminPassword({ email: fixedEmail ?? "", password });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.warning) toast.warning(res.warning);
      else toast.success(isAdd ? "Admin added" : "Password updated");
      setOpen(false);
    });
  }

  return (
    <>
      {trigger(() => onOpenChange(true))}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isAdd ? "Add admin" : "Set password"}</DialogTitle>
            <DialogDescription>
              {isAdd
                ? "They will be able to use every part of the app. Share the email and password with them yourself; no email is sent."
                : `New password for ${fixedEmail}. Share it with them yourself; no email is sent.`}
            </DialogDescription>
          </DialogHeader>

          <form id={formId} onSubmit={onSubmit} className="grid gap-4">
            {isAdd && (
              <Field label="Email" htmlFor="admin-email">
                <Input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="off"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-10"
                />
              </Field>
            )}
            <Field label="Password" htmlFor={`${formId}-password`} hint="At least 8 characters.">
              <PasswordInput id={`${formId}-password`} value={password} onChange={setPassword} />
            </Field>
          </form>

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form={formId} className="h-10" disabled={pending}>
              {pending ? "Saving…" : isAdd ? "Add admin" : "Save password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AddAdminDialog({ disabled }: { disabled?: boolean }) {
  return (
    <CredentialsDialog
      mode="add"
      trigger={(open) => (
        <Button className="h-10 w-full sm:w-auto" onClick={open} disabled={disabled}>
          <UserPlus /> Add admin
        </Button>
      )}
    />
  );
}

export function SetPasswordDialog({ email, hasLogin }: { email: string; hasLogin: boolean }) {
  const label = hasLogin ? "Set password" : "Create login";
  return (
    <CredentialsDialog
      mode="password"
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
