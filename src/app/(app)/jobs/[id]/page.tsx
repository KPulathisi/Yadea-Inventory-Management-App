import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/app/ui-bits";
import { ProductThumb } from "@/components/app/product-thumb";
import { ReadOnlyFieldset } from "@/components/app/role-context";
import { requireUser } from "@/lib/auth";
import { paymentText } from "@/lib/constants";
import { getJob, getProducts, getSettings } from "@/lib/data";
import { formatDate, money, todayISO } from "@/lib/format";
import { jobBalance, jobProfit, jobState, serviceLabel } from "@/lib/job-model";
import { cn } from "@/lib/utils";
import { JobActions } from "../job-actions";
import { JobForm } from "../job-form";
import { JobStateBadge } from "../job-list";

export const metadata: Metadata = { title: "Job" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function JobPage(props: PageProps<"/jobs/[id]">) {
  const { supabase } = await requireUser();
  const { id } = await props.params;
  if (!UUID_RE.test(id)) notFound();
  const job = await getJob(supabase, id);
  if (!job) notFound();

  const back = (
    <Link href="/jobs" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> Jobs
    </Link>
  );
  const title = `Job #${job.job_no}${job.vehicle_no ? ` · ${job.vehicle_no}` : ""}`;

  if (job.status === "open") {
    const [products, settings] = await Promise.all([getProducts(supabase), getSettings(supabase)]);
    return (
      <>
        {back}
        <PageHeader
          title={title}
          description={`Opened ${formatDate(job.job_date)}`}
          actions={
            <>
              <JobStateBadge state={jobState(job)} />
              <JobActions id={job.id} completed={false} />
            </>
          }
        />
        <ReadOnlyFieldset>
          <JobForm job={job} products={products} settings={settings} today={todayISO()} />
        </ReadOnlyFieldset>
      </>
    );
  }

  const balance = jobBalance(job);
  const profit = jobProfit(job);

  return (
    <>
      {back}
      <PageHeader
        title={title}
        description={`Completed ${formatDate(job.completed_date ?? job.job_date)} · opened ${formatDate(job.job_date)}`}
        actions={
          <>
            <JobStateBadge state="completed" />
            <JobActions id={job.id} completed />
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="grid min-w-0 gap-4">
          <SectionCard title="Vehicle & customer">
            <dl className="grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-3">
              <Item label="Vehicle no." value={job.vehicle_no} mono />
              <Item label="Model" value={job.bike_model} />
              <Item label="Mileage" value={job.mileage != null ? `${job.mileage.toLocaleString("en-LK")} km` : null} />
              <Item label="Customer" value={job.customer_name} />
              <Item label="Phone" value={job.customer_phone} />
            </dl>
          </SectionCard>

          <SectionCard title="Work done">
            <ul className="divide-y text-sm">
              {job.service_code && (
                <li className="flex justify-between gap-3 px-4 py-3">
                  <span className="font-medium">{serviceLabel(job.service_code)}</span>
                  <span className="tabular-nums">{Number(job.service_fee) === 0 ? "Free" : money(job.service_fee)}</span>
                </li>
              )}
              {(Number(job.repair_fee) > 0 || job.repair_description) && (
                <li className="flex justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="font-medium">Repair</span>
                    {job.repair_description && (
                      <span className="block whitespace-pre-line text-muted-foreground">{job.repair_description}</span>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums">{money(job.repair_fee)}</span>
                </li>
              )}
              {job.job_parts.map((p) => (
                <li key={p.id} className={cn("flex items-center gap-3 px-4 py-3", p.is_warranty && "bg-sky-50/60 dark:bg-sky-950/20")}>
                  {p.products && <ProductThumb product={p.products} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.products?.name ?? "Deleted product"}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {p.quantity} × {p.is_warranty ? "free" : money(p.unit_price)} · cost {money(p.quantity * Number(p.unit_cost))}
                    </span>
                    {p.is_warranty && (
                      <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-300">
                        <ShieldCheck className="size-3" /> Warranty claim
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums">{money(p.line_total)}</span>
                </li>
              ))}
            </ul>
          </SectionCard>

          {job.note && (
            <SectionCard title="Note">
              <p className="p-4 text-sm whitespace-pre-line">{job.note}</p>
            </SectionCard>
          )}
        </div>

        <SectionCard title="Bill" className="lg:sticky lg:top-8">
          <dl className="grid gap-1.5 p-4 text-sm">
            <Line label="Service" value={money(job.service_fee)} />
            <Line label="Repair fee" value={money(job.repair_fee)} />
            <Line label="Parts" value={money(job.parts_total)} />
            {Number(job.discount) > 0 && <Line label="Discount" value={`−${money(job.discount)}`} />}
            <div className="mt-1 flex items-baseline justify-between border-t pt-2">
              <dt className="text-base font-semibold">Total</dt>
              <dd className="text-2xl font-bold tabular-nums">{money(job.total)}</dd>
            </div>
            {Number(job.advance) > 0 && (
              <Line
                label={`Advance (${paymentText(job.advance_method, job.advance_split)}${job.advance_date ? `, ${formatDate(job.advance_date)}` : ""})`}
                value={money(job.advance)}
              />
            )}
            {balance > 0 && <Line label={`Paid on completion (${paymentText(job.payment_method, job.payment_split)})`} value={money(balance)} />}
            <div className="mt-2 grid gap-1 border-t pt-2 text-xs text-muted-foreground">
              <Line label="Cost of parts sold" value={money(job.parts_cost)} />
              {Number(job.warranty_cost) > 0 && <Line label="Warranty parts (our cost)" value={money(job.warranty_cost)} />}
              <div className="flex justify-between font-medium text-foreground">
                <dt>Gross profit</dt>
                <dd className={cn("tabular-nums", profit >= 0 ? "text-emerald-600" : "text-rose-600")}>{money(profit)}</dd>
              </div>
            </div>
          </dl>
        </SectionCard>
      </div>
    </>
  );
}

function Item({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate font-medium", mono && "font-mono")}>{value || "-"}</dd>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
