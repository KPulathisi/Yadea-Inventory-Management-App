import Image from "next/image";
import { cn } from "@/lib/utils";
import logoFull from "@/assets/logo-full.png";
import logoMark from "@/assets/logo-mark.png";

/*
 * Brand artwork: src/assets/*.png were cut from public/logo.webp (white background
 * made transparent). The browser-tab / home-screen icons in src/app/ use the same
 * symbol in white on the logo blue (#123d95).
 */

/** The bike + arrow symbol, for small spots (sidebar, mobile header). Height set via className. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <Image
      src={logoMark}
      alt={title ?? ""}
      aria-hidden={title ? undefined : true}
      priority
      className={cn("h-8 w-auto shrink-0", className)}
    />
  );
}

/** Symbol + "Yadea Inventory" wordmark, for the login page. Width set via className. */
export function LogoFull({ className }: { className?: string }) {
  return <Image src={logoFull} alt="Yadea Inventory" priority className={cn("h-auto w-48", className)} />;
}
