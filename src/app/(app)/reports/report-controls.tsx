"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function ReportControls({
  kind,
  date,
  month,
}: {
  kind: "daily" | "monthly";
  date: string;
  month: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const go = (q: Record<string, string>) =>
    startTransition(() => router.push(`/reports?${new URLSearchParams(q).toString()}`));

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 sm:w-64" role="tablist">
        {(["daily", "monthly"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => go(k === "daily" ? { type: "daily", date } : { type: "monthly", month })}
            className={cn(
              "h-9 rounded-md text-sm font-medium capitalize transition-colors",
              kind === k ? "bg-background shadow-sm" : "text-muted-foreground",
            )}
          >
            {k}
          </button>
        ))}
      </div>

      {kind === "daily" ? (
        <Input
          type="date"
          aria-label="Report date"
          value={date}
          onChange={(e) => e.target.value && go({ type: "daily", date: e.target.value })}
          className="h-10 sm:w-48"
        />
      ) : (
        <Input
          type="month"
          aria-label="Report month"
          value={month}
          onChange={(e) => e.target.value && go({ type: "monthly", month: e.target.value })}
          className="h-10 sm:w-48"
        />
      )}
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
    </div>
  );
}
