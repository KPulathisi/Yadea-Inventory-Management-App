import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Truck,
  Wallet,
  FileBarChart,
  UserCog,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  short: string;
  icon: LucideIcon;
  mobileTab: boolean;
  /** Shown only to the main admin (ADMIN_EMAIL owner). */
  mainAdminOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", short: "Home", icon: LayoutDashboard, mobileTab: true },
  { href: "/sales", label: "Sales", short: "Sales", icon: ShoppingCart, mobileTab: true },
  { href: "/products", label: "Products & stock", short: "Stock", icon: Package, mobileTab: true },
  { href: "/purchases", label: "Purchases (stock in)", short: "Purchases", icon: Truck, mobileTab: false },
  { href: "/finance", label: "Income & expenses", short: "Money", icon: Wallet, mobileTab: true },
  { href: "/reports", label: "Reports", short: "Reports", icon: FileBarChart, mobileTab: true },
  { href: "/admins", label: "Admins", short: "Admins", icon: UserCog, mobileTab: false, mainAdminOnly: true },
];

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
