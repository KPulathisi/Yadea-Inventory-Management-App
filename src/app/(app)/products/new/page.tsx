import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { BulkProductsForm } from "./bulk-products-form";

export const metadata: Metadata = { title: "Add products" };

export default async function NewProductsPage() {
  await requireUser();
  return (
    <>
      <PageHeader
        title="Add products"
        description="Add as many products as you like, then save them all at once. The discount is what your supplier gives you when you buy (default 30%)."
      />
      <BulkProductsForm />
    </>
  );
}
