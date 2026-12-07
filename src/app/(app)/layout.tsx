import { AppShell } from "@/components/app/app-shell";
import { getRole, requireUser } from "@/lib/auth";
import { RoleProvider } from "@/components/app/role-context";
import { SHOP_NAME } from "@/lib/constants";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, email } = await requireUser();
  const role = await getRole(supabase, email);
  return (
    <RoleProvider canEdit={role !== "viewer"}>
      <AppShell shopName={SHOP_NAME} email={email} isMainAdmin={role === "owner"} viewOnly={role === "viewer"}>
        {children}
      </AppShell>
    </RoleProvider>
  );
}
