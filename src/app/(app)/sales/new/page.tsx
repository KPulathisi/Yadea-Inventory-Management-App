import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { SaleForm } from "./sale-form";

export const metadata: Metadata = { title: "New sale" };

export default async function NewSalePage() {
  const { supabase } = await requireUser();
  const products = (await getProducts(supabase)).filter((p) => p.is_active);

  return (
    <>
      <PageHeader title="New sale" description="Stock is deducted and revenue recorded automatically" />
      <SaleForm products={products} today={todayISO()} />
    </>
  );
}
