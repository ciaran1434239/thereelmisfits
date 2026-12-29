// Node 22+: read-only, no Supabase writes. Outputs stay local.
import fs from "node:fs/promises";
const [mode, file = "/tmp/misfits-verdict-benchmark.json"] =
  process.argv.slice(2);
const sample = JSON.parse(
  await fs.readFile(
    new URL("./benchmark-review-sample.json", import.meta.url),
    "utf8",
  ),
);
const labels = new Set([true, false, null]);
const save = (path, data) =>
  fs.writeFile(path, JSON.stringify(data, null, 2), { mode: 0o600 });
const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
if (mode === "prepare") {
  if (!process.env.RAPIDAPI_KEY)
    throw Error("RAPIDAPI_KEY missing from local environment");
  const host =
    "youtube-captions-transcript-subtitles-video-combiner.p.rapidapi.com";
  const rows = [];
  for (const row of sample) {
    let source = null;
    try {
      const res = await fetch(
        `https://${host}/download-webvtt/${row.youtube_video_id}?language=en&response_mode=default`,
        {
          headers: {
            "x-rapidapi-host": host,
            "x-rapidapi-key": process.env.RAPIDAPI_KEY,
          },
          signal: AbortSignal.timeout(30000),
        },
      );
      if (res.ok) {
        const raw = await res.text();
        if (raw.includes("WEBVTT"))
          source = raw
            .split("\n")
            .map((l) => l.trim())
            .filter(
              (l) =>
                l &&
                l !== "WEBVTT" &&
                !l.includes("-->") &&
                !/^\d+$|^[A-Z][A-Z-]+:/.test(l),
            )
            .join(" ")
            .replace(/<[^>]+>/g, "")
            .replace(/\[.*?\]|\(.*?\)/g, " ")
            .replace(/\s+/g, " ")
            .trim();
      }
    } catch {
      /* Missing transcripts are reported; never use AI labels as truth. */
    }
    rows.push({
      ...row,
      source: source?.length > 50 ? source : null,
      expected: {
        isReview: null,
        recommend: null,
        correctTitle: null,
        judged: false,
      },
    });
    process.stdout.write(".");
  }
  await save(file, rows);
  console.log(
    `\nSaved ${rows.filter((r) => r.source).length}/${rows.length} transcripts. Independently label each before comparing. Keep this file private.`,
  );
} else if (mode === "compare") {
  const rows = JSON.parse(await fs.readFile(file, "utf8"));
  if (
    !process.env.OPENAI_API_KEY ||
    !process.env.BENCHMARK_CANDIDATE ||
    process.env.BENCHMARK_CANDIDATE === "gpt-4o-mini"
  )
    throw Error(
      "Set OPENAI_API_KEY and BENCHMARK_CANDIDATE locally; choose a current model available in your account.",
    );
  const valid = rows.filter(
    (r) =>
      r.source &&
      r.expected?.judged === true &&
      typeof r.expected.isReview === "boolean" &&
      labels.has(r.expected.recommend) &&
      typeof r.expected.correctTitle === "boolean",
  );
  if (valid.length < 50)
    throw Error(
      `Only ${valid.length} fully human-judged transcripts. Replace unavailable sources and complete 50 labels first.`,
    );
  const route = await fs.readFile(
    new URL("../app/api/backfill/route.ts", import.meta.url),
    "utf8",
  );
  // Same extraction prompt as production, same last-15k excerpt for each model.
  const prompt = route
    .split("content: `You are an expert film/TV review data extractor.")[1]
    ?.split("`")[0];
  if (!prompt)
    throw Error("Production prompt changed; update benchmark before use");
  const system =
    "You are an expert film/TV review data extractor." +
    prompt.replace("${sourceLabel}", "transcript");
  const results = [];
  for (const row of valid) {
    const source = row.source.slice(-15000);
    const input = `Video title: "${row.video}"\n\nTranscript:\n${source}`;
    const outputs = {};
    for (const model of ["gpt-4o-mini", process.env.BENCHMARK_CANDIDATE]) {
      const baseline = model === "gpt-4o-mini";
      const endpoint = baseline ? "chat/completions" : "responses";
      const body = baseline
        ? {
            model,
            temperature: 0.1,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: system },
              { role: "user", content: input },
            ],
          }
        : {
            model,
            instructions: system,
            input,
            text: { format: { type: "json_object" } },
          };
      try {
        const resp = await fetch("https://api.openai.com/v1/" + endpoint, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + process.env.OPENAI_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60000),
        });
        if (!resp.ok) throw Error("HTTP " + resp.status);
        const data = await resp.json();
        const raw = baseline
          ? data.choices?.[0]?.message?.content
          : data.output
              ?.flatMap((o) => o.content ?? [])
              .find((c) => c.type === "output_text")?.text;
        const prediction = JSON.parse(raw);
        outputs[model] = {
          prediction,
          usage: data.usage,
          verbatim:
            !prediction.snippet ||
            (" " + norm(source) + " ").includes(
              " " + norm(prediction.snippet) + " ",
            ),
        };
      } catch (e) {
        outputs[model] = { error: e.message };
      }
    }
    results.push({ id: row.id, expected: row.expected, outputs });
    await save(file + ".results.json", results);
  }
  for (const model of ["gpt-4o-mini", process.env.BENCHMARK_CANDIDATE]) {
    const out = results.map((r) => ({
      actual: r.outputs[model],
      expected: r.expected,
    }));
    console.log(model, {
      samples: out.length,
      errors: out.filter((r) => r.actual.error).length,
      reviewCorrect: out.filter(
        (r) => r.actual.prediction?.isReview === r.expected.isReview,
      ).length,
      verdictCorrect: out.filter(
        (r) =>
          r.expected.isReview &&
          r.expected.correctTitle &&
          r.actual.prediction?.recommend === r.expected.recommend,
      ).length,
      verdictDenominator: out.filter(
        (r) => r.expected.isReview && r.expected.correctTitle,
      ).length,
      verbatimQuotes: out.filter(
        (r) => r.actual.prediction?.snippet && r.actual.verbatim,
      ).length,
      nonVerbatimQuotes: out.filter(
        (r) => r.actual.prediction?.snippet && !r.actual.verbatim,
      ).length,
      quotesForWrongTitle: out.filter(
        (r) => !r.expected.correctTitle && r.actual.prediction?.snippet,
      ).length,
    });
  }
} else
  throw Error(
    "Usage: node --env-file=.env.local scripts/benchmark-verdicts.mjs prepare|compare [private-file]",
  );
