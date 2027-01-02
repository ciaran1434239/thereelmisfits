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
export const REGION_COOKIE = "reel-region";
export function resolveRegion(
  explicit: unknown,
  ipCountry: unknown,
  preference?: unknown,
): Region {
  return isRegion(explicit)
    ? explicit
    : isRegion(preference)
      ? preference
      : isRegion(ipCountry)
        ? ipCountry
        : "GB";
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
      .filter((date) => validDay(date) !== null && date >= from && date <= to)
      .sort()[0] ?? null
  );
}

export type AvailabilityShelf = "cinemas" | "new" | "streaming";
export type Provider = { provider_name?: string };
// Merge repeated labels within a viewing method, not across rent/buy/subscription.
export function providerNames(providers: Provider[] = []): string[] {
  const names = new Map<string, string>();
  for (const p of providers) {
    const raw = p.provider_name?.trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const prime = /^(?:amazon )?prime video(?: with ads)?$/i.test(raw);
    if (prime) {
      const label = /with ads$/i.test(raw)
        ? "Prime Video (with ads)"
        : "Prime Video";
      if (!names.has("prime video") || label === "Prime Video")
        names.set("prime video", label);
    } else {
      names.set(raw.toLowerCase(), names.get(raw.toLowerCase()) ?? raw);
    }
  }
  return [...names.values()];
}
export type ReleaseEvidence = {
  status?: string;
  release_date?: string | null;
  release_dates?: {
    results?: { iso_3166_1: string; release_dates: RegionalRelease[] }[];
  };
  "watch/providers"?: { results?: Record<string, { flatrate?: Provider[] }> };
};
export type AvailabilityEvidence = { date: string; providers: string[] };

const publicTypes = [2, 3, 4]; // Limited theatrical, theatrical, digital. Not festival premieres.
const theatreTypes = [2, 3];
const earliest = (dates: RegionalRelease[], types: number[]) =>
  regionalDate(dates, types, "1870-01-01", "9999-12-31");

function validDay(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null;
  const parsed = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(parsed) &&
    new Date(parsed).toISOString().slice(0, 10) === value
    ? value
    : null;
}

export function offsetDay(today: string, days: number) {
  return new Date(Date.parse(today + "T00:00:00Z") + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function localDates(d: ReleaseEvidence, region: Region) {
  return (d.release_dates?.results ?? [])
    .filter((r) => r.iso_3166_1 === region)
    .flatMap((r) => r.release_dates ?? []);
}

// A list entry is only a candidate, not proof: confirm the actual movie's
// release status, dates and provider evidence. Unknowns never become availability.
export function qualifyAvailability(
  movie: ReleaseEvidence | null,
  kind: AvailabilityShelf,
  region: Region,
  today: string,
  listedNowPlaying = false,
): AvailabilityEvidence | null {
  if (!movie || movie.status !== "Released") return null;
  const primary = validDay(movie.release_date?.slice(0, 10));
  if (!primary || primary > today) return null;
  const local = localDates(movie, region);
  const localPublic = earliest(local, publicTypes);
  const localTheatre = earliest(local, theatreTypes);
  const globalPublic = earliest(
    (movie.release_dates?.results ?? []).flatMap((r) => r.release_dates ?? []),
    publicTypes,
  );
  const firstPublic =
    globalPublic && globalPublic < primary ? globalPublic : primary;

  if (kind === "cinemas") {
    // First theatrical release, not a later re-release or a festival-only date.
    if (
      !listedNowPlaying ||
      !localTheatre ||
      localTheatre > today ||
      localTheatre < offsetDay(today, -45)
    )
      return null;
    return { date: localTheatre, providers: [] };
  }
  if (kind === "new") {
    // Both the title itself AND the local public debut must be recent.
    // A later digital drop cannot reclassify an older film as a new release.
    const cutoff = offsetDay(today, -30);
    if (
      !localPublic ||
      localPublic > today ||
      localPublic < cutoff ||
      firstPublic < cutoff
    )
      return null;
    return { date: localPublic, providers: [] };
  }
  // Subscription listings are not a release date and do not imply novelty.
  // An exact regional provider entry is required; rental/purchase do not count.
  const providers = providerNames(
    movie["watch/providers"]?.results?.[region]?.flatrate ?? [],
  );
  if (!providers.length || (localPublic && localPublic > today)) return null;
  return { date: localPublic ?? primary, providers };
}

export function upcomingTheatricalDate(
  movie: ReleaseEvidence | null,
  region: Region,
  today: string,
) {
  if (!movie || movie.status === "Canceled" || movie.status === "Rumored")
    return null;
  const local = localDates(movie, region);
  const first = earliest(local, theatreTypes);
  return first && first > today && first <= offsetDay(today, 60) ? first : null;
}
