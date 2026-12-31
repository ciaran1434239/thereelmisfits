import test from "node:test";
import assert from "node:assert/strict";
import {
  exactScopeIssue,
  adjudicateScoped,
  isScopedProposal,
  isScopedVerification,
} from "../lib/reviews/scoped-policy.ts";
import { inspectScopedCandidate } from "../lib/reviews/scoped-candidate.ts";
import { chooseTmdbMatch, resolveTarget } from "../lib/reviews/resolve.ts";
import {
  identityIssue,
  DOUBLE_TOASTED_CHANNEL,
} from "../lib/reviews/policy.ts";

const source = {
  title: "Example Show Season 2 Episode 3 review",
  description: "",
  publishedAt: "2026-12-10",
  thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
  videoId: "abcdefghijk",
  channelId: "UC_TEST",
};
const identity = {
  status: "review",
  title: "Example Show",
  medium: "tv",
  year: null,
  season: 2,
  episode: 3,
  scope: "episode",
  evidence: "Example Show",
  scopeEvidence: "Season 2 Episode 3",
  thumbnailText: "S2E3",
};
const transcript =
  "I'm reviewing Example Show Season 2 Episode 3. Overall, I have mixed feelings about this episode. Some scenes worked, some did not.";
const proposal = {
  identity,
  verdict: "neutral",
  basis: "explicit",
  verdictEvidence: "Overall, I have mixed feelings about this episode.",
  ratingEvidence: null,
  quote: null,
};
const verifier = {
  identity: "confirmed",
  medium: "tv",
  scope: "episode",
  season: 2,
  episode: 3,
  verdict: "neutral",
  verdictSupported: true,
  scopeEvidenceSupported: true,
  firsthandVerdictSupported: true,
  channelVerdictSupported: true,
  quoteSupported: false,
};
const target = {
  id: 123,
  title: "Example Show",
  medium: "tv",
  season: 2,
  episode: 3,
  releaseDate: "2026-12-04",
  poster_path: null,
  backdrop_path: null,
};
const stored = {
  id: 123,
  medium: "tv",
  season: 2,
  episode: null,
  channelId: source.channelId,
};
const keys = { ai: "test", tmdb: "test" };
const ops = (p = proposal, v = verifier, t = target) => ({
  extract: async () => p,
  resolve: async () => t,
  verify: async () => v,
});

