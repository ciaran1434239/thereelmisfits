// Local, capped read-only pilot: no privileged database key and no writes to the site.
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  fetchVideoSource,
  fetchTranscriptDetailed,
} from "../lib/reviews/source.ts";
import {
  evaluatePilot,
  focusedCommentary,
  PILOT_ENGINE,
} from "../lib/reviews/candidate-pilot.ts";
import {
  selectPilot,
  pilotSummary,
  pilotEvidenceContext,
} from "./review-pilot-utils.mjs";

const model = process.env.BENCHMARK_CANDIDATE || "gpt-6-luna";
const retryMissing = process.argv.includes("--retry-missing");
const dir = ".benchmark-private";
const reportFile = path.join(dir, "review-pilot-v6.1.json");
const read = async (p) => JSON.parse(await fs.readFile(p, "utf8"));
let report;
try {
  report = await read(reportFile);
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (report && (report.engine !== PILOT_ENGINE || report.model !== model))
  throw Error(
    "Pilot version/model changed; archive the existing private report first.",
  );
const required = [
  "OPENAI_API_KEY",
  "TMDB_API_KEY",
  "YOUTUBE_API_KEY",
  "RAPIDAPI_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
];
if (required.some((k) => !process.env[k]))
  throw Error("Missing required existing .env.local API configuration.");
const save = async () => {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = reportFile + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(report, null, 2), { mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, reportFile);
};
if (retryMissing && !report) throw Error("Run the original pilot first.");
if (!report) {
  // Exclude the old development set and previously prepared/labelled holdout.
  const old = await read(
    new URL("./benchmark-review-sample.json", import.meta.url),
  );
  const judged = await read(path.join(dir, "fresh-judged.json"));
  const excluded = new Set([...old, ...judged].map((r) => r.youtube_video_id));
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const pool = [];
  for (const kind of ["movie", "tv"]) {
    const { data, error } = await client
      .from("reviews")
      .select(
        "id,youtube_video_id,title,posted_at,movie_id,show_id,season_number,game_id,recommend,snippet,quality_status,creators(name,youtube_channel_id),movies(title),shows(title)",
      )
      .not(kind === "movie" ? "movie_id" : "show_id", "is", null)
      .eq("is_manual_override", false)
      .not("youtube_video_id", "is", null)
      .order("posted_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(500);
    if (error)
      throw Error(
        "Could not read review catalogue with the site's existing anon key: " +
          error.message,
      );
    pool.push(...data);
  }
  const sample = selectPilot(pool, excluded);
  if (!sample.length)
    throw Error("No eligible unseen catalogue reviews available.");
  report = {
    engine: PILOT_ENGINE,
    model,
    createdAt: new Date().toISOString(),
    readOnly: true,
    sample,
    results: {},
  };
  await save();
}
const retryIds = new Set(
  retryMissing
    ? report.sample
        .filter((row) => {
          const prior = report.results[row.id];
          return (
            prior?.kind === "missing" &&
            (prior.reason === "transcript_missing_unusable_or_too_long" ||
              prior.reason?.startsWith("caption_"))
          );
        })
        .map((row) => row.id)
    : [],
);
let retryProcessed = 0;
for (const row of report.sample) {
  if (retryMissing && !retryIds.has(row.id)) continue;
  if (Object.hasOwn(report.results, row.id) && !retryIds.has(row.id)) continue;
  let output;
  try {
    const source = await fetchVideoSource(
      row.videoId,
      process.env.YOUTUBE_API_KEY,
    );
    if (!source || !source.thumbnailUrl)
      output = {
        kind: "missing",
        reason: "video_metadata_or_thumbnail_unavailable",
        target: null,
      };
    else if (source.channelId !== row.stored.channelId)
      output = { kind: "held", reason: "wrong_creator", target: null };
    else if (focusedCommentary(source.title))
      output = {
        kind: "held",
        reason: "focused_plot_commentary",
        target: null,
        sourceTitle: source.title,
      };
    else {
      const caption = await fetchTranscriptDetailed(
        row.videoId,
        process.env.RAPIDAPI_KEY,
      );
      if (!caption.ok)
        output = {
          kind: "missing",
          reason: caption.reason,
          target: null,
          captionAttempts: caption.attempts,
          captionHttpStatus: caption.httpStatus ?? null,
        };
      else {
        const transcript = caption.transcript;
        const evaluated = await evaluatePilot(
          source,
          transcript,
          row.stored,
          { ai: process.env.OPENAI_API_KEY, tmdb: process.env.TMDB_API_KEY },
          model,
        );
        output = { ...evaluated, sourceTitle: source.title };
        // Private contextual excerpt for spot-checks, not an article or public quote.
        if (evaluated.kind === "verified") {
          output.context = pilotEvidenceContext(
            transcript,
            evaluated.result.verdictEvidence,
          );
          output.snippetContext = pilotEvidenceContext(
            transcript,
            evaluated.result.snippet,
          );
        }
      }
    }
  } catch {
    output = { kind: "error", reason: "evaluation_failed", target: null };
  }
  if (retryIds.has(row.id)) {
    report.previousMissing ??= {};
    report.previousMissing[row.id] ??= report.results[row.id];
  }
  report.results[row.id] = output;
  report.summary = pilotSummary(report.sample, report.results);
  await save();
  console.log(
    retryMissing
      ? `Retried ${++retryProcessed}/${retryIds.size}: ${output.kind} (${output.reason ?? "verified"})`
      : `Checked ${Object.keys(report.results).length}/${report.sample.length}: ${output.kind}`,
  );
}
console.log(JSON.stringify(report.summary, null, 2));
console.log("Private read-only report: " + reportFile);
