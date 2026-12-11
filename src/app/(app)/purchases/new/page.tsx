import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireEditor } from "@/lib/auth";
import { getProducts, getSettings } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { ProductDialog } from "../../products/product-dialog";
import { PurchaseForm } from "./purchase-form";

export const metadata: Metadata = { title: "Stock in" };

export default async function NewPurchasePage() {
  const { supabase } = await requireEditor();
  const [all, settings] = await Promise.all([getProducts(supabase), getSettings(supabase)]);
  const products = all.filter((p) => p.is_active);

  return (
    <>
      <PageHeader
        title="Stock in (purchase)"
        description="Adds stock and updates the average cost. Parts ordered for open jobs show up there as in stock once saved. If you only pay an advance now, choose Advance only: the stock is added when it arrives."
        actions={<ProductDialog label="New product" defaultDiscount={settings.purchaseDiscountPct} />}
      />
      <PurchaseForm products={products} today={todayISO()} defaultDiscount={settings.purchaseDiscountPct} />
    </>
  );
}
