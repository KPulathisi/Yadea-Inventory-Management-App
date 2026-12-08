import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate, money } from "@/lib/format";
import { isWarrantyJob, jobBalance, jobState, JOB_STATE_LABEL, workSummary, type JobState } from "@/lib/job-model";
import type { Job } from "@/lib/types";
import { cn } from "@/lib/utils";

export function JobStateBadge({ state }: { state: JobState }) {
  return (
    <Badge
      variant="secondary"
      className={cn(
        state === "completed" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
        state === "advance_only" && "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
        state === "waiting_parts" && "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        state === "open" && "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
      )}
    >
      {JOB_STATE_LABEL[state]}
    </Badge>
  );
}

export function JobList({ jobs }: { jobs: Job[] }) {
  return (
    <ul className="grid gap-2">
      {jobs.map((j) => {
        const state = jobState(j);
        const due = jobBalance(j);
        return (
          <li key={j.id}>
            <Link
              href={`/jobs/${j.id}`}
              className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary md:p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">#{j.job_no}</span>
                  {j.vehicle_no && <span className="font-mono text-sm font-medium">{j.vehicle_no}</span>}
                  <JobStateBadge state={state} />
                  {isWarrantyJob(j) && (
                    <Badge variant="outline" className="gap-1">
                      <ShieldCheck className="size-3" /> Warranty
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 truncate text-sm">
                  {state === "advance_only" ? "Bill not set yet. Add the work when you know it." : workSummary(j)}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    formatDate(j.status === "completed" && j.completed_date ? j.completed_date : j.job_date),
                    j.bike_model,
                    j.customer_name,
                    j.customer_phone,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {state === "advance_only" ? (
                  <>
                    <p className="font-semibold tabular-nums">{money(j.advance)}</p>
                    <p className="text-xs text-muted-foreground">Advance taken</p>
                  </>
                ) : (
                  <p className="font-semibold tabular-nums">{Number(j.total) === 0 ? "Free" : money(j.total)}</p>
                )}
                {state !== "advance_only" && j.status === "open" && Number(j.advance) > 0 && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Adv. {money(j.advance)} · due {money(due)}
                  </p>
                )}
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
