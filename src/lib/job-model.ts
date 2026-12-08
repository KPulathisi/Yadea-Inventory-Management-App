// Pure helpers about jobs, shared by server pages and client components.
import type { ServiceCode } from "./constants";
import type { Job, ServiceType } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

export const SERVICE_LABELS: Record<ServiceCode, string> = {
  free: "Free service",
  body: "Body service",
  full: "Full service",
};

export function serviceLabel(code: string | null | undefined, services?: ServiceType[]) {
  if (!code) return "";
  return services?.find((s) => s.code === code)?.name ?? SERVICE_LABELS[code as ServiceCode] ?? code;
}

export type Shortage = { productId: string; name: string; need: number; have: number };

/** Parts on an open job that don't have enough stock right now. */
export function jobShortages(job: Pick<Job, "status" | "job_parts">): Shortage[] {
  if (job.status !== "open") return [];
  const need = new Map<string, Shortage>();
  for (const p of job.job_parts) {
    const cur = need.get(p.product_id) ?? {
      productId: p.product_id,
      name: p.products?.name ?? "Deleted product",
      need: 0,
      have: p.products?.quantity ?? 0,
    };
    cur.need += p.quantity;
    need.set(p.product_id, cur);
  }
  return [...need.values()].filter((s) => s.need > s.have);
}

export type JobState = "completed" | "advance_only" | "waiting_parts" | "open";

type WorkFields = Pick<Job, "service_code" | "repair_fee" | "repair_description" | "job_parts">;

/** True when no service, repair or part has been added yet. */
export const hasNoWork = (job: WorkFields) =>
  !job.service_code && Number(job.repair_fee) === 0 && !job.repair_description && job.job_parts.length === 0;

/** An open job saved with only an advance: the bill is not known yet. */
export const isAdvanceOnly = (job: WorkFields & Pick<Job, "status" | "advance">) =>
  job.status === "open" && Number(job.advance) > 0 && hasNoWork(job);

export function jobState(job: WorkFields & Pick<Job, "status" | "advance">): JobState {
  if (job.status === "completed") return "completed";
  if (isAdvanceOnly(job)) return "advance_only";
  return jobShortages(job).length > 0 ? "waiting_parts" : "open";
}

export const JOB_STATE_LABEL: Record<JobState, string> = {
  completed: "Completed",
  advance_only: "Advance only",
  waiting_parts: "Waiting for parts",
  open: "Open",
};

/** What the customer still has to pay. */
export const jobBalance = (job: Pick<Job, "total" | "advance">) => r2(Number(job.total) - Number(job.advance));

/** Revenue minus the cost of every part used, including warranty parts given free. */
export const jobProfit = (job: Pick<Job, "total" | "parts_cost" | "warranty_cost">) =>
  r2(Number(job.total) - Number(job.parts_cost) - Number(job.warranty_cost));

export const isWarrantyJob = (job: Pick<Job, "job_parts">) => job.job_parts.some((p) => p.is_warranty);

/** A repair is any job with a repair fee/description or parts fitted. */
export const isRepairJob = (job: Pick<Job, "repair_fee" | "repair_description" | "job_parts">) =>
  Number(job.repair_fee) > 0 || Boolean(job.repair_description) || job.job_parts.length > 0;

/** "Job #12" */
export const jobLabel = (job: Pick<Job, "job_no">) => `Job #${job.job_no}`;

/** Short description of the work: "Full service + repair + 2 parts" */
export function workSummary(job: Pick<Job, "service_code" | "repair_fee" | "repair_description" | "job_parts">) {
  const bits: string[] = [];
  if (job.service_code) bits.push(serviceLabel(job.service_code));
  if (Number(job.repair_fee) > 0 || job.repair_description) bits.push(bits.length ? "repair" : "Repair");
  const units = job.job_parts.reduce((n, p) => n + p.quantity, 0);
  if (units > 0) bits.push(`${units} part${units === 1 ? "" : "s"}`);
  return bits.join(" + ") || "Job";
}