test("episode is opt-in; production gate still rejects it", () => {
  assert.equal(
    identityIssue(identity, source, transcript, true),
    "episode_multiple_or_unknown_scope",
  );
  assert.equal(exactScopeIssue(identity, source, transcript), null);
});
test("no exact scope from an isolated episode number or existing season", () => {
  const id = { ...identity, scopeEvidence: "Episode 3", thumbnailText: null };
  assert.equal(
    exactScopeIssue(
      id,
      { ...source, title: "Example Show Episode 3 review" },
      transcript,
    ),
    "exact_episode_not_established",
  );
  assert.equal(
    exactScopeIssue({ ...id, season: null }, source, transcript),
    "season_unknown",
  );
  assert.equal(
    exactScopeIssue(
      { ...id, scopeEvidence: "Season 2 Episode 4" },
      source,
      transcript,
    ),
    "scope_evidence_missing",
  );
});
test("ranges and conflicting thumbnail or title never become a single episode", () => {
  for (const title of [
    "Example Show Season 2 Episodes 3 and 4 review",
    "Example Show S2E3-E4 review",
    "Example Show S2E3 & E4 review",
    "Example Show Season 2 Episode 3-4 review",
    "Example Show first two episodes review",
  ]) {
    assert.equal(
      exactScopeIssue(identity, { ...source, title }, transcript),
      "multiple_episodes_or_seasons",
      title,
    );
  }
  assert.equal(
    exactScopeIssue({ ...identity, thumbnailText: "S2E4" }, source, transcript),
    "conflicting_episode_scope",
  );
  assert.notEqual(
    exactScopeIssue(
      { ...identity, thumbnailText: "Season 3" },
      source,
      transcript,
    ),
    null,
  );
});
test("season and series require distinct scope evidence and reject partial screeners", () => {
  const si = {
    ...identity,
    scope: "season",
    episode: null,
    scopeEvidence: "Season 2",
    thumbnailText: null,
  };
  const ss = { ...source, title: "Example Show Season 2 review" };
  assert.equal(
    exactScopeIssue(si, ss, "I reviewed the entire Season 2."),
    null,
  );
  assert.notEqual(
    exactScopeIssue(
      si,
      ss,
      "I watched only the first three episodes of season 2.",
    ),
    null,
  );
  const whole = {
    ...si,
    season: null,
    scope: "whole",
    scopeEvidence: "entire series",
  };
  assert.equal(
    exactScopeIssue(
      whole,
      { ...source, title: "Example Show entire series review" },
      "I watched the entire series.",
    ),
    null,
  );
  assert.notEqual(
    exactScopeIssue(
      { ...whole, scopeEvidence: "Example Show" },
      { ...source, title: "Example Show review" },
      "I watched Example Show.",
    ),
    null,
  );
});
test("neutral requires positive evidence of mixed conclusion, not uncertainty or absent rating", () => {
  assert.equal(
    adjudicateScoped(proposal, verifier, transcript, source.channelId)
      .isNeutral,
    true,
  );
  assert.equal(
    adjudicateScoped(
      { ...proposal, verdict: "unclear" },
      { ...verifier, verdict: "unclear" },
      transcript,
      source.channelId,
    ).reason,
    "no_clear_verdict",
  );
  assert.equal(
    adjudicateScoped(
      { ...proposal, verdictEvidence: "Some scenes worked, some did not." },
      verifier,
      transcript,
      source.channelId,
    ).reason,
    "neutral_evidence_not_explicit",
  );
  assert.equal(
    adjudicateScoped(
      proposal,
      { ...verifier, channelVerdictSupported: false },
      transcript,
      source.channelId,
    ).reason,
    "channel_verdict_unconfirmed",
  );
  assert.equal(
    adjudicateScoped(
      proposal,
      { ...verifier, episode: 4 },
      transcript,
      source.channelId,
    ).reason,
    "independent_scope_not_confirmed",
  );
});
test("neutral rating must be midpoint or trusted borderline, with literal evidence", () => {
  for (const [e, ch, expected] of [
    ["I give this a five out of ten.", source.channelId, true],
    ["I give this an eight out of ten.", source.channelId, false],
    ["It's a low matinee.", DOUBLE_TOASTED_CHANNEL, true],
    ["I would give it the lowest of matinees.", DOUBLE_TOASTED_CHANNEL, true],
    ["It is the lower end of a matinee.", DOUBLE_TOASTED_CHANNEL, true],
    ["I give it a low matinee and a rental.", DOUBLE_TOASTED_CHANNEL, false],
    [
      "I give it full price but another reviewer said rental.",
      DOUBLE_TOASTED_CHANNEL,
      false,
    ],
    ["It's full price.", DOUBLE_TOASTED_CHANNEL, false],
  ]) {
    const p = {
      ...proposal,
      basis: "rating",
      verdictEvidence: e,
      ratingEvidence: e,
    };
    assert.equal(
      adjudicateScoped(p, verifier, transcript + " " + e, ch).status ===
        "verified",
      expected,
      e,
    );
  }
});
test("explicit recommendation survives missing quote and a contradictory verifier does not", () => {
  const evidence = "I absolutely recommend this episode.";
  const p = { ...proposal, verdict: "recommend", verdictEvidence: evidence };
  const v = { ...verifier, verdict: "recommend" };
  const result = adjudicateScoped(
    p,
    v,
    transcript + " " + evidence,
    source.channelId,
  );
  assert.equal(result.status, "verified");
  assert.equal(result.isNeutral, false);
  assert.equal(result.snippet, null);
  assert.equal(
    adjudicateScoped(
      p,
      { ...v, verdict: "skip" },
      transcript + " " + evidence,
      source.channelId,
    ).reason,
    "verifier_disagrees",
  );
});
test("missing and hallucinated evidence, secondhand claims and bad quote do not get through", () => {
  assert.equal(
    adjudicateScoped(
      { ...proposal, verdictEvidence: "I am torn." },
      verifier,
      transcript,
      source.channelId,
    ).reason,
    "verdict_evidence_missing",
  );
  const e = "From the way you describe it, I have mixed feelings.";
  assert.equal(
    adjudicateScoped(
      { ...proposal, verdictEvidence: e },
      verifier,
      transcript + " " + e,
      source.channelId,
    ).reason,
    "firsthand_verdict_unconfirmed",
  );
  const r = adjudicateScoped(
    { ...proposal, quote: "This was a completely different show." },
    { ...verifier, quoteSupported: true },
    transcript,
    source.channelId,
  );
  assert.equal(r.isNeutral, true);
  assert.equal(r.snippet, null);
});
test("same show scope correction is a preview; wrong production or creator remains held", async () => {
  const r = await inspectScopedCandidate(
    source,
    transcript,
    stored,
    keys,
    "test",
    ops(),
  );
  assert.equal(r.kind, "verified");
  assert.equal(r.inspection.scopeChanged, true);
  assert.equal(r.result.isNeutral, true);
  const mismatch = await inspectScopedCandidate(
    source,
    transcript,
    { ...stored, id: 456 },
    keys,
    "test",
    ops(),
  );
  assert.equal(mismatch.reason, "stored_target_mismatch");
  assert.equal(mismatch.result, undefined);
  const creator = await inspectScopedCandidate(
    source,
    transcript,
    { ...stored, channelId: "other" },
    keys,
    "test",
    ops(),
  );
  assert.equal(creator.reason, "wrong_creator");
});
test("catalogue matcher requires an actual exact episode date and number", () => {
  const hit = {
    id: 123,
    name: "Example Show",
    first_air_date: "2024-01-01",
    episode_air_date: "2026-12-04",
    episode_number: 3,
  };
  assert.equal(
    chooseTmdbMatch(identity, source, [], [hit], transcript, true, true)
      ?.episode,
    3,
  );
  assert.equal(
    chooseTmdbMatch(
      identity,
      source,
      [],
      [{ ...hit, episode_number: 4 }],
      transcript,
      true,
      true,
    ),
    null,
  );
  assert.equal(
    chooseTmdbMatch(
      identity,
      source,
      [],
      [{ ...hit, episode_air_date: "2027-01-30" }],
      transcript,
      true,
      true,
    ),
    null,
  );
  assert.equal(
    chooseTmdbMatch(identity, source, [], [hit], transcript, true),
    null,
  );
});
test("actual resolver fetches exact TMDB episode endpoint and rejects mismatched payload", async () => {
  const old = globalThis.fetch;
  try {
    let wrong = false;
    const urls = [];
    globalThis.fetch = async (input) => {
      const u = new URL(String(input));
      urls.push(u.pathname);
      if (u.pathname.endsWith("/search/movie"))
        return Response.json({ results: [], total_pages: 1 });
      if (u.pathname.endsWith("/search/tv"))
        return Response.json({
          results: [
            { id: 123, name: "Example Show", first_air_date: "2024-01-01" },
          ],
          total_pages: 1,
        });
      if (u.pathname.endsWith("/tv/123/season/2/episode/3"))
        return Response.json({
          season_number: 2,
          episode_number: wrong ? 4 : 3,
          air_date: "2026-12-04",
        });
      throw Error("Unexpected request");
    };
    assert.equal(
      (await resolveTarget(identity, source, "test", transcript, true, true))
        ?.episode,
      3,
    );
    assert.ok(urls.includes("/3/tv/123/season/2/episode/3"));
    wrong = true;
    assert.equal(
      await resolveTarget(identity, source, "test", transcript, true, true),
      null,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test("runtime rejects malformed scope output; no cast of null to neutral", () => {
  assert.equal(isScopedProposal(proposal), true);
  assert.equal(isScopedVerification(verifier), true);
  assert.equal(
    isScopedProposal({ ...proposal, identity: { ...identity, episode: "3" } }),
    false,
  );
  assert.equal(isScopedProposal({ ...proposal, verdict: null }), false);
  assert.equal(
    isScopedVerification({ ...verifier, scopeEvidenceSupported: null }),
    false,
  );
});
test("candidate API requests use separate strict schemas for extraction and independent verification", async () => {
  const { extractScopedReview, verifyScopedReview } =
    await import("../lib/reviews/model.ts");
  const old = globalThis.fetch;
  try {
    let count = 0;
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      assert.equal(String(url), "https://api.openai.com/v1/responses");
      assert.equal(body.text.format.strict, true);
      assert.equal(body.text.format.schema.additionalProperties, false);
      assert.ok(body.input[0].content.some((p) => p.type === "input_image"));
      if (count++ === 0) {
        assert.ok(
          body.text.format.schema.properties.identity.properties.episode,
        );
        return Response.json({
          status: "completed",
          output: [
            {
              content: [
                { type: "output_text", text: JSON.stringify(proposal) },
              ],
            },
          ],
        });
      }
      assert.ok(body.text.format.schema.properties.scopeEvidenceSupported);
      return Response.json({
        status: "completed",
        output: [
          {
            content: [{ type: "output_text", text: JSON.stringify(verifier) }],
          },
        ],
      });
    };
    assert.deepEqual(
      await extractScopedReview(source, transcript, "fake", "gpt-6-luna"),
      proposal,
    );
    assert.deepEqual(
      await verifyScopedReview(
        source,
        transcript,
        target,
        proposal,
        "fake",
        "gpt-6-luna",
      ),
      verifier,
    );
  } finally {
    globalThis.fetch = old;
  }
});
test("a disagreement between named ratings or a directional midpoint isn't neutral", () => {
  for (const [e, ch] of [
    ["Full price versus some ol' bullshit.", DOUBLE_TOASTED_CHANNEL],
    ["A low matinee and a rental.", DOUBLE_TOASTED_CHANNEL],
    ["Five out of ten but I recommend it.", source.channelId],
  ]) {
    assert.notEqual(
      adjudicateScoped(
        { ...proposal, basis: "rating", verdictEvidence: e, ratingEvidence: e },
        verifier,
        transcript + " " + e,
        ch,
      ).status,
      "verified",
      e,
    );
  }
});

test("lower-end matinee wording is never a strong positive price tier", async () => {
  const { namedRating } = await import("../lib/reviews/policy.ts");
  for (const text of [
    "lower end of a matinee",
    "lower end of the matinee",
    "lowest of matinees",
    "low matinée",
    "lower matinee",
  ])
    assert.equal(namedRating(text), "borderline", text);
  assert.equal(namedRating("high matinee"), "positive");
});

test("whole-film verification does not require separate TV scope evidence", () => {
  const p = {
    ...proposal,
    identity: {
      ...identity,
      medium: "movie",
      scope: "whole",
      season: null,
      episode: null,
      scopeEvidence: null,
    },
    verdictEvidence: "I have mixed feelings about this movie.",
  };
  const v = {
    ...verifier,
    medium: "movie",
    scope: "whole",
    season: null,
    episode: null,
    scopeEvidenceSupported: false,
  };
  const t = p.verdictEvidence;
  assert.equal(adjudicateScoped(p, v, t, source.channelId).status, "verified");
  for (const change of [
    { identity: "uncertain" },
    { medium: "tv" },
    { scope: "episode" },
    { season: 1 },
    { episode: 1 },
  ]) {
    assert.equal(
      adjudicateScoped(p, { ...v, ...change }, t, source.channelId).reason,
      "independent_scope_not_confirmed",
    );
  }
  assert.equal(
    adjudicateScoped(
      proposal,
      { ...verifier, scopeEvidenceSupported: false },
      transcript,
      source.channelId,
    ).reason,
    "independent_scope_not_confirmed",
  );
});

test("whole-film scope fix allows supported positive and negative conclusions, not invented evidence or panel attribution", () => {
  const mid = {
    ...identity,
    medium: "movie",
    scope: "whole",
    season: null,
    episode: null,
    scopeEvidence: null,
    thumbnailText: null,
  };
  for (const [verdict, evidence] of [
    ["recommend", "I absolutely recommend this film."],
    ["skip", "I would skip this movie."],
  ]) {
    const p = {
      ...proposal,
      identity: mid,
      verdict,
      verdictEvidence: evidence,
    };
    const v = {
      ...verifier,
      medium: "movie",
      scope: "whole",
      season: null,
      episode: null,
      scopeEvidenceSupported: false,
      verdict,
    };
    assert.equal(
      adjudicateScoped(p, v, evidence, source.channelId).status,
      "verified",
    );
    assert.equal(
      adjudicateScoped(
        p,
        { ...v, channelVerdictSupported: false },
        evidence,
        source.channelId,
      ).reason,
      "channel_verdict_unconfirmed",
    );
    assert.equal(
      adjudicateScoped(p, v, "A totally different statement.", source.channelId)
        .reason,
      "verdict_evidence_missing",
    );
  }
});
test("preview stops on unusable literal verdict evidence before spending verification credits", async () => {
  let spent = 0;
  const bad = {
    ...ops({ ...proposal, verdictEvidence: null }),
    resolve: async () => {
      spent++;
      return target;
    },
    verify: async () => {
      spent++;
      return verifier;
    },
  };
  const r = await inspectScopedCandidate(
    source,
    transcript,
    stored,
    keys,
    "test",
    bad,
  );
  assert.equal(r.reason, "verdict_evidence_missing");
  assert.equal(spent, 0);
  const badRating = {
    ...proposal,
    basis: "rating",
    ratingEvidence: "Five out of ten.",
  };
  const rating = await inspectScopedCandidate(
    source,
    transcript,
    stored,
    keys,
    "test",
    { ...bad, extract: async () => badRating },
  );
  assert.equal(rating.reason, "rating_not_verifiable");
  assert.equal(spent, 0);
});

test("opt-in rematch verifies a different exact production without making a same-target vote", async () => {
  const { proposedVerdict } = await import("../lib/reviews/recovery-queue.ts");
  const old = { ...stored, id: 456, medium: "movie", season: null };
  let checkedTarget;
  const r = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    {
      ...ops(),
      verify: async (_s, _t, resolved) => {
        checkedTarget = resolved;
        return verifier;
      },
    },
    true,
  );
  assert.equal(checkedTarget.id, 123);
  assert.equal(r.kind, "verified");
  assert.equal(r.reason, "target_repair_proposed");
  assert.equal(r.inspection.targetChanged, true);
  assert.equal(proposedVerdict(r), null);
  const held = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    ops(proposal, { ...verifier, channelVerdictSupported: false }),
    true,
  );
  assert.equal(held.kind, "held");
  assert.equal(held.result, undefined);
  const ordinary = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    ops(),
  );
  assert.equal(ordinary.reason, "stored_target_mismatch");
});
test("rematch never bypasses source creator, exact scope or catalogue contradictions", async () => {
  let verificationCalls = 0;
  const calls = {
    ...ops(),
    verify: async () => {
      verificationCalls++;
      return verifier;
    },
  };
  for (const [s, t, old] of [
    [{ ...source, channelId: "different" }, transcript, stored],
    [
      { ...source, title: "Example Show Season 2 Episodes 3 and 4 review" },
      transcript,
      stored,
    ],
    [source, transcript, { ...stored, medium: "game" }],
  ]) {
    const r = await inspectScopedCandidate(
      s,
      t,
      old,
      keys,
      "test",
      calls,
      true,
    );
    assert.equal(r.kind, "held");
  }
  const bad = await inspectScopedCandidate(
    source,
    transcript,
    stored,
    keys,
    "test",
    { ...calls, resolve: async () => ({ ...target, episode: 4 }) },
    true,
  );
  assert.equal(bad.reason, "wrong_episode");
  assert.equal(verificationCalls, 0);
});
test("explicit movie title year is normalized only in rematch and preserves version guard", async () => {
  const s = { ...source, title: "Example Film (2026) Movie Review" };
  const t =
    "Example Film (2026) is the subject of this review. I absolutely recommend this film.";
  const p = {
    ...proposal,
    identity: {
      ...identity,
      title: "Example Film (2026)",
      medium: "movie",
      scope: "whole",
      year: 2026,
      season: null,
      episode: null,
      scopeEvidence: null,
      thumbnailText: null,
      evidence: "Example Film (2026)",
    },
    verdict: "recommend",
    verdictEvidence: "I absolutely recommend this film.",
  };
  const v = {
    ...verifier,
    medium: "movie",
    scope: "whole",
    season: null,
    episode: null,
    scopeEvidenceSupported: false,
    verdict: "recommend",
  };
  const match = {
    ...target,
    id: 789,
    title: "Example Film",
    medium: "movie",
    season: null,
    episode: undefined,
    releaseDate: "2026-12-01",
  };
  const old = { ...stored, id: 456, medium: "movie", season: null };
  const r = await inspectScopedCandidate(
    s,
    t,
    old,
    keys,
    "test",
    {
      ...ops(p, v, match),
      resolve: async (q) => {
        assert.equal(q.identity.title, "Example Film");
        assert.equal(q.identity.year, 2026);
        return match;
      },
    },
    true,
  );
  assert.equal(r.kind, "verified");
  assert.equal(r.inspection.explicitYearNormalized, true);
  const wrong = await inspectScopedCandidate(
    s,
    t,
    old,
    keys,
    "test",
    ops(p, v, { ...match, releaseDate: "2001-12-01" }),
    true,
  );
  assert.equal(wrong.kind, "held");
  assert.notEqual(wrong.reason, "target_repair_proposed");
});
test("rematch missing literal evidence gets at most one retry, never selects disagreement", async () => {
  let extractions = 0,
    verifications = 0;
  const old = { ...stored, id: 456 };
  const create = (second) => ({
    ...ops(),
    extract: async (_s, _t, _key, _model, retry) => {
      extractions++;
      return retry ? second : { ...proposal, verdictEvidence: null };
    },
    verify: async () => {
      verifications++;
      return verifier;
    },
  });
  const r = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    create(proposal),
    true,
  );
  assert.equal(r.kind, "verified");
  assert.equal(r.inspection.evidenceRetried, true);
  assert.equal(extractions, 2);
  assert.equal(verifications, 1);
  extractions = verifications = 0;
  const bad = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    create({ ...proposal, verdict: "skip" }),
    true,
  );
  assert.equal(bad.reason, "evidence_retry_disagreement");
  assert.equal(extractions, 2);
  assert.equal(verifications, 0);
  extractions = verifications = 0;
  const fabricated = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    create({
      ...proposal,
      verdictEvidence: "This never appeared in the source.",
    }),
    true,
  );
  assert.equal(fabricated.reason, "verdict_evidence_missing");
  assert.equal(extractions, 2);
  assert.equal(verifications, 0);
  extractions = verifications = 0;
  const ordinary = await inspectScopedCandidate(
    source,
    transcript,
    old,
    keys,
    "test",
    create(proposal),
  );
  assert.equal(ordinary.reason, "verdict_evidence_missing");
  assert.equal(extractions, 1);
  assert.equal(verifications, 0);
});

