// Offline only. Join observations onto the discovery list, never the reverse.
import { validVideoId } from "../lib/reviews/ingestion-policy.ts";

const stages = {
  eligibility: ["eligible", "ineligible"],
  identity: ["matched", "unmatched", "ambiguous"],
  scope: ["matched", "mismatch", "ambiguous"],
  transcript: ["available", "missing", "blocked", "error"],
};
const histogram = (keys) =>
  Object.fromEntries([...keys, "unknown"].map((k) => [k, 0]));
const group = () => ({ sources: 0, covered: 0, agreed: 0, disagreed: 0 });

export function sourceCoverage(discovered, observations, engine, labels = []) {
  if (
    !Array.isArray(discovered) ||
    discovered.length > 500 ||
    typeof engine !== "string" ||
    !engine.trim()
  )
    throw Error("Invalid cohort or engine");
  const ids = new Set(discovered);
  if (ids.size !== discovered.length || !discovered.every(validVideoId))
    throw Error("Invalid or duplicate discovery ID");
  function index(rows) {
    if (!Array.isArray(rows) || rows.length > ids.size)
      throw Error("Invalid join size");
    const map = new Map();
    for (const row of rows) {
      const id = row?.youtube_video_id;
      if (!ids.has(id) || map.has(id))
        throw Error("Unknown or duplicate joined ID");
      map.set(id, row);
    }
    return map;
  }
  const observed = index(observations),
    independent = index(labels);
  const report = {
    discovered: ids.size,
    observed: observed.size,
    storedEpisodes: 0,
    stages: Object.fromEntries(
      Object.entries(stages).map(([key, values]) => [key, histogram(values)]),
    ),
    verdict: histogram(["positive", "negative", "held", "error"]),
    quote: histogram(["none", "verbatim", "nonVerbatim", "unchecked"]),
    context: histogram(["accurate", "misleading", "unverifiable"]),
    positive: group(),
    negative: group(),
    unlabeled: ids.size - independent.size,
  };
  for (const id of ids) {
    const row = observed.get(id) ?? {};
    if (row.episode_number != null) report.storedEpisodes++;
    for (const [key, values] of Object.entries(stages)) {
      const value = row[key] ?? "unknown";
      if (value !== "unknown" && !values.includes(value))
        throw Error("Invalid stage: " + key);
      report.stages[key][value]++;
    }
    const actual = Object.hasOwn(row.outputs ?? {}, engine)
      ? row.outputs[engine]
      : null;
    let verdict = "unknown";
    if (actual?.error) verdict = "error";
    else if (actual?.published === false) verdict = "held";
    else if (actual?.published === true) {
      if (typeof actual.recommend !== "boolean")
        throw Error("Missing binary verdict");
      verdict = actual.recommend ? "positive" : "negative";
      if (!actual.quote?.trim()) report.quote.none++;
      else {
        const check = actual.verbatim;
        report.quote[
          check === true
            ? "verbatim"
            : check === false
              ? "nonVerbatim"
              : "unchecked"
        ]++;
        const context = row.quoteJudgments?.[engine] ?? "unknown";
        if (
          typeof context !== "string" ||
          !Object.hasOwn(report.context, context)
        )
          throw Error("Invalid quote judgment");
        report.context[context]++;
      }
    } else if (actual != null) throw Error("Invalid engine output");
    report.verdict[verdict]++;
    if (!independent.has(id)) continue;
    const label = independent.get(id);
    if (
      label.judged !== true ||
      label.independent !== true ||
      typeof label.recommend !== "boolean"
    )
      throw Error("Independent binary judgment required");
    const expected = label.recommend ? "positive" : "negative";
    const bucket = report[expected];
    bucket.sources++;
    if (
      row.eligibility === "eligible" &&
      row.identity === "matched" &&
      row.scope === "matched" &&
      row.transcript === "available" &&
      (verdict === "positive" || verdict === "negative")
    ) {
      bucket.covered++;
      bucket[expected === verdict ? "agreed" : "disagreed"]++;
    }
  }
  return report;
}

// Keep evidence out of arguments, logs and parse errors.
if (import.meta.main) {
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) throw Error();
      chunks.push(chunk);
    }
    const { discovered, observations, engine, labels } = JSON.parse(
      Buffer.concat(chunks).toString("utf8"),
    );
    console.log(
      JSON.stringify(
        sourceCoverage(discovered, observations, engine, labels),
        null,
        2,
      ),
    );
  } catch {
    console.error(
      "Invalid source coverage input. Check the schema and size limits.",
    );
    process.exitCode = 1;
  }
}
