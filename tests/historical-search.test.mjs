import test from "node:test";
import assert from "node:assert/strict";
import {
  searchHistoricalFilm,
  releaseWindow,
  matchesHistoricalTarget,
} from "../lib/reviews/historical-search.ts";
const movie = {
  id: 693134,
  title: "Dune: Part Two",
  release_date: "2024-02-27",
};
const channels = Array.from({ length: 6 }, (_, i) => ({
  id: "00000000-0000-0000-0000-00000000000" + i,
  name: "Critic " + i,
  youtube_channel_id: "UC" + String(i).repeat(22),
}));
test("searches only chosen tracked channels, release-era window and matching source channel", async () => {
  const calls = [];
  const result = await searchHistoricalFilm(
    movie,
    channels.slice(0, 2),
    "fixture",
    async (url) => {
      const q = new URL(url).searchParams;
      calls.push(q);
      const c = q.get("channelId");
      return Response.json({
        items: [
          {
            id: { videoId: "abcdefghijk" },
            snippet: {
              channelId: c,
              title: "Dune 2 review",
              publishedAt: "2024-02-29",
            },
          },
          {
            id: { videoId: "12345678901" },
            snippet: {
              channelId: "UC" + "9".repeat(22),
              title: "Wrong creator",
              publishedAt: "2024-02-29",
            },
          },
          {
            id: { videoId: "oldoldold12" },
            snippet: {
              channelId: c,
              title: "Wrong release",
              publishedAt: "2021-01-01",
            },
          },
        ],
      });
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[0].get("q"), movie.title);
  assert.equal(
    calls[0].get("publishedAfter"),
    releaseWindow(movie.release_date).after,
  );
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].creatorId, channels[0].id);
});
test("quota failure stops, reports unsearched channels; malformed limits rejected before requests", async () => {
  let count = 0;
  const r = await searchHistoricalFilm(movie, channels, "fixture", async () => {
    count++;
    return new Response("", { status: 403 });
  });
  assert.equal(count, 1);
  assert.equal(r.failed[0].reason, "youtube_access_or_quota");
  assert.equal(r.unsearched.length, 5);
  await assert.rejects(
    searchHistoricalFilm(
      movie,
      [...channels, channels[0]],
      "fixture",
      async () => {
        throw Error("must not fetch");
      },
    ),
    /Invalid historical search/,
  );
});
test("unknown/invalid release date has no invented window", () => {
  assert.equal(releaseWindow(null), null);
  assert.equal(releaseWindow("2024-02-30"), null);
});

test("selected movie is a hard constraint on independently resolved target", () => {
  const target = { medium: "movie", id: 693134, season: null };
  assert(matchesHistoricalTarget(693134, target));
  assert(!matchesHistoricalTarget(693134, { ...target, id: 438631 }));
  assert(!matchesHistoricalTarget(693134, { ...target, medium: "tv" }));
  assert(!matchesHistoricalTarget(693134, { ...target, season: 2 }));
  assert(!matchesHistoricalTarget(693134, { ...target, episode: 1 }));
});