test("split-season titles and partial screeners cannot establish a full season", () => {
  const season = {
    ...identity,
    scope: "season",
    episode: null,
    scopeEvidence: "Season 2",
    thumbnailText: null,
  };
  for (const [title, thumbnailText, text] of [
    ["Example Show Season 2 Part 1 review", null, "I enjoyed it."],
    ["Example Show Season 2 review", "Volume Two", "I enjoyed it."],
    [
      "Example Show Season 2 review",
      null,
      "I only saw the first half of season 2.",
    ],
    [
      "Example Show Season 2 review",
      null,
      "I watched the first seven episodes.",
    ],
  ]) {
    assert.equal(
      exactScopeIssue({ ...season, thumbnailText }, { ...source, title }, text),
      "partial_season_unconfirmed",
      title,
    );
  }
  assert.equal(
    exactScopeIssue(
      season,
      { ...source, title: "Example Show Season 2 review" },
      "I finished season 2. The first half was stronger than the second.",
    ),
    null,
  );
});

test("movie preview holds explicit non-viewing instead of scoring speculative reviews", () => {
  const movie = {
    ...identity,
    title: "Example Movie",
    medium: "movie",
    scope: "whole",
    season: null,
    episode: null,
    scopeEvidence: null,
    evidence: "Example Movie",
    thumbnailText: null,
  };
  const filmSource = { ...source, title: "Example Movie review" };
  for (const text of [
    "I haven't seen the movie yet, but it looks great.",
    "I have not yet watched this film. The story is fantastic.",
    "I haven’t personally seen the film yet.",
    "I'm reviewing the novel, not the movie.",
    "I am reviewing the book not this film.",
  ]) {
    assert.equal(
      exactScopeIssue(movie, filmSource, text),
      "firsthand_movie_viewing_unconfirmed",
      text,
    );
  }
  for (const text of [
    "My press screening was last week. I loved the film.",
    "I hadn't seen the movie until yesterday. I loved it.",
    "The film adapts the book. I think you will enjoy it.",
    "I haven't seen the sequel yet. I loved this movie.",
    "I read the book before watching the film. I recommend it.",
  ]) {
    assert.equal(exactScopeIssue(movie, filmSource, text), null, text);
  }
});

