import assert from "node:assert/strict";
import test from "node:test";
import { isBlocklisted } from "../lib/sync-helpers.ts";
import {
  fetchPlaylistVideos,
  scanPlaylistPage,
  summarizeDiscovery,
} from "../lib/reviews/discovery.ts";
const ids = [
  "00000000001",
  "00000000002",
  "00000000003",
  "00000000004",
  "00000000005",
];
test("film titles containing formerly blocklisted words are eligible for classification", () => {
  for (const title of [
    "They Live",
    "Open Bar",
    "Broadcast News",
    "Shorts (2009) Review",
    "Live and Let Die Review",
    "[LIVE] Movie review",
  ])
    assert.equal(isBlocklisted(title), false, title);
  for (const title of [
    "Friday Night Tights #123",
    "Open Bar: latest gossip",
    "[NEWS] industry updates",
    "Weekly Recap: new trailers",
    "Live stream: open discussion",
  ])
    assert.equal(isBlocklisted(title), true, title);
});
const cutoff = Date.parse("2026-12-25");
const item = (id, title, date) => ({
  contentDetails: { videoId: id, videoPublishedAt: date },
  snippet: { title },
});
test("page preserves raw discovery denominator, skips older items and reports unknown dates", () => {
  const page = scanPlaylistPage(
    [
      item(ids[0], "They Live review", "2026-12-30"),
      item(ids[1], "Open Bar: gossip", "2026-12-29"),
      item(ids[2], "Older movie review", "2026-12-01"),
      item(ids[3], "Unknown date", null),
      item(ids[0], "They Live review", "2026-12-30"),
    ],
    cutoff,
  );
  assert.deepEqual(
    page.discovered.map((x) => x.id),
    ids.slice(0, 2),
  );
  assert.deepEqual(
    page.candidates.map((x) => x.id),
    [ids[0]],
  );
  assert.deepEqual(page.dateUnknown, [ids[3]]);
  assert.equal(page.allOlder, false);
  assert.equal(
    scanPlaylistPage([item(ids[2], "Old", "2026-12-01")], cutoff).allOlder,
    true,
  );
  assert.equal(
    scanPlaylistPage([item(ids[3], "Unknown", null)], cutoff).allOlder,
    false,
  );
  assert.equal(
    scanPlaylistPage([item(ids[3], "Unknown", null)], 0).candidates.length,
    1,
  );
});
test("counts unique candidates including due jobs and reports unvisited without guessing review status", () => {
  const r = summarizeDiscovery({
    discovered: [ids[0], ids[0], ids[1], ids[2]],
    dateUnknown: [ids[1], ids[4]],
    candidates: [ids[0], ids[2], ids[3]],
    visited: [ids[0]],
    channels: 5,
    channelsRead: 3,
    channelsIncomplete: 2,
  });
  assert.deepEqual(r, {
    discoveredSources: 3,
    excludedByFormat: 1,
    unknownDateSources: 1,
    candidateSources: 3,
    unvisitedSources: 2,
    channels: 5,
    channelsRead: 3,
    channelsIncomplete: 2,
  });
});

test("later playlist failure retains first-page discovery rather than dropping the channel", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1)
      return Response.json({
        items: [
          item(ids[0], "They Live review", "2026-12-30"),
          item(ids[1], "An old video", "2026-12-01"),
        ],
        nextPageToken: "second",
      });
    return new Response(null, { status: 503 });
  };
  const report = await fetchPlaylistVideos(
    "UU_TEST",
    "fixture",
    4,
    cutoff,
    2000,
    fakeFetch,
    () => 1000,
  );
  assert.equal(calls, 2);
  assert.equal(report.pagesRead, 1);
  assert.equal(report.failed, true);
  assert.equal(report.complete, false);
  assert.deepEqual(
    report.candidates.map((x) => x.id),
    [ids[0]],
  );
});
test("discovery deadline and page budget stop provider work without calling another page", async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return Response.json({
      items: [item(ids[0], "Movie review", "2026-12-30")],
      nextPageToken: "more",
    });
  };
  const expired = await fetchPlaylistVideos(
    "UU_TEST",
    "fixture",
    4,
    cutoff,
    1000,
    fakeFetch,
    () => 1000,
  );
  assert.equal(calls, 0);
  assert.equal(expired.complete, false);
  const bounded = await fetchPlaylistVideos(
    "UU_TEST",
    "fixture",
    1,
    cutoff,
    2000,
    fakeFetch,
    () => 1000,
  );
  assert.equal(calls, 1);
  assert.equal(bounded.complete, false);
  assert.equal(bounded.pagesRead, 1);
});
