import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { SHOP_NAME } from "@/lib/constants";
import { getBalanceRange, getReportData, getSettings } from "@/lib/data";
import { isISODate, isISOMonth, monthRange, thisMonthISO, todayISO } from "@/lib/format";
import { buildDailyReport, buildMonthlyReport } from "@/lib/report-model";
import { ReportControls } from "./report-controls";
import { ReportView } from "./report-view";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage(props: PageProps<"/reports">) {
  const { supabase } = await requireUser();
  const params = await props.searchParams;
  const kind = params.type === "monthly" ? "monthly" : "daily";
  const date = typeof params.date === "string" && isISODate(params.date) ? params.date : todayISO();
  const month = typeof params.month === "string" && isISOMonth(params.month) ? params.month : thisMonthISO();

  const settings = await getSettings(supabase);
  const hasOpening = Boolean(settings.openingBalanceDate);

  let model;
  if (kind === "daily") {
    const [data, range] = await Promise.all([
      getReportData(supabase, date, date),
      getBalanceRange(supabase, settings, date, date),
    ]);
    model = buildDailyReport(data, date, { range, hasOpening });
  } else {
    const { from, to } = monthRange(month);
    const [data, range] = await Promise.all([
      getReportData(supabase, from, to),
      getBalanceRange(supabase, settings, from, to),
    ]);
    model = buildMonthlyReport(data, month, { range, hasOpening });
  }

  return (
    <>
      <PageHeader title="Reports" description="Download daily or monthly reports as PDF or CSV" />
      <ReportControls kind={kind} date={date} month={month} />
      <ReportView model={model} shopName={SHOP_NAME} />
    </>
  );
}
