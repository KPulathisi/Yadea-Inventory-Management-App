import type { Metadata } from "next";
import { EditOnly } from "@/components/app/role-context";
import Link from "next/link";
import { ClipboardList, Plus, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MonthFilter } from "@/components/app/month-filter";
import { EmptyState, PageHeader, StatCard } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { getCompletedJobs, getOpenJobs, searchJobs } from "@/lib/data";
import { formatMonth, isISOMonth, money, monthRange, thisMonthISO } from "@/lib/format";
import { isAdvanceOnly, jobProfit, jobState } from "@/lib/job-model";
import { cn } from "@/lib/utils";
import { JobList } from "./job-list";

export const metadata: Metadata = { title: "Jobs" };

export default async function JobsPage(props: PageProps<"/jobs">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 50) : "";
  const advanceOnlyTab = params.show === "advance";
  const { from, to } = monthRange(month);

  const newJob = (
    <EditOnly>
      <Link href="/jobs/new" className={cn(buttonVariants(), "h-10 w-full sm:w-auto")}>
        <Plus /> New job
      </Link>
    </EditOnly>
  );

  const searchBox = (
    <form action="/jobs" className="relative mb-4">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        name="q"
        defaultValue={query}
        placeholder="Search vehicle no., phone, name or job no."
        aria-label="Search jobs"
        className="h-11 pl-9"
      />
    </form>
  );

  if (query) {
    const results = await searchJobs(supabase, query);
    return (
      <>
        <PageHeader title="Jobs" description={`Search results for “${query}” (all dates)`} actions={newJob} />
        {searchBox}
        <Link href="/jobs" className="mb-3 inline-block text-sm text-primary hover:underline">
          ← Back to all jobs
        </Link>
        {results.length === 0 ? (
          <EmptyState icon={Search} title="No jobs found" description="Try the vehicle number or phone number." />
        ) : (
          <JobList jobs={results} />
        )}
      </>
    );
  }

  const [open, completed] = await Promise.all([getOpenJobs(supabase), getCompletedJobs(supabase, from, to)]);
  const waiting = open.filter((j) => jobState(j) === "waiting_parts").length;
  const advanceOnly = open.filter(isAdvanceOnly);
  const shownOpen = advanceOnlyTab ? advanceOnly : open;
  const tabHref = (show?: string) => {
    const sp = new URLSearchParams();
    if (params.month && typeof params.month === "string") sp.set("month", month);
    if (show) sp.set("show", show);
    const qs = sp.toString();
    return qs ? `/jobs?${qs}` : "/jobs";
  };
  const tabClass = (active: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors",
      active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
    );
  const revenue = completed.reduce((n, j) => n + Number(j.total), 0);
  const profit = completed.reduce((n, j) => n + jobProfit(j), 0);
  const freeCount = completed.filter((j) => j.service_code === "free").length;

  return (
    <>
      <PageHeader title="Jobs" description="Services and repairs" actions={newJob} />
      {searchBox}

      <section className="mb-6">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground">
          Open jobs <span className="rounded-full bg-muted px-2 text-xs">{open.length}</span>
          {waiting > 0 && <span className="text-amber-700 dark:text-amber-400">· {waiting} waiting for parts</span>}
        </h2>
        <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Open jobs filter">
          <Link href={tabHref()} role="tab" aria-selected={!advanceOnlyTab} className={tabClass(!advanceOnlyTab)}>
            All open <span className="text-xs opacity-80">{open.length}</span>
          </Link>
          <Link href={tabHref("advance")} role="tab" aria-selected={advanceOnlyTab} className={tabClass(advanceOnlyTab)}>
            Advance only <span className="text-xs opacity-80">{advanceOnly.length}</span>
          </Link>
        </div>
        {shownOpen.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            {advanceOnlyTab
              ? "No advance-only jobs. Jobs saved with only an advance (bill not set yet) show here."
              : "No open jobs. Jobs saved as open (e.g. waiting for parts) show here."}
          </p>
        ) : (
          <JobList jobs={shownOpen} />
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Completed in {formatMonth(month)}</h2>
          <MonthFilter value={month} />
        </div>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <StatCard label="Jobs" value={String(completed.length)} sub={`${freeCount} free service(s)`} />
          <StatCard label="Revenue" value={money(revenue)} />
          <StatCard label="Gross profit" value={money(profit)} tone={profit >= 0 ? "positive" : "negative"} />
        </div>
        {completed.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No completed jobs in this month" />
        ) : (
          <JobList jobs={completed} />
        )}
      </section>
    </>
  );
}
