import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { Pos } from "./pos";

export const metadata: Metadata = { title: "New sale" };

export default async function NewSalePage() {
  const { supabase } = await requireUser();
  const products = (await getProducts(supabase)).filter((p) => p.is_active);

  return <Pos products={products} today={todayISO()} />;
}
