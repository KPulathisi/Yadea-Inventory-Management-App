import { AppShell } from "@/components/app/app-shell";
import { requireUser } from "@/lib/auth";
import { SHOP_NAME } from "@/lib/constants";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { email } = await requireUser();
  return (
    <AppShell shopName={SHOP_NAME} email={email}>
      {children}
    </AppShell>
  );
}
