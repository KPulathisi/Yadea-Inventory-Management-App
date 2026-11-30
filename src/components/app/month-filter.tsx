"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";

export function MonthFilter({ value }: { value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  return (
    <Input
      type="month"
      aria-label="Month"
      value={value}
      className="h-10 w-full sm:w-44"
      onChange={(e) => {
        if (!e.target.value) return;
        const next = new URLSearchParams(params);
        next.set("month", e.target.value);
        router.push(`${pathname}?${next.toString()}`);
      }}
    />
  );
}
