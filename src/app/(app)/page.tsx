import Link from "next/link";
import { AlertTriangle, Plus, ShoppingCart, Truck, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, SectionCard, StatCard } from "@/components/app/ui-bits";
import { ProductThumb } from "@/components/app/product-thumb";
import { requireUser } from "@/lib/auth";
import { getProducts, getReportData, getTrendRows } from "@/lib/data";
import {
  dailySales,
  expensesByCategory,
  lastMonths,
  monthlyTrend,
  salesByCategory,
} from "@/lib/chart-model";
import { DailySalesChart, MonthlyTrendChart, SharePieChart } from "@/components/app/dashboard-charts";
import { formatDate, formatMonth, money, monthRange, thisMonthISO, todayISO } from "@/lib/format";
import { categoryLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";

export default async function DashboardPage() {
  const { supabase } = await requireUser();
  const today = todayISO();
  const month = thisMonthISO();
  const { from, to } = monthRange(month);
  const trendMonths = lastMonths(month, 12);

  const [monthData, products, trendRows] = await Promise.all([
    getReportData(supabase, from, to),
    getProducts(supabase),
    getTrendRows(supabase, `${trendMonths[0]}-01`, to),
  ]);

  const todaySales = monthData.sales.filter((s) => s.sale_date === today);
  const todayRevenue = todaySales.reduce((n, s) => n + Number(s.total), 0);
  const todayExpenses = monthData.transactions
    .filter((t) => t.txn_date === today && t.type === "expense")
    .reduce((n, t) => n + Number(t.amount), 0);

  const active = products.filter((p) => p.is_active);
  const lowStock = active
    .filter((p) => p.quantity <= p.reorder_level)
    .sort((a, b) => a.quantity - b.quantity);
  const stockValue = active.reduce((n, p) => n + p.quantity * Number(p.cost_price), 0);
  const bikesInStock = active
    .filter((p) => p.category === "bike")
    .reduce((n, p) => n + p.quantity, 0);
  const s = monthData.summary;
  const monthName = formatMonth(month);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Today is ${formatDate(today)}`}
        actions={
          <>
            <Link href="/sales/new" className={cn(buttonVariants(), "h-10 flex-1 sm:flex-none")}>
              <Plus /> New sale
            </Link>
            <Link
              href="/purchases/new"
              className={cn(buttonVariants({ variant: "outline" }), "h-10 flex-1 sm:flex-none")}
            >
              <Truck /> Stock in
            </Link>
          </>
        }
      />

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Today</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sales" value={money(todayRevenue)} sub={`${todaySales.length} sale(s)`} />
        <StatCard label="Expenses" value={money(todayExpenses)} />
        <StatCard label="Stock value (cost)" value={money(stockValue)} />
        <StatCard label="Bikes in stock" value={String(bikesInStock)} sub={`${active.length} products`} />
      </div>

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">{formatMonth(month)}</h2>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sales revenue" value={money(s.salesRevenue)} sub={`${s.salesCount} sale(s)`} />
        <StatCard
          label="Gross profit"
          value={money(s.grossProfit)}
          tone={s.grossProfit >= 0 ? "positive" : "negative"}
        />
        <StatCard label="Expenses" value={money(s.expenses)} sub={`Other income ${money(s.otherIncome)}`} />
        <StatCard
          label="Net profit"
          value={money(s.netProfit)}
          tone={s.netProfit >= 0 ? "positive" : "negative"}
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <DailySalesChart data={dailySales(monthData.sales, month)} monthName={monthName} />
        <MonthlyTrendChart data={monthlyTrend(trendMonths, trendRows.sales, trendRows.transactions)} />
        <SharePieChart
          title="Sales by category"
          description={`${monthName} · share of sales revenue`}
          data={salesByCategory(monthData.sales)}
          emptyText="No sales this month yet."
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
          title="Low stock"
          actions={
            <Link href="/products?stock=low" className="text-sm text-primary hover:underline">
              View all
            </Link>
          }
        >
          {lowStock.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">All products are above their reorder level.</p>
          ) : (
            <ul className="divide-y">
              {lowStock.slice(0, 8).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <ProductThumb product={p} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {categoryLabel(p.category)} · reorder at {p.reorder_level}
                    </p>
                  </div>
                  <Badge variant={p.quantity === 0 ? "destructive" : "secondary"} className="shrink-0">
                    <AlertTriangle className="size-3" /> {p.quantity} left
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="Recent sales"
          actions={
            <Link href="/sales" className="text-sm text-primary hover:underline">
              View all
            </Link>
          }
        >
          {monthData.sales.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No sales this month yet.</p>
          ) : (
            <ul className="divide-y">
              {monthData.sales.slice(0, 8).map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {sale.sale_items.map((i) => i.products?.name ?? "Item").join(", ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(sale.sale_date)}
                      {sale.customer_name ? ` · ${sale.customer_name}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{money(sale.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 md:hidden">
        <Link href="/sales/new" className={cn(buttonVariants({ variant: "outline" }), "h-16 flex-col gap-1")}>
          <ShoppingCart /> <span className="text-xs">Sale</span>
        </Link>
        <Link href="/purchases/new" className={cn(buttonVariants({ variant: "outline" }), "h-16 flex-col gap-1")}>
          <Truck /> <span className="text-xs">Stock in</span>
        </Link>
        <Link href="/finance" className={cn(buttonVariants({ variant: "outline" }), "h-16 flex-col gap-1")}>
          <Wallet /> <span className="text-xs">Expense</span>
        </Link>
      </div>
    </>
  );
}
