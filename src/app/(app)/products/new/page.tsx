import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireEditor } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { BulkProductsForm } from "./bulk-products-form";

export const metadata: Metadata = { title: "Add products" };

export default async function NewProductsPage() {
  const { supabase } = await requireEditor();
  const settings = await getSettings(supabase);
  return (
    <>
      <PageHeader
        title="Add products"
        description="Spare parts and accessories. Name, part no. and a photo are enough; add stock later under Purchases, or enter what you have now."
      />
      <BulkProductsForm defaultDiscount={settings.purchaseDiscountPct} today={todayISO()} />
    </>
  );
}
