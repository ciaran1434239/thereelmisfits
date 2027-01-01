// Run from a trusted scheduler or locally against your own server. The only
// credential this client needs is the narrowly scoped automation token.
import { pathToFileURL } from "node:url";
export function ingestionEndpoint(value) {
  const u = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (
    (u.protocol !== "https:" && !(loopback && u.protocol === "http:")) ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash
  )
    throw Error(
      "Set REEL_INGESTION_ORIGIN to an HTTPS origin (HTTP localhost allowed).",
    );
  return new URL("/api/ingestion/run", u);
}
export async function runIngestion({
  origin,
  token,
  fetcher = fetch,
  log = console.log,
}) {
  if (typeof token !== "string" || token.length < 32)
    throw Error(
      "Set the separate REEL_INGESTION_TOKEN (at least 32 characters).",
    );
  const url = ingestionEndpoint(origin);
  for (const stage of ["intake", "verify"]) {
    let result;
    try {
      const r = await fetcher(url, {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ stage }),
        signal: AbortSignal.timeout(330_000),
      });
      result = await r.json();
      // Never print server error bodies or arbitrary response content.
      const good =
        r.ok &&
        result?.success === true &&
        result.stage === stage &&
        (result.status === "completed" ||
          (result.status === "skipped" &&
            result.reason === "window_already_used" &&
            result.previousStatus === "completed"));
      log(JSON.stringify({ stage, status: good ? result.status : "stopped" }));
      if (!good) return false;
    } catch {
      log(JSON.stringify({ stage, status: "unconfirmed" }));
      return false;
    }
  }
  return true;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (
      !(await runIngestion({
        origin: process.env.REEL_INGESTION_ORIGIN,
        token: process.env.REEL_INGESTION_TOKEN,
      }))
    )
      process.exitCode = 1;
  } catch {
    console.error("Automation configuration invalid. No requests sent.");
    process.exitCode = 1;
  }
}
