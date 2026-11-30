import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/data";
import { ProductDialog } from "./product-dialog";
import { ProductsTable } from "./products-table";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage(props: PageProps<"/products">) {
  const { supabase } = await requireUser();
  const [products, params] = await Promise.all([getProducts(supabase), props.searchParams]);

  return (
    <>
      <PageHeader
        title="Products & stock"
        description="Bikes, spare parts and accessories"
        actions={<ProductDialog />}
      />
      <ProductsTable products={products} initialLowOnly={params.stock === "low"} />
    </>
  );
}
