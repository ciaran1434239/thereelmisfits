import test from "node:test";
import assert from "node:assert/strict";
import {
  identityIssue,
  targetIssue,
  adjudicate,
  numericRating,
} from "../lib/reviews/policy.ts";
import { chooseTmdbMatch, resolveTarget } from "../lib/reviews/resolve.ts";
import { evaluateCandidate } from "../lib/reviews/candidate.ts";

const source = {
  title: "The Great Film Review",
  description: "",
  publishedAt: "2026-12-20T00:00:00Z",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
  videoId: "abcdefghijk",
  channelId: "UC_TEST",
};
const identity = {
  status: "review",
  title: "Great Film",
  medium: "movie",
  year: null,
  season: null,
  scope: "whole",
  evidence: "The Great Film",
  thumbnailText: null,
};
const transcript = "I saw the Great Film. I absolutely recommend this film.";
const proposal = {
  identity,
  recommend: true,
  basis: "explicit",
  verdictEvidence: "I absolutely recommend this film.",
  ratingEvidence: null,
  quote: null,
};
const target = {
  id: 123,
  title: "The Great Film",
  medium: "movie",
  season: null,
  releaseDate: "2026-12-01",
  backdrop_path: null,
  poster_path: null,
};
const stored = {
  id: 123,
  medium: "movie",
  season: null,
  channelId: source.channelId,
};
const verify = {
  identity: "confirmed",
  recommend: true,
  verdictSupported: true,
  quoteSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
};
const keys = { ai: "dummy", tmdb: "dummy" };
test("candidate supports an article variant but never ignores sequel numbers or competing results", () => {
  assert.equal(
    targetIssue(identity, source, target, transcript),
    "wrong_target",
  );
  assert.equal(targetIssue(identity, source, target, transcript, true), null);
  const hits = [
    { id: 123, title: "The Great Film", release_date: "2026-12-01" },
  ];
  assert.equal(
    chooseTmdbMatch(identity, source, hits, [], transcript, true)?.id,
    123,
  );
  assert.equal(
    chooseTmdbMatch(
      identity,
      source,
      [...hits, { id: 456, title: "Great Film", release_date: "2026-11-01" }],
      [],
      transcript,
      true,
    ),
    null,
  );
  assert.equal(
    targetIssue(
      identity,
      { ...source, title: "The Great Film 2 Review" },
      target,
      transcript,
      true,
    ),
    "sequel_conflict",
  );
});
test("TV season shorthand is checked against the exact season and episode previews are held", () => {
  const tv = {
    ...identity,
    title: "Example",
    medium: "tv",
    scope: "season",
    season: 3,
    evidence: "Example S3",
    year: 2026,
  };
  const s = { ...source, title: "Example S3 Review" };
  const hit = {
    id: 77,
    name: "Example",
    first_air_date: "2020-04-04",
    season_air_date: "2026-12-01",
  };
  assert.equal(chooseTmdbMatch(tv, s, [], [hit], "", true)?.season, 3);
  assert.equal(
    identityIssue({ ...tv, season: 2 }, s, "", true),
    "wrong_season",
  );
  assert.equal(
    identityIssue(
      tv,
      { ...s, title: "Example S3 first four episodes review" },
      "",
      true,
    ),
    "episode_not_season",
  );
  assert.equal(
    identityIssue({ ...tv, scope: "whole", season: null }, s, "", true),
    "wrong_season",
  );
  assert.equal(
    chooseTmdbMatch(
      tv,
      s,
      [],
      [{ ...hit, season_air_date: undefined }],
      "",
      true,
    ),
    null,
  );
});
test("spoken ratings are supported only in candidate; midpoint needs distinct direct verdict", () => {
  assert.equal(
    numericRating("eight out of ten", "I give it eight out of ten.", true),
    8,
  );
  assert.equal(
    numericRating(
      "three and a half out of five",
      "I give it three and a half out of five.",
      true,
    ),
    7,
  );
  assert.equal(
    numericRating("eight out of ten", "I enjoyed this.", true),
    null,
  );
  const e = {
    ...proposal,
    basis: "rating",
    ratingEvidence: "five out of ten",
    verdictEvidence: "five out of ten",
  };
  assert.equal(
    adjudicate(e, verify, "five out of ten", source.channelId, true).reason,
    "borderline_numeric_rating",
  );
  const negative = {
    ...e,
    basis: "explicit",
    recommend: false,
    verdictEvidence: "I would not recommend this film.",
  };
  assert.equal(
    adjudicate(
      negative,
      { ...verify, recommend: false },
      "five out of ten. I would not recommend this film.",
      source.channelId,
      true,
    ).status,
    "verified",
  );
});
test("bounded retry recovers genuine verdict and verifier-approved fallback quote", async () => {
  let tries = 0;
  const r = await evaluateCandidate(
    source,
    transcript,
    stored,
    keys,
    "gpt-6-luna",
    {
      extract: async () =>
        ++tries === 1
          ? {
              ...proposal,
              identity: { ...identity, evidence: "made up words" },
            }
          : proposal,
      resolve: async () => target,
      verify: async () => verify,
    },
  );
  assert.equal(tries, 2);
  assert.equal(r.kind, "verified");
  assert.equal(r.result.snippet, proposal.verdictEvidence);
});
test("no quote is published when verifier rejects quote; no retry on hard identity mismatch", async () => {
  let attempts = 0;
  const ops = {
    extract: async () => {
      attempts++;
      return proposal;
    },
    resolve: async () => target,
    verify: async () => ({ ...verify, quoteSupported: false }),
  };
  const r = await evaluateCandidate(
    source,
    transcript,
    stored,
    keys,
    "gpt-6-luna",
    ops,
  );
  assert.equal(r.kind, "verified");
  assert.equal(r.result.snippet, null);
  const mismatch = await evaluateCandidate(
    source,
    transcript,
    { ...stored, id: 456 },
    keys,
    "gpt-6-luna",
    ops,
  );
  assert.equal(mismatch.reason, "stored_target_mismatch");
  assert.equal(attempts, 2);
});
test("candidate never shops for opposite verdict on second attempt", async () => {
  let attempts = 0;
  const r = await evaluateCandidate(
    source,
    transcript,
    stored,
    keys,
    "gpt-6-luna",
    {
      extract: async () =>
        ++attempts === 1
          ? { ...proposal, verdictEvidence: "invented" }
          : { ...proposal, recommend: false },
      resolve: async () => target,
      verify: async () => verify,
    },
  );
  assert.equal(attempts, 2);
  assert.equal(r.kind, "held");
});
test("candidate blocks a short promotional excerpt pointing to a separate full review", () => {
  const s = {
    ...source,
    description:
      "Watch my full Great Film movie review to find out why I recommend this!",
  };
  assert.equal(
    identityIssue(identity, s, transcript, true),
    "promotional_excerpt",
  );
  assert.equal(
    identityIssue(
      identity,
      { ...source, title: "The Great Film S3 Review" },
      transcript,
      true,
    ),
    "film_tv_conflict",
  );
});

