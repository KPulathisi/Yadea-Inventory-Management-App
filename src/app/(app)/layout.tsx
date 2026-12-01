import { AppShell } from "@/components/app/app-shell";
import { isMainAdmin, requireUser } from "@/lib/auth";
import { SHOP_NAME } from "@/lib/constants";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, email } = await requireUser();
  const mainAdmin = await isMainAdmin(supabase);
  return (
    <AppShell shopName={SHOP_NAME} email={email} isMainAdmin={mainAdmin}>
      {children}
    </AppShell>
  );
}
