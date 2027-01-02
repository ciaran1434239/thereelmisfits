// Mac/local worker: uses the project's existing credentials, never stores or
// prints a machine token, and starts an isolated loopback-only Next process.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, mkdtempSync, cpSync, mkdirSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { runIngestion } from "./run-ingestion.mjs";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const requiredCredentials = [
  "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "YOUTUBE_API_KEY",
  "TMDB_API_KEY", "OPENAI_API_KEY", "RAPIDAPI_KEY",
];
export function localPreflight(env = process.env) {
  return requiredCredentials.filter(key => !env[key]?.trim());
}
export function localWorkerEnv(env, token, project = root) {
  return { ...env, REEL_INGESTION_ENABLED: "true", REEL_INGESTION_TOKEN: token,
    NEXT_DIST_DIR: ".next-ingestion-runner", NEXT_TELEMETRY_DISABLED: "1",
    REEL_CAPTION_CACHE_DIR: resolve(project, ".review-cache-private") };
}
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function loopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  return port;
}

// Copy only application files; no .env files, Git metadata or unrelated
// workspace files. Next may generate tsconfig/next-env files in this scratch
// project, never in the owner's ordinary working tree.
export function isolatedProject(project = root) {
  const temp = mkdtempSync(resolve(tmpdir(), "reel-ingestion-"));
  try {
    for (const name of ["app", "pages", "components", "lib", "data", "public", "sanity",
      "middleware.ts", "next.config.js", "next-env.d.ts", "package.json",
      "tsconfig.json", "postcss.config.js", "tailwind.config.ts", "sanity.config.ts"]) {
      const source = resolve(project, name);
      if (existsSync(source)) cpSync(source, resolve(temp, name), { recursive: true });
    }
    symlinkSync(resolve(project, "node_modules"), resolve(temp, "node_modules"), "dir");
    const cache = resolve(project, ".review-cache-private");
    mkdirSync(cache, { recursive: true, mode: 0o700 });
    // Pass the real project cache directory in localWorkerEnv instead of a
    // symlink, which the private-cache reader deliberately rejects.
    return temp;
  } catch (e) { rmSync(temp, { recursive: true, force: true }); throw e; }
}

async function main() {
  const mode = process.argv[2] ?? "--preflight";
  if (!["--preflight", "--run"].includes(mode)) throw Error("Use --preflight or --run.");
  const missing = localPreflight();
  const next = resolve(root, "node_modules/next/dist/bin/next");
  if (missing.length) {
    console.error("Missing local environment settings: " + missing.join(", "));
    return false;
  }
  if (!existsSync(next)) {
    console.error("Next.js dependencies unavailable. Install project dependencies first.");
    return false;
  }
  if (mode === "--preflight") {
    console.log("Local credentials and dependencies present. No provider requests made.");
    return true;
  }
  const token = randomBytes(32).toString("hex");
  const port = await loopbackPort();
  const origin = "http://127.0.0.1:" + port;
  // Never reuse a possibly public dev process. The independent distDir also
  // avoids overwriting the normal dev build. Discard arbitrary server output.
  const workspace = isolatedProject();
  const worker = spawn(process.execPath, [next, "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: workspace, env: localWorkerEnv(process.env, token), stdio: "ignore",
    detached: process.platform !== "win32",
  });
  let exited = false;
  worker.once("error", () => { exited = true; });
  worker.once("exit", () => { exited = true; });
  function stop() {
    if (!worker.pid) return;
    try {
      if (process.platform !== "win32") process.kill(-worker.pid, "SIGTERM");
      else worker.kill("SIGTERM");
    } catch {}
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
    stop();
    process.exitCode = 1;
  });
  try {
    let ready = false;
    const deadline = Date.now() + 120_000;
    while (!exited && Date.now() < deadline) {
      // GET cannot claim a run or make provider calls (POST only).
      try {
        const response = await fetch(origin + "/api/ingestion/run", {
          redirect: "error", signal: AbortSignal.timeout(10_000),
        });
        if (response.status === 405 && !exited) { ready = true; break; }
      } catch {}
      await delay(500);
    }
    if (!ready) {
      console.error("Local worker could not start. No automatic provider calls made.");
      return false;
    }
    return await runIngestion({ origin, token });
  } finally {
    stop();
    for (let i=0; i<20 && !exited; i++) await delay(100);
    if (!exited && worker.pid) {
      try { process.kill(process.platform === "win32" ? worker.pid : -worker.pid, "SIGKILL"); } catch {}
    }
    rmSync(workspace, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(ok => { if (!ok) process.exitCode = 1; })
    .catch(() => { console.error("Local automation could not be started or confirmed."); process.exitCode = 1; });
}
