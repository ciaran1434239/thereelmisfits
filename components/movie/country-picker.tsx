"use client";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Route } from "next";
import {
  REGIONS,
  REGION_COOKIE,
  isRegion,
} from "@/lib/data/availability-rules";

export function CountryPicker({ region }: { region: string }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="mx-country">
      <select
        aria-label="Country"
        defaultValue={region}
        disabled={pending}
        onChange={(e) => {
          const country = e.target.value;
          if (!isRegion(country)) return;
          document.cookie =
            REGION_COOKIE +
            "=" +
            country +
            "; Path=/; Max-Age=31536000; SameSite=Lax" +
            (location.protocol === "https:" ? "; Secure" : "");
          const params = new URLSearchParams(window.location.search);
          params.set("region", country);
          params.delete("page");
          startTransition(() =>
            router.replace((path + "?" + params.toString()) as Route, {
              scroll: false,
            }),
          );
        }}
      >
        {Object.entries(REGIONS).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      {pending && <small role="status">Updating availability…</small>}
    </div>
  );
}
