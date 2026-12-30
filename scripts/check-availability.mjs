// Read-only local diagnostic. Uses the same predicates as the homepage, does not call OpenAI.
import {
  qualifyAvailability,
  isRegion,
} from "../lib/data/availability-rules.ts";
const region = process.argv[2] ?? "GB";
if (!isRegion(region))
  throw new Error("Provide a supported two-letter region (e.g. IE, GB, US).");
const key = process.env.TMDB_API_KEY;
if (!key)
  throw new Error(
    "Missing TMDB_API_KEY; run node --env-file=.env.local scripts/check-availability.mjs GB",
  );
const today = new Date().toISOString().slice(0, 10);
const ids = [1170608, 1003596, 1260649, 1457866, 940009];
async function get(path, params = {}) {
  const search = new URLSearchParams({ ...params, api_key: key });
  const result = await fetch(
    "https://api.themoviedb.org/3/" + path + "?" + search,
    { signal: AbortSignal.timeout(10000) },
  );
  if (!result.ok) throw new Error("TMDB returned HTTP " + result.status);
  return result.json();
}
const lists = await Promise.all(
  [1, 2].map((page) =>
    get("movie/now_playing", { region, page: String(page), language: "en-US" }),
  ),
);
const nowPlaying = new Set(
  lists.flatMap((list) => list.results ?? []).map((f) => f.id),
);
const rows = await Promise.all(
  ids.map(async (id) => {
    const d = await get("movie/" + id, {
      append_to_response: "release_dates,watch/providers",
      language: "en-US",
    });
    const local =
      d.release_dates?.results?.find((c) => c.iso_3166_1 === region)
        ?.release_dates ?? [];
    const inList = nowPlaying.has(id);
    const cinema = qualifyAvailability(d, "cinemas", region, today, inList);
    const streaming = qualifyAvailability(d, "streaming", region, today);
    return {
      film: d.title,
      status: d.status,
      primary: d.release_date,
      listed: inList,
      regionalTheatrical: local
        .filter((x) => [2, 3].includes(x.type))
        .map((x) => x.release_date.slice(0, 10))
        .join(", "),
      cinemaEligible: !!cinema,
      newEligible: !!qualifyAvailability(d, "new", region, today),
      subscription: streaming?.providers.join(", ") ?? "None verified",
    };
  }),
);
console.log(
  "Regional TMDB evidence:",
  region,
  today,
  "(first two now-playing pages; eligibility before shelf size limit)",
);
console.table(rows);