test("explicit non-viewing stops before catalogue or independent verifier calls", async () => {
  const filmSource = { ...source, title: "Example Movie review" };
  const filmProposal = {
    ...proposal,
    identity: {
      ...identity,
      title: "Example Movie",
      medium: "movie",
      scope: "whole",
      season: null,
      episode: null,
      scopeEvidence: null,
      evidence: "Example Movie",
      thumbnailText: null,
    },
    verdict: "recommend",
    verdictEvidence: "I recommend this movie.",
  };
  let resolutions = 0;
  let verifications = 0;
  const response = await inspectScopedCandidate(
    filmSource,
    "I haven't watched the movie yet. I recommend this movie.",
    { ...stored, medium: "movie", season: null, episode: null },
    keys,
    "test",
    {
      extract: async () => filmProposal,
      resolve: async () => {
        resolutions++;
        return null;
      },
      verify: async () => {
        verifications++;
        return null;
      },
    },
  );
  assert.equal(response.kind, "held");
  assert.equal(response.reason, "firsthand_movie_viewing_unconfirmed");
  assert.equal(resolutions, 0);
  assert.equal(verifications, 0);
});

test("explicit ordinal season scope (not premiere or episode inference)", () => {
  const s = { ...source, title: "Example Show finale review" };
  for (const [ordinal, number] of [["first", 1], ["second", 2], ["third", 3]]) {
    const evidence = "The " + ordinal + " season has concluded.";
    const t = "Example Show. " + evidence + " I loved the whole season.";
    const id = { ...identity, scope: "season", season: number, episode: null, thumbnailText: null, scopeEvidence: evidence };
    assert.equal(exactScopeIssue(id, s, t), null);
    assert.equal(exactScopeIssue({ ...id, season: number + 1 }, s, t), "exact_season_not_established");
    assert.notEqual(exactScopeIssue(id, { ...s, title: "Example Show first season Part 1" }, t), null);
    assert.equal(exactScopeIssue({ ...id, scopeEvidence: "I loved the whole season." }, s, t), "exact_season_not_established");
    assert.notEqual(exactScopeIssue({ ...id, scope: "whole", season: null }, s, t), null);
    assert.equal(exactScopeIssue(id, s, "Example Show. I loved it."), "scope_evidence_missing");
  }
});

