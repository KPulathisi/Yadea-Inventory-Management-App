import Link from "next/link";
import { EditOnly } from "@/components/app/role-context";
import {
  AlertTriangle,
  ClipboardList,
  Plus,
  Truck,
  Wallet,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, SectionCard, StatCard } from "@/components/app/ui-bits";
import { ProductThumb } from "@/components/app/product-thumb";
import { requireUser } from "@/lib/auth";
import {
  getBalanceRange,
  getOpenJobs,
  getProducts,
  getReportData,
  getSettings,
  getTrendRows,
} from "@/lib/data";
import {
  dailyRevenue,
  expensesByCategory,
  lastMonths,
  monthlyTrend,
  revenueByType,
} from "@/lib/chart-model";
import {
  DailyRevenueChart,
  MonthlyTrendChart,
  SharePieChart,
} from "@/components/app/dashboard-charts";
import {
  formatDate,
  formatMonth,
  money,
  monthRange,
  thisMonthISO,
  todayISO,
} from "@/lib/format";
import { categoryLabel } from "@/lib/constants";
import { jobShortages, jobState } from "@/lib/job-model";
import { cn } from "@/lib/utils";
import { JobList } from "./jobs/job-list";

export default async function DashboardPage() {
  const { supabase } = await requireUser();
  const today = todayISO();
  const month = thisMonthISO();
  const { from, to } = monthRange(month);
  const trendMonths = lastMonths(month, 12);

  const [monthData, products, trendRows, openJobs, settings] =
    await Promise.all([
      getReportData(supabase, from, to),
      getProducts(supabase),
      getTrendRows(supabase, `${trendMonths[0]}-01`, to),
      getOpenJobs(supabase),
      getSettings(supabase),
    ]);
  const balance = await getBalanceRange(supabase, settings, today, today);

  const todayJobs = monthData.jobs.filter((j) => j.completed_date === today);
  const todayRevenue = todayJobs.reduce((n, j) => n + Number(j.total), 0);
  const todayFree = todayJobs.filter((j) => j.service_code === "free").length;
  const todayExpenses = monthData.transactions
    .filter((t) => t.txn_date === today && t.type === "expense")
    .reduce((n, t) => n + Number(t.amount), 0);

  const active = products.filter((p) => p.is_active);
  const lowStock = active
    .filter((p) => p.quantity <= p.reorder_level)
    .sort((a, b) => a.quantity - b.quantity);
  const stockValue = active.reduce(
    (n, p) => n + p.quantity * Number(p.cost_price),
    0,
  );
  const waiting = openJobs.filter((j) => jobState(j) === "waiting_parts");
  const toOrder = new Map<string, { name: string; qty: number }>();
  for (const j of waiting) {
    for (const s of jobShortages(j)) {
      const cur = toOrder.get(s.productId) ?? { name: s.name, qty: 0 };
      cur.qty += s.need - s.have;
      toOrder.set(s.productId, cur);
    }
  }
  const advancesHeld = openJobs.reduce((n, j) => n + Number(j.advance), 0);
  const s = monthData.summary;
  const monthName = formatMonth(month);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Today is ${formatDate(today)}`}
        actions={
          <EditOnly>
            <Link
              href="/jobs/new"
              className={cn(buttonVariants(), "h-10 flex-1 sm:flex-none")}
            >
              <Plus /> New job
            </Link>
            <Link
              href="/purchases/new"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-10 flex-1 sm:flex-none",
              )}
            >
              <Truck /> Stock in
            </Link>
          </EditOnly>
        }
      />

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Today</h2>
      {balance && (
        <div className="mb-3">
          <StatCard
            label="Money in hand"
            value={money(balance.closing)}
            tone={balance.closing < 0 ? "negative" : "default"}
            sub={`Opening ${money(settings.openingBalance)} on ${formatDate(settings.openingBalanceDate!)} + everything since`}
          />
        </div>
      )}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Job revenue"
          value={money(todayRevenue)}
          sub={`${todayJobs.length} job(s)${todayFree ? ` · ${todayFree} free` : ""}`}
        />
        <StatCard label="Expenses" value={money(todayExpenses)} />
        <StatCard
          label="Open jobs"
          value={String(openJobs.length)}
          sub={
            waiting.length
              ? `${waiting.length} waiting for parts`
              : "None waiting for parts"
          }
        />
        <StatCard
          label="Stock value (cost)"
          value={money(stockValue)}
          sub={
            advancesHeld > 0
              ? `Advances held ${money(advancesHeld)}`
              : `${active.length} products`
          }
        />
      </div>

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">
        {monthName}
      </h2>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Job revenue"
          value={money(s.revenue)}
          sub={`${s.jobsCount} job(s)`}
        />
        <StatCard
          label="Gross profit"
          value={money(s.grossProfit)}
          tone={s.grossProfit >= 0 ? "positive" : "negative"}
          sub={
            s.warrantyCost > 0
              ? `After ${money(s.warrantyCost)} warranty parts`
              : undefined
          }
        />
        <StatCard
          label="Expenses"
          value={money(s.expenses)}
          sub={`Other income ${money(s.otherIncome)}`}
        />
        <StatCard
          label="Net profit"
          value={money(s.netProfit)}
          tone={s.netProfit >= 0 ? "positive" : "negative"}
        />
      </div>
      <div className="mb-6 grid grid-cols-3 gap-3 sm:grid-cols-5">
        <StatCard label="Free services" value={String(s.freeServices)} />
        <StatCard label="Body services" value={String(s.bodyServices)} />
        <StatCard label="Full services" value={String(s.fullServices)} />
        <StatCard label="Repairs" value={String(s.repairs)} />
        <StatCard label="Warranty claims" value={String(s.warrantyJobs)} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <DailyRevenueChart
          data={dailyRevenue(monthData.jobs, month)}
          monthName={monthName}
        />
        <MonthlyTrendChart
          data={monthlyTrend(
            trendMonths,
            trendRows.jobs,
            trendRows.transactions,
          )}
        />
        <SharePieChart
          title="Revenue by type"
          description={`${monthName} · services, repair labour and parts`}
          data={revenueByType(monthData.jobs)}
          emptyText="No jobs completed this month yet."
        />
        <SharePieChart
          title="Expenses by category"
          description={`${monthName} · share of expenses`}
          data={expensesByCategory(monthData.transactions)}
          emptyText="No expenses recorded this month."
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Open jobs"
          actions={
            <Link href="/jobs" className="text-sm text-primary hover:underline">
              View all
            </Link>
          }
        >
          {openJobs.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No open jobs.</p>
          ) : (
            <div className="p-2">
              <JobList jobs={openJobs.slice(0, 6)} />
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={toOrder.size > 0 ? "To order & low stock" : "Low stock"}
          actions={
            <Link
              href="/products?stock=low"
              className="text-sm text-primary hover:underline"
            >
              View all
            </Link>
          }
        >
          {toOrder.size > 0 && (
            <ul className="divide-y border-b bg-amber-50/60 dark:bg-amber-950/20">
              {[...toOrder.values()].map((o) => (
                <li
                  key={o.name}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 truncate font-medium">{o.name}</span>
                  <Badge
                    variant="secondary"
                    className="shrink-0 bg-amber-100 text-amber-800"
                  >
                    Order {o.qty} for open jobs
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          {lowStock.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              All products are above their reorder level.
            </p>
          ) : (
            <ul className="divide-y">
              {lowStock.slice(0, 8).map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <ProductThumb product={p} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {categoryLabel(p.category)} · reorder at {p.reorder_level}
                    </p>
                  </div>
                  <Badge
                    variant={p.quantity === 0 ? "destructive" : "secondary"}
                    className="shrink-0"
                  >
                    <AlertTriangle className="size-3" /> {p.quantity} left
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <EditOnly>
        <div className="mt-4 grid grid-cols-3 gap-3 md:hidden">
          <Link
            href="/jobs/new"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-16 flex-col gap-1",
            )}
          >
            <ClipboardList /> <span className="text-xs">New job</span>
          </Link>
          <Link
            href="/purchases/new"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-16 flex-col gap-1",
            )}
          >
            <Truck /> <span className="text-xs">Stock in</span>
          </Link>
          <Link
            href="/finance"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-16 flex-col gap-1",
            )}
          >
            <Wallet /> <span className="text-xs">Expense</span>
          </Link>
        </div>
      </EditOnly>
    </>
  );
}
