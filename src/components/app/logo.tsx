import Image from "next/image";
import { cn } from "@/lib/utils";
import logoMark from "@/assets/logo-mark.png";

/*
 * Brand artwork: src/assets/logo-mark.png is the round mechanic badge (orange ring,
 * transparent outside the circle). The browser-tab / home-screen icons in src/app/
 * are the same badge. Brand orange: #f1642e (buttons use the deeper #c94512 so
 * white text on them stays readable).
 */

/** Round badge for small spots (sidebar, mobile header). Size set via className. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <Image
      src={logoMark}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      priority
      className={cn("size-9 shrink-0 rounded-full ring-1 ring-border", className)}
    />
  );
}

/** Large badge for the login page. Size set via className. */
export function LogoFull({ className }: { className?: string }) {
  return (
    <Image
      src={logoMark}
      alt="Yadea Inventory"
      priority
      className={cn("size-28 rounded-full shadow-sm ring-1 ring-border", className)}
    />
  );
}
