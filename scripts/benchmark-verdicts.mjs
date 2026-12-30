// Node 22.18+ / 24: read-only. Uses actual production extraction + verification.
import fs from "node:fs/promises";
import { fetchVideoSource, fetchTranscript } from "../lib/reviews/source.ts";
import { extractReview, verifyReview } from "../lib/reviews/model.ts";
import { resolveTarget } from "../lib/reviews/resolve.ts";
import {
  DEFAULT_MODEL,
  adjudicate,
  identityIssue,
  containsExactWords,
} from "../lib/reviews/policy.ts";
const [mode, file = "/tmp/misfits-verdict-benchmark.json"] =
  process.argv.slice(2);
const sample = JSON.parse(
  await fs.readFile(
    new URL("./benchmark-review-sample.json", import.meta.url),
    "utf8",
  ),
);
const save = (path, data) =>
  fs.writeFile(path, JSON.stringify(data, null, 2), { mode: 0o600 });
const {
  YOUTUBE_API_KEY: yt,
  RAPIDAPI_KEY: rapid,
  OPENAI_API_KEY: ai,
  TMDB_API_KEY: tmdb,
  BENCHMARK_CANDIDATE: candidate,
} = process.env;
if (mode === "prepare") {
  if (!yt || !rapid)
    throw Error("YOUTUBE_API_KEY and RAPIDAPI_KEY must be configured locally");
  const rows = [];
  for (const row of sample) {
    const [metadata, source] = await Promise.all([
      fetchVideoSource(row.youtube_video_id, yt),
      fetchTranscript(row.youtube_video_id, rapid),
    ]);
    rows.push({
      ...row,
      metadata,
      source,
      expected: {
        judged: false,
        isReview: null,
        correctTitle: null,
        recommend: null,
      },
    });
    process.stdout.write(".");
  }
  await save(file, rows);
  console.log(
    "Saved " +
      rows.filter((r) => r.metadata && r.source).length +
      "/" +
      rows.length +
      " usable sources. Independently judge each real review and canonical target before comparison.",
  );
} else if (mode === "compare") {
  if (!ai || !tmdb)
    throw Error("OPENAI_API_KEY and TMDB_API_KEY must be configured locally");
  const rows = JSON.parse(await fs.readFile(file, "utf8"));
  const valid = rows.filter(
    (r) =>
      r.metadata &&
      r.source &&
      r.storedId &&
      r.expected?.judged === true &&
      typeof r.expected.isReview === "boolean" &&
      typeof r.expected.correctTitle === "boolean" &&
      [true, false, null].includes(r.expected.recommend),
  );
  if (
    valid.length < 50 ||
    new Set(valid.map((r) => r.youtube_video_id)).size < 50
  )
    throw Error(
      "Require 50 distinct independently adjudicated complete source reviews; replace unavailable captions before testing",
    );
  const legacyPrompt = await fs.readFile(
    new URL("./legacy-verdict-prompt.txt", import.meta.url),
    "utf8",
  );
  const results = [];
  for (const row of valid) {
    const outputs = {};
    try {
      const response = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + ai,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: DEFAULT_MODEL,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: legacyPrompt },
              {
                role: "user",
                content:
                  'Video title: "' +
                  row.metadata.title +
                  '"\n\nTranscript:\n' +
                  row.source.slice(-15000),
              },
            ],
          }),
          signal: AbortSignal.timeout(45000),
        },
      );
      if (!response.ok) throw Error("legacy HTTP " + response.status);
      const data = await response.json();
      const p = JSON.parse(data.choices[0].message.content);
      outputs.legacy = {
        published: p.isReview === true && typeof p.recommend === "boolean",
        recommend: p.recommend,
        quote: p.snippet,
        verbatim: !!p.snippet && containsExactWords(row.source, p.snippet),
        usage: data.usage,
      };
    } catch (error) {
      outputs.legacy = { error: error.message };
    }
    for (const model of [
      DEFAULT_MODEL,
      ...(candidate && candidate !== DEFAULT_MODEL ? [candidate] : []),
    ]) {
      try {
        const proposal = await extractReview(
          row.metadata,
          row.source,
          ai,
          model,
        );
        if (!proposal) {
          outputs[model] = { error: "extract unavailable" };
          continue;
        }
        const problem = identityIssue(
          proposal.identity,
          row.metadata,
          row.source,
        );
        if (problem) {
          outputs[model] = { published: false, reason: problem };
          continue;
        }
        const target = await resolveTarget(
          proposal.identity,
          row.metadata,
          tmdb,
          row.source,
        );
        if (
          !target ||
          target.id !== Number(row.storedId) ||
          target.medium !== row.kind ||
          (target.medium === "tv" &&
            target.season !== (row.storedSeason ?? null))
        ) {
          outputs[model] = {
            published: false,
            reason: "stored target unconfirmed",
            target: target ?? null,
          };
          continue;
        }
        const check = await verifyReview(
          row.metadata,
          row.source,
          target,
          proposal,
          ai,
          model,
        );
        if (!check) {
          outputs[model] = { error: "verification unavailable" };
          continue;
        }
        const result = adjudicate(proposal, check, row.source, row.metadata.channelId);
        outputs[model] = {
          published: result.status === "verified",
          recommend: result.recommend,
          quote: result.snippet,
          verbatim:
            !!result.snippet && containsExactWords(row.source, result.snippet),
          reason: result.reason,
        };
      } catch (error) {
        outputs[model] = { error: error.message };
      }
    }
    results.push({ id: row.id, expected: row.expected, outputs });
    await save(file + ".results.json", results);
    process.stdout.write(".");
  }
  for (const name of [
    "legacy",
    DEFAULT_MODEL,
    ...(candidate && candidate !== DEFAULT_MODEL ? [candidate] : []),
  ]) {
    const result = results.map((r) => ({
      actual: r.outputs[name],
      expected: r.expected,
    }));
    const eligible = result.filter(
      (r) =>
        r.expected.isReview &&
        r.expected.correctTitle &&
        typeof r.expected.recommend === "boolean",
    );
    console.log("\n" + name, {
      total: result.length,
      errors: result.filter((r) => r.actual?.error).length,
      eligible: eligible.length,
      correctPublished: eligible.filter(
        (r) =>
          r.actual?.published && r.actual.recommend === r.expected.recommend,
      ).length,
      wrongVerdict: eligible.filter(
        (r) =>
          r.actual?.published && r.actual.recommend !== r.expected.recommend,
      ).length,
      eligibleHeld: eligible.filter(
        (r) => !r.actual?.published && !r.actual?.error,
      ).length,
      unsafePublication: result.filter(
        (r) =>
          r.actual?.published &&
          (!r.expected.isReview ||
            !r.expected.correctTitle ||
            r.expected.recommend === null),
      ).length,
      nonVerbatimQuotes: result.filter(
        (r) => r.actual?.quote && !r.actual?.verbatim,
      ).length,
      publishedQuotes: result.filter((r) => r.actual?.quote).length,
    });
  }
  console.log(
    "Inspect every candidate quote against the full source for contextual accuracy. Results saved locally; no production writes.",
  );
} else
  throw Error(
    "Usage: node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare|compare [private-file]",
  );
