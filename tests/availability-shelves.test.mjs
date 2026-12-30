import test from "node:test";
import assert from "node:assert/strict";
import {
  qualifyAvailability,
  upcomingTheatricalDate,
  regionalDate,
} from "../lib/data/availability-rules.ts";
const today = "2026-12-30";
const date = (type, release_date) => ({ type, release_date });
const film = (
  primary,
  local,
  providers = {},
  status = "Released",
  other = [],
) => ({
  status,
  release_date: primary,
  release_dates: {
    results: [{ iso_3166_1: "GB", release_dates: local }, ...other],
  },
  "watch/providers": { results: providers },
});
const sub = { flatrate: [{ provider_name: "Example Stream" }] };
test("an older release cannot become new again after a later digital date (Cliff Booth regression)", () => {
  const cliff = film(
    "2026-11-25",
    [date(3, "2026-11-25"), date(4, "2026-12-20")],
    { GB: sub },
  );
  assert.equal(qualifyAvailability(cliff, "new", "GB", today), null);
  assert.deepEqual(qualifyAvailability(cliff, "streaming", "GB", today), {
    date: "2026-11-25",
    providers: ["Example Stream"],
  });
});
test("new films require recent verified local first public release and released status", () => {
  const fresh = film("2026-12-12", [
    date(1, "2026-12-01"),
    date(3, "2026-12-12"),
  ]);
  assert.equal(
    qualifyAvailability(fresh, "new", "GB", today)?.date,
    "2026-12-12",
  );
  assert.equal(qualifyAvailability(fresh, "new", "IE", today), null);
  assert.equal(
    qualifyAvailability(
      { ...fresh, status: "Post Production" },
      "new",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2027-01-03", [date(3, "2026-12-12")]),
      "new",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2026-12-12", [date(1, "2026-12-12")]),
      "new",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2026-12-12", [date(3, "2026-12-12")], {}, "Released", [
        { iso_3166_1: "US", release_dates: [date(3, "2025-01-01")] },
      ]),
      "new",
      "GB",
      today,
    ),
    null,
  );
});
test("cinema row needs now-playing listing and first recent local theatrical date, not just digital or rerelease", () => {
  const cinema = film("2026-12-10", [date(3, "2026-12-10")]);
  assert.equal(
    qualifyAvailability(cinema, "cinemas", "GB", today, true)?.date,
    "2026-12-10",
  );
  assert.equal(
    qualifyAvailability(cinema, "cinemas", "GB", today, false),
    null,
  );
  assert.equal(qualifyAvailability(cinema, "cinemas", "IE", today, true), null);
  assert.equal(
    qualifyAvailability(
      film("2026-12-10", [date(4, "2026-12-10")]),
      "cinemas",
      "GB",
      today,
      true,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2020-12-10", [date(3, "2020-12-10"), date(3, "2026-12-10")]),
      "cinemas",
      "GB",
      today,
      true,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2026-12-10", [date(3, "2027-01-10")]),
      "cinemas",
      "GB",
      today,
      true,
    ),
    null,
  );
});
test("streaming requires a named regional subscription provider, not rental-only or a future film", () => {
  const older = film("2020-01-01", [date(3, "2020-01-01")], { GB: sub });
  assert.equal(
    qualifyAvailability(older, "streaming", "GB", today)?.providers[0],
    "Example Stream",
  );
  assert.equal(qualifyAvailability(older, "streaming", "IE", today), null);
  assert.equal(
    qualifyAvailability(
      film("2020-01-01", [], { GB: { rent: [{ provider_name: "Rent" }] } }),
      "streaming",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2027-01-01", [], { GB: sub }),
      "streaming",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    qualifyAvailability(
      film("2026-12-01", [date(4, "2027-01-01")], { GB: sub }),
      "streaming",
      "GB",
      today,
    ),
    null,
  );
  assert.equal(qualifyAvailability(null, "streaming", "GB", today), null);
});
test("Coming soon is an actual first future local theatrical release; invalid dates rejected", () => {
  assert.equal(
    upcomingTheatricalDate(
      film("2027-01-10", [date(3, "2027-01-10")], {}, "Post Production"),
      "GB",
      today,
    ),
    "2027-01-10",
  );
  assert.equal(
    upcomingTheatricalDate(
      film("2020-01-01", [date(3, "2020-01-01"), date(3, "2027-01-10")]),
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    upcomingTheatricalDate(
      film("2027-01-10", [date(4, "2027-01-10")]),
      "GB",
      today,
    ),
    null,
  );
  assert.equal(
    regionalDate([date(3, "2026-02-31")], [3], "2026-01-01", "2026-12-30"),
    null,
  );
});

test("Prime Video aliases and repeated names become one provider per viewing method", async () => {
  const { providerNames } = await import("../lib/data/availability-rules.ts");
  assert.deepEqual(
    providerNames([
      { provider_name: "Amazon Prime Video" },
      { provider_name: "Prime Video" },
      { provider_name: "Amazon Prime Video with Ads" },
      { provider_name: "Netflix" },
      { provider_name: "Netflix " },
      { provider_name: "Amazon Video" },
    ]),
    ["Prime Video", "Netflix", "Amazon Video"],
  );
  assert.deepEqual(
    providerNames([{ provider_name: "Amazon Prime Video with Ads" }]),
    ["Prime Video (with ads)"],
  );
});
