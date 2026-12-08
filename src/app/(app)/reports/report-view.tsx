"use client";

import { useState } from "react";
import { FileDown, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/app/ui-bits";
import { exportCSV, exportPDF } from "@/lib/export";
import { amount, money } from "@/lib/format";
import type { Cell, ColKind, ReportModel } from "@/lib/report-model";
import { cn } from "@/lib/utils";

function show(v: Cell | undefined, kind: ColKind) {
  if (v === "" || v === undefined) return "";
  return kind === "money" && typeof v === "number" ? amount(v) : String(v);
}

export function ReportView({ model, shopName }: { model: ReportModel; shopName: string }) {
  const [busy, setBusy] = useState<"pdf" | "csv" | null>(null);

  async function run(type: "pdf" | "csv") {
    setBusy(type);
    try {
      if (type === "pdf") await exportPDF(model, shopName);
      else exportCSV(model, shopName);
    } catch (e) {
      toast.error(`Export failed: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      setBusy(null);
    }
  }

  const get = (label: string) => model.summary.find((s) => s.label === label)?.value ?? 0;

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">{model.title}</h2>
          <p className="text-sm text-muted-foreground">{model.period}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button className="h-10" onClick={() => run("pdf")} disabled={busy !== null}>
            {busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileDown />} PDF
          </Button>
          <Button variant="outline" className="h-10" onClick={() => run("csv")} disabled={busy !== null}>
            {busy === "csv" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Job revenue" value={money(get("Job revenue"))} />
        <StatCard
          label="Gross profit"
          value={money(get("Gross profit"))}
          tone={get("Gross profit") >= 0 ? "positive" : "negative"}
        />
        <StatCard label="Expenses" value={money(get("Expenses"))} sub={`Other income ${money(get("Other income"))}`} />
        <StatCard
          label="Net profit"
          value={money(get("Net profit"))}
          tone={get("Net profit") >= 0 ? "positive" : "negative"}
        />
      </div>

      <section className="rounded-xl border bg-card">
        <h3 className="border-b px-4 py-3 font-medium">Jobs done</h3>
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-b-xl bg-border sm:grid-cols-6">
          {model.counts.map((c) => (
            <div key={c.label} className="bg-card px-3 py-3">
              <dt className="text-xs text-muted-foreground">{c.label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{c.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border bg-card">
        <h3 className="border-b px-4 py-3 font-medium">Summary</h3>
        <dl className="divide-y text-sm">
          {model.summary.map((s) => (
            <div key={s.label} className={cn("flex justify-between px-4 py-2", s.emphasis && "font-semibold")}>
              <dt>{s.label}</dt>
              <dd className="tabular-nums">{money(s.value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {model.sections.map((sec) => (
        <section key={sec.title} className="min-w-0 rounded-xl border bg-card">
          <h3 className="flex items-center justify-between border-b px-4 py-3 font-medium">
            {sec.title}
            <span className="text-xs font-normal text-muted-foreground">{sec.rows.length} row(s)</span>
          </h3>
          {sec.note && <p className="border-b px-4 py-2 text-xs text-muted-foreground">{sec.note}</p>}
          {sec.rows.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">{sec.emptyText ?? "None"}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    {sec.columns.map((c) => (
                      <th
                        key={c.header}
                        className={cn("px-3 py-2 font-medium whitespace-nowrap", c.kind === "text" ? "text-left" : "text-right")}
                      >
                        {c.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sec.rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((v, i) => (
                        <td
                          key={i}
                          className={cn(
                            "px-3 py-2",
                            sec.columns[i].kind === "text" ? "max-w-xs text-left" : "text-right tabular-nums whitespace-nowrap",
                          )}
                        >
                          {show(v, sec.columns[i].kind)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {sec.foot && (
                  <tfoot className="border-t bg-muted/50 font-semibold">
                    <tr>
                      {sec.foot.map((v, i) => (
                        <td
                          key={i}
                          className={cn(
                            "px-3 py-2",
                            sec.columns[i].kind === "text" ? "text-left" : "text-right tabular-nums whitespace-nowrap",
                          )}
                        >
                          {show(v, sec.columns[i].kind)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
