import type { Metadata } from "next";
import { PageHeader } from "@/components/app/ui-bits";
import { requireUser } from "@/lib/auth";
import { ReadOnlyFieldset } from "@/components/app/role-context";
import { getSettings } from "@/lib/data";
import { todayISO } from "@/lib/format";
import {
  BikeModelsForm,
  OpeningBalanceForm,
  PurchaseDiscountForm,
  ServicePricesForm,
} from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Opening balance, service prices, purchase discount and bike models"
      />
      <div className="grid gap-4">
        {/* key: re-mount with fresh values after saving */}
        <ReadOnlyFieldset>
          <div className="grid gap-4">
            <OpeningBalanceForm
              key={`${settings.openingBalanceDate}:${settings.openingBalance}`}
              amount={settings.openingBalance}
              date={settings.openingBalanceDate}
              today={todayISO()}
            />
            <ServicePricesForm
              key={settings.services.map((s) => `${s.code}${s.price}`).join()}
              services={settings.services}
            />
            <PurchaseDiscountForm
              key={settings.purchaseDiscountPct}
              value={settings.purchaseDiscountPct}
            />
            <BikeModelsForm models={settings.bikeModels} />
          </div>
        </ReadOnlyFieldset>
      </div>
    </>
  );
}
