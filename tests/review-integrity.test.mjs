import test from "node:test";
import assert from "node:assert/strict";
import {
  displayQuote,
  verifiedQuote,
  displayMovieTitle,
} from "../lib/data/review-integrity.ts";
import { resolveRegion, regionalDate } from "../lib/data/availability-rules.ts";
import {
  pickBestByRelease,
  titleMatchesContent,
  hasTvEvidence,
} from "../lib/sync-helpers.ts";
import {
  criticallyPanned,
  hiddenGems,
  summarize,
} from "../lib/data/home-rules.ts";
test("match whole canonical titles, not partial titles or sequels; abstain for remakes", () => {
  assert.equal(
    titleMatchesContent(
      "Half | Movie Review (2026)",
      "Harry Potter and the Half-Blood Prince",
    ),
    false,
  );
  assert.equal(titleMatchesContent("Dune: Part Three Review", "Dune"), false);
  assert.equal(
    titleMatchesContent("Dune: Part Three Review", "Dune: Part Three"),
    true,
  );
  assert.equal(hasTvEvidence("Harry Potter HBO Episodes 1 + 2"), true);
  const hits = [
    { title: "The Order", release_date: "2003-01-01" },
    { title: "The Order", release_date: "2024-01-01" },
    { title: "Order of the Phoenix", release_date: "2007-01-01" },
  ];
  assert.equal(
    pickBestByRelease(hits, "The Order Review", "2026-01-01", "The Order"),
    null,
  );
  assert.equal(
    pickBestByRelease(
      hits,
      "The Order (2024) Review",
      "2026-01-01",
      "The Order",
    ),
    hits[1],
  );
  assert.equal(
    pickBestByRelease([hits[2]], "The Order Review", "2026-01-01", "The Order"),
    null,
  );
});
test("region override and dates must belong to selected regional release types", () => {
  assert.equal(resolveRegion("IE", "US"), "IE");
  assert.equal(resolveRegion(undefined, "US"), "US");
  assert.equal(resolveRegion(undefined, "XX"), "GB");
  const dates = [
    { type: 1, release_date: "2026-12-01T00:00:00Z" },
    { type: 4, release_date: "2026-12-17T00:00:00Z" },
  ];
  assert.equal(regionalDate(dates, [2, 3], "2026-12-01", "2026-12-29"), null);
  assert.equal(
    regionalDate(dates, [2, 3, 4], "2026-12-01", "2026-12-29"),
    "2026-12-17",
  );
});
test("quote is intact and supports verdict; not invented or clipped", () => {
  assert.equal(
    displayQuote("It's fine. It could have been so much worse.", false),
    null,
  );
  assert.equal(
    displayQuote(
      "This sentence goes on and on and on and on and on and on and on and on and on and on and on and on.",
      true,
      40,
    ),
    null,
  );
  assert.equal(
    displayQuote("I absolutely loved it.", true),
    "I absolutely loved it.",
  );
  assert.equal(
    verifiedQuote("I absolutely loved it.", "I hated every minute.", true),
    null,
  );
  assert.equal(
    verifiedQuote(
      "I absolutely loved it.",
      "so i absolutely loved it and would watch it again",
      true,
    ),
    "I absolutely loved it.",
  );
  assert.equal(
    displayMovieTitle("THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH"),
    "The Further Mis-Adventures of Cliff Booth",
  );
});
test("shelves use the required count and recommendation windows", () => {
  const now = Date.parse("2026-12-29");
  const rows = (id, n, yes) =>
    Array.from({ length: n }, (_, i) => ({
      movie_id: id,
      title: "Film " + id,
      backdrop: null,
      recommend: i < yes,
      posted_at: new Date(now).toISOString(),
    }));
  const films = summarize(
    [
      ...rows(1, 4, 4),
      ...rows(2, 5, 4),
      ...rows(3, 10, 9),
      ...rows(4, 11, 11),
      ...rows(5, 5, 1),
      ...rows(6, 4, 0),
    ],
    now,
  );
  assert.deepEqual(
    hiddenGems(films, new Set()).map((f) => f.id),
    [3, 2],
  );
  assert.deepEqual(
    criticallyPanned(films, new Set()).map((f) => f.id),
    [5],
  );
  assert.deepEqual(criticallyPanned(films, new Set([5])), []);
});

import { isHiddenGem } from "../lib/data/hidden-gem-rules.ts";
test("hidden gems require evidence of low audience reach, not only few site reviews", () => {
  const now = Date.parse("2026-12-29");
  const small = {
    id: 42,
    release_date: "2025-05-01",
    vote_count: 180,
    popularity: 6,
    budget: 2_000_000,
    revenue: 15_000_000,
    belongs_to_collection: null,
  };
  assert.equal(isHiddenGem(small, 42, now), true);
  for (const patch of [
    { vote_count: 4000 },
    { vote_count: 0 },
    { vote_count: undefined },
    { popularity: 80 },
    { belongs_to_collection: { id: 2 } },
    { belongs_to_collection: undefined },
    { budget: 100_000_000 },
    { revenue: 500_000_000 },
    { release_date: "2026-11-01" },
    { release_date: "2027-01-03" },
    { id: 21 },
  ])
    assert.equal(
      isHiddenGem({ ...small, ...patch }, 42, now),
      false,
      JSON.stringify(patch),
    );
  assert.equal(isHiddenGem(null, 42, now), false);
});
