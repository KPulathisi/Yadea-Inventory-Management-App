"use client";

import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SERIES_COLORS, type DailyPoint, type Slice, type TrendPoint } from "@/lib/chart-model";
import { formatDate, money } from "@/lib/format";
import { cn } from "@/lib/utils";

// Recessive chrome: axes and grid sit back, data comes forward.
const AXIS = { fontSize: 11, fill: "var(--muted-foreground)" };
const GRID = "var(--border)";
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const shortMoney = (v: number) => compact.format(v);

function monthLabel(month: string, style: "short" | "long" = "short") {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: style,
    year: style === "long" ? "numeric" : "2-digit",
    timeZone: "UTC",
  });
}

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */

function ChartCard({
  title,
  description,
  table,
  empty,
  children,
}: {
  title: string;
  description?: string;
  table: React.ReactNode;
  empty?: string | null;
  children: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-medium">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {!empty && (
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="-mr-1 flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-pressed={asTable}
          >
            {asTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}
            {asTable ? "Chart" : "Table"}
          </button>
        )}
      </div>
      <div className="p-3 sm:p-4">
        {empty ? (
          <p className="flex h-40 items-center justify-center text-center text-sm text-muted-foreground">{empty}</p>
        ) : asTable ? (
          <div className="max-h-72 overflow-y-auto">{table}</div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function TipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-foreground">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-muted-foreground">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} aria-hidden />}
            {r.label}
          </span>
          <span className="font-medium text-foreground tabular-nums">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-sm">
      <thead className="sticky top-0 bg-card">
        <tr className="border-b text-left text-xs text-muted-foreground">
          {head.map((h, i) => (
            <th key={h} className={cn("py-1.5 font-medium", i > 0 && "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])} className="border-b last:border-0">
            {r.map((c, i) => (
              <td key={i} className={cn("py-1.5", i > 0 && "text-right tabular-nums")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ------------------------------------------------------------------ */
/* Daily job revenue this month (single series: the title names it)    */
/* ------------------------------------------------------------------ */

export function DailyRevenueChart({ data, monthName }: { data: DailyPoint[]; monthName: string }) {
  const hasData = data.some((d) => d.revenue > 0);
  const withJobs = data.filter((d) => d.count > 0);
  return (
    <ChartCard
      title="Daily job revenue"
      description={`${monthName} · revenue per day (Rs.)`}
      empty={hasData ? null : "No jobs completed this month yet."}
      table={
        <DataTable
          head={["Date", "Jobs", "Revenue", "Gross profit"]}
          rows={withJobs.map((d) => [formatDate(d.date), d.count, money(d.revenue), money(d.profit)])}
        />
      }
    >
      <div className="h-56 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="day" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={shortMoney} width={48} />
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as DailyPoint | undefined) : undefined;
                if (!p) return null;
                return (
                  <TipBox
                    title={formatDate(p.date)}
                    rows={[
                      { label: "Revenue", value: money(p.revenue), color: SERIES_COLORS[0] },
                      { label: "Gross profit", value: money(p.profit) },
                      { label: "Jobs", value: String(p.count) },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="revenue" name="Revenue" fill={SERIES_COLORS[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/* 12-month trend: revenue, expenses, net profit (one shared axis)     */
/* ------------------------------------------------------------------ */

const TREND_SERIES = [
  { key: "revenue", label: "Revenue", color: SERIES_COLORS[0] },
  { key: "expenses", label: "Expenses", color: SERIES_COLORS[1] },
  { key: "netProfit", label: "Net profit", color: SERIES_COLORS[2] },
] as const;

export function MonthlyTrendChart({ data }: { data: TrendPoint[] }) {
  const hasData = data.some((d) => d.revenue || d.expenses || d.netProfit);
  return (
    <ChartCard
      title="Last 12 months"
      description="Revenue, expenses and net profit per month (Rs.)"
      empty={hasData ? null : "No jobs or expenses in the last 12 months."}
      table={
        <DataTable
          head={["Month", "Revenue", "Expenses", "Net profit"]}
          rows={[...data].reverse().map((d) => [monthLabel(d.month, "long"), money(d.revenue), money(d.expenses), money(d.netProfit)])}
        />
      }
    >
      <Legend items={TREND_SERIES.map((s) => ({ label: s.label, color: s.color }))} />
      <div className="h-56 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(m) => monthLabel(m)} interval="preserveStartEnd" minTickGap={6} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={shortMoney} width={48} />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.4} />
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const p = active ? (payload?.[0]?.payload as TrendPoint | undefined) : undefined;
                if (!p) return null;
                return (
                  <TipBox
                    title={monthLabel(p.month, "long")}
                    rows={TREND_SERIES.map((s) => ({ label: s.label, value: money(p[s.key]), color: s.color }))}
                  />
                );
              }}
            />
            {TREND_SERIES.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ */
/* Donut with a labelled legend (values + share are always visible)    */
/* ------------------------------------------------------------------ */

export function SharePieChart({
  title,
  description,
  data,
  emptyText,
}: {
  title: string;
  description?: string;
  data: Slice[];
  emptyText: string;
}) {
  const total = data.reduce((n, d) => n + d.value, 0);
  const pct = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : "0%");
  return (
    <ChartCard
      title={title}
      description={description}
      empty={data.length === 0 ? emptyText : null}
      table={
        <DataTable
          head={["Category", "Amount", "Share"]}
          rows={data.map((d) => [d.label, money(d.value), pct(d.value)])}
        />
      }
    >
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,11rem)_1fr]">
        <div className="relative mx-auto aspect-square w-full max-w-44">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip
                content={({ active, payload }) => {
                  const s = active ? (payload?.[0]?.payload as Slice | undefined) : undefined;
                  if (!s) return null;
                  return <TipBox title={s.label} rows={[{ label: pct(s.value), value: money(s.value), color: s.color }]} />;
                }}
              />
              <Pie
                data={data}
                dataKey="value"
                nameKey="label"
                innerRadius="60%"
                outerRadius="100%"
                stroke="var(--card)"
                strokeWidth={2}
                startAngle={90}
                endAngle={-270}
              >
                {data.map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] text-muted-foreground uppercase">Total</span>
            <span className="text-sm font-semibold tabular-nums">{shortMoney(total)}</span>
          </div>
        </div>
        <ul className="grid gap-1.5 text-sm">
          {data.map((d) => (
            <li key={d.key} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-3 shrink-0 rounded-sm" style={{ background: d.color }} aria-hidden />
                <span className="truncate">{d.label}</span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                <span className="font-medium">{money(d.value)}</span>
                <span className="ml-2 inline-block w-9 text-xs text-muted-foreground">{pct(d.value)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
