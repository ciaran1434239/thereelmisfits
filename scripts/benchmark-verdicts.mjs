// Node 22.18+ / 24. Read-only benchmark using the exact production evaluator.
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fetchVideoSource, fetchTranscript } from "../lib/reviews/source.ts";
import { evaluateCandidateV6 } from "../lib/reviews/candidate-v6.ts";
import { evaluateCandidate } from "../lib/reviews/candidate.ts";
import { evaluateReview } from "../lib/reviews/evaluate.ts";
import {
  DEFAULT_MODEL,
  CANDIDATE_ENGINE_VERSION,
  V6_ENGINE_VERSION,
  ENGINE_VERSION,
  containsExactWords,
} from "../lib/reviews/policy.ts";
import {
  usable,
  selectGold,
  summarizeBenchmark,
} from "./benchmark-metrics.mjs";

const [mode, inputFile] = process.argv.slice(2);
const fresh = mode === "prepare-fresh";
const file =
  inputFile ??
  path.resolve(
    fresh
      ? ".benchmark-private/fresh.json"
      : ".benchmark-private/benchmark.json",
  );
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
// Preserve historical V4 results without accidentally labelling V5 outputs V4.
if (mode === "compare-v4")
  throw Error(
    "V4 is archived. Use compare-v5; report-v4 still reads saved results.",
  );
const v6 = mode === "compare-v6" || mode === "report-v6";
const experimental = v6 || mode === "compare-v5" || mode === "report-v5";
const baselineOnly = mode === "compare-baseline" || mode === "report-baseline";
const suffix = baselineOnly
  ? ".baseline"
  : v6
    ? ".v6"
    : mode === "report-v4"
      ? ".v4"
      : experimental
        ? ".v5"
        : "";
const resultsFile =
  file +
  "." +
  (baselineOnly ? DEFAULT_MODEL : candidate) +
  suffix +
  ".results.json";
const engine = v6
  ? V6_ENGINE_VERSION
  : experimental
    ? CANDIDATE_ENGINE_VERSION
    : ENGINE_VERSION;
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
if (mode === "prepare" || fresh) {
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
  if (fresh && previous.length && previous.some((r) => r.cohort !== "fresh-v5"))
    throw Error(
      "Refusing to overwrite an existing non-holdout benchmark. Choose a new file.",
    );
  const selected = fresh
    ? previous.length
      ? previous
      : await (
          await import("./benchmark-fresh-sample.mjs")
        ).freshSampleFromDatabase(sample)
    : sample;
  if (!fresh && previous.some((r) => r.cohort === "fresh-v5"))
    throw Error("Use prepare-fresh for the holdout file.");
  const rows = selected.map((s) => ({
    ...s,
    ...(previous.find(
      (r) => r.id === s.id && r.youtube_video_id === s.youtube_video_id,
    ) ?? {}),
    ...s,
  }));
  // Preserve all previously judged sources and avoid paying for repeat failed requests.
  // Stop after a small buffer beyond the required 50 usable cases.
  const retryMissing = process.env.BENCHMARK_RETRY_MISSING === "1";
  await save(file, rows);
  const usableCount = (kind) =>
    rows.filter(
      (r) => usable(r) && !r.expected?.excluded && (!kind || r.kind === kind),
    ).length;
  for (const row of rows) {
    if (
      fresh
        ? usableCount("movie") >= 27 && usableCount("tv") >= 27
        : usableCount() >= 54
    )
      break;
    if (fresh && usableCount(row.kind) >= 27) continue;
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
  if (fresh)
    console.log(
      `Fresh holdout usable: ${usableCount("movie")} film / ${usableCount("tv")} TV. Need 25 independently judged each.`,
    );
  console.log(
    "Usable sources: " +
      rows.filter(usable).length +
      "/" +
      rows.length +
      ". Judge 50 cases independently before comparison. Missing captions do not count as a verdict.",
  );
} else if (
  mode === "compare" ||
  mode === "compare-v5" ||
  mode === "compare-v6" ||
  mode === "compare-baseline"
) {
  if (!ai || !tmdb)
    throw Error("OPENAI_API_KEY and TMDB_API_KEY must be configured locally.");
  const rows = await read(file, []);
  const valid = selectGold(rows);
  const models = baselineOnly
    ? [DEFAULT_MODEL]
    : experimental
      ? [candidate]
      : [...new Set([DEFAULT_MODEL, candidate])];
  if (!experimental && !baselineOnly && models.length !== 2)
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
      kind: row.kind,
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
        kind: row.kind,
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
          v6
            ? evaluateCandidateV6
            : experimental
              ? evaluateCandidate
              : evaluateReview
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
  if (result.results.some((r) => r.kind === "tv")) {
    for (const kind of ["movie", "tv"])
      console.log(
        kind +
          " results: " +
          JSON.stringify(
            summarizeBenchmark(result.results.filter((r) => r.kind === kind)),
            null,
            2,
          ),
      );
  }
  console.log(
    "Comparison complete. Review every proposed quote in context, blind to model name, before deciding. No production writes.",
  );
} else if (
  mode === "report" ||
  mode === "report-v4" ||
  mode === "report-v5" ||
  mode === "report-v6" ||
  mode === "report-baseline"
) {
  const result = await read(resultsFile, null);
  if (!result) throw Error("No comparison results yet.");
  console.log(JSON.stringify(summarizeBenchmark(result.results), null, 2));
  if (result.results.some((r) => r.kind === "tv")) {
    for (const kind of ["movie", "tv"])
      console.log(
        kind +
          " results: " +
          JSON.stringify(
            summarizeBenchmark(result.results.filter((r) => r.kind === kind)),
            null,
            2,
          ),
      );
  }
} else
  throw Error(
    "Usage: node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare|prepare-fresh|compare|compare-v5|compare-v6|compare-baseline|report|report-v4|report-v5|report-v6|report-baseline [private-file]",
  );
