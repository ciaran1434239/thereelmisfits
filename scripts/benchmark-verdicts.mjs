// Node 22.18+ / 24. Read-only benchmark using the exact production evaluator.
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fetchVideoSource, fetchTranscript } from "../lib/reviews/source.ts";
import { evaluateCandidate } from "../lib/reviews/candidate.ts";
import { evaluateReview } from "../lib/reviews/evaluate.ts";
import {
  DEFAULT_MODEL,
  CANDIDATE_ENGINE_VERSION,
  ENGINE_VERSION,
  containsExactWords,
} from "../lib/reviews/policy.ts";
import {
  usable,
  selectGold,
  summarizeBenchmark,
} from "./benchmark-metrics.mjs";

const [mode, file = path.resolve(".benchmark-private/benchmark.json")] =
  process.argv.slice(2);
const sample = JSON.parse(
  await fs.readFile(
    new URL("./benchmark-review-sample.json", import.meta.url),
    "utf8",
  ),
);
const {
  YOUTUBE_API_KEY: yt,
  RAPIDAPI_KEY: rapid,
  OPENAI_API_KEY: ai,
  TMDB_API_KEY: tmdb,
  BENCHMARK_CANDIDATE: candidate = "gpt-6-luna",
} = process.env;
if (!/^[\w.-]{1,80}$/.test(candidate))
  throw Error("Invalid candidate model ID.");
const experimental = mode === "compare-v4" || mode === "report-v4";
const resultsFile =
  file + "." + candidate + (experimental ? ".v4" : "") + ".results.json";
const engine = experimental ? CANDIDATE_ENGINE_VERSION : ENGINE_VERSION;
const read = async (p, fallback) => {
  try {
    return JSON.parse(await fs.readFile(p, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
};
async function save(p, data) {
  await fs.mkdir(path.dirname(p), { recursive: true, mode: 0o700 });
  const tmp = p + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, p);
}
const hash = (data) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
if (mode === "prepare") {
  if (!yt || !rapid)
    throw Error("YOUTUBE_API_KEY and RAPIDAPI_KEY must be configured locally.");
  const siblings = await fs.readdir(path.dirname(file)).catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  if (
    siblings.some(
      (name) =>
        name.startsWith(path.basename(file) + ".") &&
        name.endsWith(".results.json"),
    )
  )
    throw Error(
      "Source set is frozen after comparison. Archive results first.",
    );
  const previous = await read(file, []);
  const rows = sample.map((s) => ({
    ...s,
    ...(previous.find(
      (r) => r.id === s.id && r.youtube_video_id === s.youtube_video_id,
    ) ?? {}),
    ...s,
  }));
  // Preserve all previously judged sources and avoid paying for repeat failed requests.
  // Stop after a small buffer beyond the required 50 usable cases.
  const retryMissing = process.env.BENCHMARK_RETRY_MISSING === "1";
  for (const row of rows) {
    if (rows.filter(usable).length >= 54) break;
    if (usable(row)) continue;
    if (
      !retryMissing &&
      Object.hasOwn(row, "metadata") &&
      Object.hasOwn(row, "source")
    )
      continue;
    const [metadata, source] = await Promise.all([
      fetchVideoSource(row.youtube_video_id, yt),
      fetchTranscript(row.youtube_video_id, rapid),
    ]);
    Object.assign(row, {
      metadata,
      source,
      expected: {
        judged: false,
        isReview: null,
        correctTitle: null,
        recommend: null,
        note: "",
        evidence: "",
      },
    });
    await save(file, rows);
    console.log(
      "Prepared " +
        rows.filter(usable).length +
        "/" +
        rows.length +
        " usable sources so far.",
    );
  }
  await save(file, rows);
  console.log(
    "Usable sources: " +
      rows.filter(usable).length +
      "/" +
      rows.length +
      ". Judge 50 cases independently before comparison. Missing captions do not count as a verdict.",
  );
} else if (mode === "compare" || mode === "compare-v4") {
  if (!ai || !tmdb)
    throw Error("OPENAI_API_KEY and TMDB_API_KEY must be configured locally.");
  const rows = await read(file, []);
  const valid = selectGold(rows);
  const models = experimental
    ? [candidate]
    : [...new Set([DEFAULT_MODEL, candidate])];
  if (!experimental && models.length !== 2)
    throw Error(
      "Choose a different candidate model from the production baseline.",
    );
  const gold = valid.map((r) => ({
    ...r,
    expected: {
      ...r.expected,
      correctCreator: r.metadata.channelId === r.storedChannelId,
    },
  }));
  const signature = hash({ engine, models, rows: gold });
  const existing = await read(resultsFile, null);
  if (existing && existing.signature !== signature)
    throw Error(
      "The saved comparison uses a different source or gold set. Archive its results file before repeating; do not silently reuse old outputs.",
    );
  const result = existing ?? {
    signature,
    engine,
    models,
    createdAt: new Date().toISOString(),
    results: gold.map((row) => ({
      id: row.id,
      expected: row.expected,
      outputs: {},
      quoteJudgments: {},
    })),
  };
  await save(resultsFile, result);
  for (const row of gold) {
    let entry = result.results.find((r) => r.id === row.id);
    if (!entry) {
      entry = {
        id: row.id,
        expected: row.expected,
        outputs: {},
        quoteJudgments: {},
      };
      result.results.push(entry);
    }
    for (const model of models) {
      if (entry.outputs[model]) continue;
      try {
        const evaluated = await (
          experimental ? evaluateCandidate : evaluateReview
        )(
          row.metadata,
          row.source,
          {
            id: Number(row.storedId),
            medium: row.kind,
            season: row.storedSeason ?? null,
            channelId: row.storedChannelId,
          },
          { ai, tmdb },
          model,
        );
        entry.outputs[model] =
          evaluated.kind === "verified"
            ? {
                published: true,
                recommend: evaluated.result.recommend,
                quote: evaluated.result.snippet,
                verbatim:
                  !!evaluated.result.snippet &&
                  containsExactWords(row.source, evaluated.result.snippet),
                target: evaluated.target,
                verdictEvidence: evaluated.result.verdictEvidence,
              }
            : {
                published: false,
                reason: evaluated.reason,
                target: evaluated.target,
                ...(evaluated.kind === "error" || evaluated.kind === "missing"
                  ? { error: evaluated.reason }
                  : {}),
              };
      } catch {
        entry.outputs[model] = { published: false, error: "evaluation_failed" };
      }
      await save(resultsFile, result);
      console.log(
        "Completed " +
          result.results.reduce(
            (n, r) => n + Object.keys(r.outputs).length,
            0,
          ) +
          "/" +
          gold.length * models.length +
          " model evaluations.",
      );
    }
  }
  console.log(JSON.stringify(summarizeBenchmark(result.results), null, 2));
  console.log(
    "Comparison complete. Review every proposed quote in context, blind to model name, before deciding. No production writes.",
  );
} else if (mode === "report" || mode === "report-v4") {
  const result = await read(resultsFile, null);
  if (!result) throw Error("No comparison results yet.");
  console.log(JSON.stringify(summarizeBenchmark(result.results), null, 2));
} else
  throw Error(
    "Usage: node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare|compare|compare-v4|report|report-v4 [private-file]",
  );
