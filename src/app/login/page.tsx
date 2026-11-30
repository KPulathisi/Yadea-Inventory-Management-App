import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LogoFull } from "@/components/app/logo";
import { SHOP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-primary/10 to-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <LogoFull className="mx-auto mb-1 w-44" />
          {/* The logo already reads "Yadea Inventory"; only show the name when it differs. */}
          <CardTitle className={cn("text-xl", SHOP_NAME === "Yadea Inventory" && "sr-only")}>{SHOP_NAME}</CardTitle>
          <CardDescription>Sign in to manage your shop</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm />
        </CardContent>
      </Card>
    </main>
  );
}
