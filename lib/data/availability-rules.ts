export type RegionalRelease = { release_date?: string; type?: number };
export const REGIONS = {
  GB: "United Kingdom",
  US: "United States",
  IE: "Ireland",
  CA: "Canada",
  AU: "Australia",
  NZ: "New Zealand",
  DE: "Germany",
  FR: "France",
  IN: "India",
  ES: "Spain",
  IT: "Italy",
  PL: "Poland",
} as const;
export type Region = keyof typeof REGIONS;
export function isRegion(value: unknown): value is Region {
  return typeof value === "string" && Object.hasOwn(REGIONS, value);
}
export function resolveRegion(explicit: unknown, ipCountry: unknown): Region {
  return isRegion(explicit) ? explicit : isRegion(ipCountry) ? ipCountry : "GB";
}
export function regionalDate(
  releases: RegionalRelease[],
  types: number[],
  from: string,
  to: string,
) {
  return (
    releases
      .filter(
        (r) =>
          types.includes(r.type ?? 0) && typeof r.release_date === "string",
      )
      .map((r) => r.release_date!.slice(0, 10))
      .filter(
        (date) =>
          /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= from && date <= to,
      )
      .sort()[0] ?? null
  );
}
