import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { ProductDialog } from "../../products/product-dialog";
import { PurchaseForm } from "./purchase-form";

export const metadata: Metadata = { title: "Stock in" };

export default async function NewPurchasePage() {
  const { supabase } = await requireUser();
  const products = (await getProducts(supabase)).filter((p) => p.is_active);

  return (
    <>
      <PageHeader
        title="Stock in (purchase)"
        description="Adds stock and updates the average cost of each product"
        actions={<ProductDialog label="New product" />}
      />
      <PurchaseForm products={products} today={todayISO()} />
    </>
  );
}