test("literal identity evidence may be retried once without changing identity or verdict", async () => {
  const initial = { ...proposal, identity: { ...identity, evidence: "Fabricated polished identity excerpt" } };
  let calls = 0, verifies = 0;
  const run = async (second) => inspectScopedCandidate(source, transcript, stored, keys, "test", {
    ...ops(),
    extract: async (_s, _t, _k, _m, retry) => { calls++; return retry ? second : initial; },
    verify: async () => { verifies++; return verifier; },
  }, true, true);
  const fixed = await run(proposal);
  assert.equal(fixed.kind, "verified");
  assert.equal(calls, 2);
  assert.equal(verifies, 1);
  calls = verifies = 0;
  const sameInvalid = await run(initial);
  assert.equal(sameInvalid.reason, "unverified_identity_evidence");
  assert.equal(calls, 2);
  assert.equal(verifies, 0);
  calls = verifies = 0;
  const changed = await run({ ...proposal, identity: { ...identity, title: "Different Show" } });
  assert.equal(changed.reason, "evidence_retry_disagreement");
  assert.equal(calls, 2);
  assert.equal(verifies, 0);
});

test("verified verdict reports why an optional public quote was withheld", async () => {
  const validQuote = "Overall, I have mixed feelings about this episode.";
  const cases = [
    [null, true, "not_proposed"],
    ["This never appeared in the source.", true, "not_literal"],
    [validQuote, false, "verifier_rejected"],
    ["I have mixed feelings about this episode", true, "quality_guard_rejected"],
    [validQuote, true, "verified"],
  ];
  for (const [quote, quoteSupported, expected] of cases) {
    const r = await inspectScopedCandidate(
      source, transcript, stored, keys, "test",
      ops({ ...proposal, quote }, { ...verifier, quoteSupported }),
    );
    assert.equal(r.kind, "verified");
    assert.equal(r.inspection.quoteOutcome, expected);
    assert.equal(!!r.result.snippet, expected === "verified");
    assert.equal("quote" in r.inspection, false);
  }
});

test("explicit overall meh can be neutral; incidental criticism or directional advice cannot", () => {
  const movie = {...identity, medium:"movie", scope:"whole", season:null, episode:null, scopeEvidence:null, title:"Example Film"};
  const v={...verifier,medium:"movie",scope:"whole",season:null,episode:null};
  for(const [evidence,expected] of [
    ["My conclusion is meh.", "verified"],
    ["Overall, it's just meh.", "verified"],
    ["The soundtrack is meh.", "held"],
    ["My conclusion is meh, but I recommend it.", "held"],
    ["My conclusion is meh, skip it.", "held"],
  ]) {
    const p={...proposal,identity:movie,verdictEvidence:evidence};
    const r=adjudicateScoped(p,v,evidence,source.channelId);
    assert.equal(r.status,expected);
    if(expected==="verified"){assert.equal(r.isNeutral,true);assert.equal(r.recommend,null);}
  }
});
