"use client";
import { Suspense, useState, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CountryPicker } from "@/components/movie/country-picker";
import { isRegion, type Region } from "@/lib/data/availability-rules";
function FooterCountryInner() {
  const parameters = useSearchParams(),
    path = usePathname();
  const explicit = parameters?.get("region");
  const [region, setRegion] = useState<Region | null>(null);
  useEffect(() => {
    // Explicit links win; otherwise the server resolves saved preference and
    // country-level hosting data. Do not query third-party IP services.
    if (isRegion(explicit)) {
      setRegion(explicit);
      return;
    }
    const controller = new AbortController();
    fetch("/api/region", { cache: "no-store", signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => {
        if (!controller.signal.aborted)
          setRegion((old) => (isRegion(r?.region) ? r.region : (old ?? "GB")));
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegion((old) => old ?? "GB");
      });
    return () => controller.abort();
  }, [explicit, path]);
  return (
    region && (
      <div className="flex items-center gap-2 text-sm text-white/80 footer-country">
        <span>Availability</span>
        <CountryPicker key={region} region={region} />
      </div>
    )
  );
}
export function FooterCountry() {
  return (
    <Suspense fallback={null}>
      <FooterCountryInner />
    </Suspense>
  );
}
