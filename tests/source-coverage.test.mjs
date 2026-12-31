import test from "node:test";
import assert from "node:assert/strict";
import { sourceCoverage } from "../scripts/source-coverage.mjs";
const ids = ["00000000001", "00000000002", "00000000003", "00000000004"];
const label = (i, recommend) => ({
  youtube_video_id: ids[i],
  judged: true,
  independent: true,
  recommend,
});
const row = (i, output) => ({
  youtube_video_id: ids[i],
  eligibility: "eligible",
  identity: "matched",
  scope: "matched",
  transcript: "available",
  outputs: { trial: output },
});
const positive = {
  published: true,
  recommend: true,
  quote: "private example",
  verbatim: true,
};
test("discovery preserves unseen, unmatched, episode and missing transcript cases", () => {
  const r = sourceCoverage(
    ids,
    [
      { ...row(0), episode_number: 2, transcript: "missing" },
      {
        youtube_video_id: ids[1],
        identity: "unmatched",
        eligibility: "ineligible",
      },
      { ...row(2, positive), scope: "mismatch" },
    ],
    "trial",
    [label(0, false), label(2, true)],
  );
  assert.equal(r.discovered, 4);
  assert.equal(r.observed, 3);
  assert.equal(r.storedEpisodes, 1);
  assert.equal(r.stages.identity.unmatched, 1);
  assert.equal(r.stages.transcript.missing, 1);
  assert.equal(r.stages.transcript.unknown, 2);
  assert.equal(r.verdict.unknown, 3);
  assert.equal(r.positive.covered, 0);
  assert.equal(r.negative.sources, 1);
  assert.equal(r.negative.covered, 0);
  assert.equal(r.unlabeled, 2);
  for (const counts of Object.values(r.stages))
    assert.equal(
      Object.values(counts).reduce((a, b) => a + b),
      4,
    );
});
test("coverage distinguishes independent polarity, disagreements, holds and provider errors", () => {
  const r = sourceCoverage(
    ids,
    [
      { ...row(0, positive), quoteJudgments: { trial: "misleading" } },
      row(1, { published: true, recommend: false }),
      row(2, { published: false }),
      row(3, { error: "private failure" }),
    ],
    "trial",
    [label(0, false), label(1, false), label(2, true)],
  );
  assert.deepEqual(r.negative, {
    sources: 2,
    covered: 2,
    agreed: 1,
    disagreed: 1,
  });
  assert.deepEqual(r.positive, {
    sources: 1,
    covered: 0,
    agreed: 0,
    disagreed: 0,
  });
  assert.equal(r.verdict.error, 1);
  assert.equal(r.verdict.held, 1);
  assert.equal(r.quote.verbatim, 1);
  assert.equal(r.quote.none, 1);
  assert.equal(r.context.misleading, 1);
  assert.doesNotMatch(JSON.stringify(r), /private|00000000001/);
});
test("stored and model recommendations never become labels", () => {
  const r = sourceCoverage(
    ids,
    [
      {
        ...row(0, positive),
        recommend: true,
        expected: { judged: true, recommend: true },
      },
    ],
    "trial",
  );
  assert.equal(r.unlabeled, 4);
  assert.equal(r.positive.sources, 0);
  assert.equal(r.verdict.positive, 1);
});
test("rejects contaminated cohorts, ambiguous labels and malformed observations", () => {
  assert.throws(() => sourceCoverage([...ids, ids[0]], [], "trial"));
  assert.throws(
    () => sourceCoverage(Array(501).fill(ids[0]), [], "trial"),
    /cohort/,
  );
  assert.throws(() => sourceCoverage(ids.slice(1), [row(0)], "trial"));
  assert.throws(() => sourceCoverage(ids, [row(0), row(0)], "trial"));
  assert.throws(() =>
    sourceCoverage(ids, [], "trial", [
      { ...label(0, true), independent: false },
    ]),
  );
  assert.throws(() =>
    sourceCoverage(ids, [row(0, { published: true })], "trial"),
  );
  assert.throws(() =>
    sourceCoverage(ids, [{ ...row(0), scope: "invalid" }], "trial"),
  );
});

import { spawnSync } from "node:child_process";
test("stdin CLI emits counts only and redacts malformed input", () => {
  const run = (input) =>
    spawnSync(process.execPath, ["scripts/source-coverage.mjs"], {
      input,
      encoding: "utf8",
    });
  const ok = run(
    JSON.stringify({
      discovered: ids,
      observations: [row(0, positive)],
      engine: "trial",
    }),
  );
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).discovered, 4);
  assert.doesNotMatch(ok.stdout + ok.stderr, /private example|00000000001/);
  const bad = run("private example");
  assert.equal(bad.status, 1);
  assert.doesNotMatch(bad.stdout + bad.stderr, /private example/);
});
