import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireEditor } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { BulkTxnForm } from "./bulk-txn-form";

export const metadata: Metadata = { title: "Add income & expenses" };

export default async function NewTransactionsPage(props: PageProps<"/finance/new">) {
  await requireEditor();
  const params = await props.searchParams;
  const type = params.type === "income" ? "income" : "expense";

  return (
    <>
      <PageHeader
        title="Add income & expenses"
        description="Add as many entries as you like, then save them all at once. Each new row copies the type, date and payment method of the row above."
      />
      <BulkTxnForm defaultType={type} today={todayISO()} />
    </>
  );
}
