import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  usable,
  validGold,
  selectGold,
  summarizeBenchmark,
} from "./benchmark-metrics.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const file = path.join(root, ".benchmark-private", "benchmark.json");
const sample = JSON.parse(
  await fs.readFile(
    new URL("./benchmark-review-sample.json", import.meta.url),
    "utf8",
  ),
);
const html = await fs.readFile(
  new URL("./benchmark-workbench.html", import.meta.url),
  "utf8",
);
const models = ["gpt-6-luna", "gpt-6.2-sol"];
const port = 4311,
  origin = "http://127.0.0.1:" + port;
let job = null,
  log = "";
const resultsPath = (model) => file + "." + model + ".results.json";
async function read(p, fallback) {
  try {
    return JSON.parse(await fs.readFile(p, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
}
async function save(p, data) {
  await fs.mkdir(path.dirname(p), { recursive: true, mode: 0o700 });
  await fs.writeFile(p + ".tmp", JSON.stringify(data, null, 2), {
    mode: 0o600,
  });
  await fs.chmod(p + ".tmp", 0o600);
  await fs.rename(p + ".tmp", p);
}
function send(res, code, data, type = "application/json; charset=utf-8") {
  res.writeHead(code, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https://i.ytimg.com https://img.youtube.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  res.end(type.startsWith("application/json") ? JSON.stringify(data) : data);
}
async function body(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 32000) throw Error("Request too large");
  }
  return JSON.parse(raw || "{}");
}
function run(mode, model) {
  if (job) throw Error("A benchmark action is already running.");
  log = "Starting " + mode + "…\n";
  job = mode;
  const child = spawn(
    process.execPath,
    [path.join(root, "scripts", "benchmark-verdicts.mjs"), mode, file],
    {
      cwd: root,
      env: { ...process.env, BENCHMARK_CANDIDATE: model },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const append = (chunk) => {
    log = (log + chunk.toString()).slice(-12000);
  };
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  child.on("error", () => {
    log += "\nUnable to start benchmark.";
    job = null;
  });
  child.on("close", (code) => {
    log +=
      "\n" +
      (code === 0
        ? "Finished."
        : "Stopped with exit code " + code + ". Check the message above.");
    job = null;
  });
}
function chosen(value) {
  return models.includes(value) ? value : models[0];
}
function blindQuotes(entry) {
  return Object.entries(entry?.outputs ?? {})
    .filter(([, o]) => o.published && o.quote)
    .sort(([a], [b]) =>
      createHash("sha256")
        .update(entry.id + a)
        .digest("hex")
        .localeCompare(
          createHash("sha256")
            .update(entry.id + b)
            .digest("hex"),
        ),
    )
    .map(([key, o], i) => ({
      key,
      label: "Candidate " + String.fromCharCode(65 + i),
      quote: o.quote,
      recommend: o.recommend,
      judgment: entry.quoteJudgments?.[key] ?? null,
    }));
}
const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== "127.0.0.1:" + port)
      return send(res, 403, { error: "Localhost only" });
    const url = new URL(req.url, origin),
      model = chosen(url.searchParams.get("model"));
    if (req.method === "GET" && url.pathname === "/")
      return send(res, 200, html, "text/html; charset=utf-8");
    const rows = await read(file, []),
      comparison = await read(resultsPath(model), null);
    const locked =
      !!comparison ||
      (await Promise.all(models.map((m) => read(resultsPath(m), null)))).some(
        Boolean,
      );
    if (req.method === "GET" && url.pathname === "/api/state") {
      let ready = false,
        blocker = "";
      try {
        selectGold(rows);
        ready = true;
      } catch (e) {
        blocker = e.message;
      }
      return send(res, 200, {
        job,
        log,
        models,
        model,
        ready,
        blocker,
        prepared: rows.filter(usable).length,
        judged: Math.min(50, rows.filter(validGold).length),
        total: sample.length,
        locked,
        comparison: comparison
          ? {
              count: comparison.results.reduce(
                (n, r) => n + Object.keys(r.outputs).length,
                0,
              ),
              metrics: summarizeBenchmark(comparison.results),
            }
          : null,
        rows: sample.map((s) => {
          const r = rows.find((x) => x.id === s.id),
            entry = comparison?.results.find((x) => x.id === s.id);
          return {
            id: s.id,
            video: s.video,
            critic: s.critic,
            slot: s.slot,
            usable: usable(r),
            judged: validGold(r),
            excluded: !!r?.expected?.excluded,
            quotes: blindQuotes(entry).filter((q) => !q.judgment).length,
          };
        }),
      });
    }
    if (req.method === "GET" && url.pathname === "/api/row") {
      const id = url.searchParams.get("id"),
        row = rows.find((r) => r.id === id);
      if (!row) return send(res, 404, { error: "Prepare sources first" });
      const entry = comparison?.results.find((x) => x.id === id);
      return send(res, 200, {
        ...row,
        usable: usable(row),
        quotes: blindQuotes(entry),
      });
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      return send(res, 403, {
        error: "Local benchmark actions must originate from this page",
      });
    if (job)
      return send(res, 409, {
        error: "Wait for the current action to finish.",
      });
    const data = await body(req);
    if (url.pathname === "/api/prepare") {
      if (locked)
        throw Error(
          "Source set is frozen after comparison. Archive results before preparing again.",
        );
      run("prepare", model);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === "/api/compare") {
      selectGold(rows);
      run("compare", model);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === "/api/judge") {
      // Freeze labels once ANY comparison has begun; preserve independent gold.
      if (locked)
        throw Error(
          "Gold judgments are frozen after comparison. Archive results before changing them.",
        );
      const row = rows.find((r) => r.id === data.id);
      if (!usable(row)) throw Error("Source unavailable; use a reserve case.");
      const note =
        typeof data.note === "string" ? data.note.trim().slice(0, 2000) : "";
      if (note.length < 5) throw Error("Add a short reason or source context.");
      const evidence =
        typeof data.evidence === "string"
          ? data.evidence.trim().slice(0, 500)
          : "";
      const expected =
        data.excluded === true
          ? { judged: false, excluded: true, note }
          : {
              judged: true,
              excluded: false,
              isReview: data.isReview,
              correctTitle: data.correctTitle,
              recommend: data.recommend,
              note,
              evidence,
            };
      if (!expected.excluded && !validGold({ ...row, expected }))
        throw Error(
          "Answer each question and enter evidence for a clear recommendation.",
        );
      row.expected = expected;
      await save(file, rows);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === "/api/quote") {
      const entry = comparison?.results.find((r) => r.id === data.id);
      if (
        !entry ||
        !entry.outputs[data.key]?.published ||
        !entry.outputs[data.key]?.quote ||
        !["accurate", "misleading", "unverifiable"].includes(data.judgment)
      )
        throw Error("Invalid quote judgment.");
      entry.quoteJudgments ??= {};
      entry.quoteJudgments[data.key] = data.judgment;
      await save(resultsPath(model), comparison);
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 400, { error: e.message || "Unable to complete action" });
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    "Reel Misfits benchmark workbench: " +
      origin +
      "\nNo API requests run until you choose Prepare or Compare. Private local files only.",
  ),
);
