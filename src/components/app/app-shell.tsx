"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogOut, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { logout } from "@/app/login/actions";
import { LogoMark } from "./logo";
import { NAV_ITEMS, isActive } from "./nav-items";

function Brand({ name }: { name: string }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold">
      <LogoMark />
      <span className="truncate">{name}</span>
    </Link>
  );
}

function NavList({
  pathname,
  isMainAdmin,
  onNavigate,
}: {
  pathname: string;
  isMainAdmin: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav className="grid gap-1">
      {NAV_ITEMS.filter((item) => isMainAdmin || !item.mainAdminOnly).map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <item.icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AccountFooter({ email, viewOnly }: { email: string; viewOnly: boolean }) {
  return (
    <div className="mt-auto grid gap-1 border-t pt-3">
      <p className="truncate px-3 text-xs text-muted-foreground" title={email}>
        {email}
      </p>
      {viewOnly && <p className="px-3 text-xs font-medium text-amber-700 dark:text-amber-400">View only</p>}
      <form action={logout}>
        <Button
          type="submit"
          variant="ghost"
          className="h-10 w-full justify-start gap-3 px-3 text-muted-foreground"
        >
          <LogOut className="size-4" />
          Sign out
        </Button>
      </form>
    </div>
  );
}

export function AppShell({
  shopName,
  email,
  isMainAdmin,
  viewOnly = false,
  children,
}: {
  shopName: string;
  email: string;
  isMainAdmin: boolean;
  /** Signed in as a view-only user: shows a banner, and add/edit buttons are hidden. */
  viewOnly?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-card p-4 md:flex">
        <Brand name={shopName} />
        <NavList pathname={pathname} isMainAdmin={isMainAdmin} />
        <AccountFooter email={email} viewOnly={viewOnly} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b bg-card/95 px-4 backdrop-blur md:hidden">
        <Brand name={shopName} />
        <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </Button>
      </header>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-72 p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <NavList pathname={pathname} isMainAdmin={isMainAdmin} onNavigate={() => setOpen(false)} />
          <AccountFooter email={email} viewOnly={viewOnly} />
        </SheetContent>
      </Sheet>

      <main className="pb-safe min-w-0">
        <div className="mx-auto w-full max-w-6xl p-4 md:p-8">
          {viewOnly && (
            <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              You are signed in as a view-only user. You can see everything but cannot make changes.
            </p>
          )}
          {children}
        </div>
      </main>

      {/* Mobile bottom tabs */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-card/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {NAV_ITEMS.filter((i) => i.mobileTab).map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <item.icon className="size-5" />
              {item.short}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
