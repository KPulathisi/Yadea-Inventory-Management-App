import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireEditor } from "@/lib/auth";
import { getProducts, getSettings } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { JobForm } from "../job-form";

export const metadata: Metadata = { title: "New job" };

export default async function NewJobPage() {
  const { supabase } = await requireEditor();
  const [products, settings] = await Promise.all([getProducts(supabase), getSettings(supabase)]);

  return (
    <>
      <PageHeader title="New job" description="Service, repair and parts in one job card" />
      <JobForm products={products} settings={settings} today={todayISO()} />
    </>
  );
}
