import type { Metadata } from "next";
import { EditOnly } from "@/components/app/role-context";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getProducts } from "@/lib/data";
import { cn } from "@/lib/utils";
import { ProductsTable } from "./products-table";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage(props: PageProps<"/products">) {
  const { supabase } = await requireUser();
  const [products, params] = await Promise.all([getProducts(supabase), props.searchParams]);

  return (
    <>
      <PageHeader
        title="Products & stock"
        description="Spare parts and accessories. Stock goes down when parts are used on completed jobs."
        actions={
          <EditOnly>
            <Link href="/products/new" className={cn(buttonVariants(), "h-10 w-full sm:w-auto")}>
              <Plus /> Add products
            </Link>
          </EditOnly>
        }
      />
      <ProductsTable products={products} initialLowOnly={params.stock === "low"} />
    </>
  );
}