test("candidate blocks known multi-topic programmes and explicit multiple-review metadata before inference", async () => {
  for (const s of [
    { ...source, title: "The Great Film Review | The Merri Hour" },
    { ...source, title: "The Great Film Review! Plus Another Movie" },
    { ...source, description: "Two big movie reviews today!" },
  ]) {
    const result = await evaluateCandidate(
      s,
      transcript,
      stored,
      keys,
      "gpt-6-luna",
      {
        extract: async () => assert.fail("Unsafe whole-video extraction"),
        resolve: async () => assert.fail("Unsafe catalogue match"),
        verify: async () => assert.fail("Unsafe verification"),
      },
    );
    assert.equal(result.kind, "held");
    assert.equal(result.reason, "multi_topic_show");
  }
  // Incidental chat is fine; a blanket podcast block would lose real reviews.
  assert.equal(
    identityIssue(
      identity,
      {
        ...source,
        title: "The Great Film Review | Podcast",
        description: "Plus some industry news",
      },
      transcript,
      true,
    ),
    null,
  );
});

test("candidate catalogue can check later pages but never assumes uniqueness from a truncated search", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const u = new URL(url);
    const page = Number(u.searchParams.get("page"));
    const movie = u.pathname.endsWith("/movie");
    requests.push([movie, page]);
    const results =
      movie
        ? page === 6
          ? [{ id: 123, title: "The Great Film", release_date: "2026-12-01" }]
          : [{ id: 200 + page, title: "Unrelated Film " + page, release_date: "2026-12-01" }]
        : [];
    return new Response(
      JSON.stringify({ total_pages: movie ? 6 : 1, results }),
      { status: 200 },
    );
  });
  assert.equal(
    (await resolveTarget(identity, source, "fake", transcript, true))?.id,
    123,
  );
  assert.ok(requests.some(([movie, page]) => movie && page === 6));
  assert.equal(
    await resolveTarget(
      { ...identity, title: "The Great Film" },
      source,
      "fake",
      transcript,
    ),
    null,
  );
  t.mock.restoreAll();
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          total_pages: 16,
          results: [
            { id: 123, title: "The Great Film", release_date: "2026-12-01" },
          ],
        }),
        { status: 200 },
      ),
  );
  assert.equal(
    await resolveTarget(identity, source, "fake", transcript, true),
    null,
  );
});
