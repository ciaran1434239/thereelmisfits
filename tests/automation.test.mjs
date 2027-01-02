import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizedAutomation,
  automationStage,
  automationParams,
  automationSummary,
  AUTOMATION_INTAKE_LIMIT,
  AUTOMATION_VERIFY_LIMIT,
} from "../lib/reviews/automation.ts";
import { ingestionEndpoint, runIngestion } from "../scripts/run-ingestion.mjs";
const token = "fixture-not-a-real-secret-".repeat(2);
test("machine credential explicitly enabled and exact, never a query parameter or weak secret", () => {
  assert.equal(authorizedAutomation("true", token, "Bearer " + token), true);
  for (const [enabled, key, auth] of [
    [undefined, token, "Bearer " + token],
    ["false", token, "Bearer " + token],
    ["true", "short", "Bearer short"],
    ["true", token, null],
    ["true", token, "Bearer wrong"],
    ["true", token, token],
  ])
    assert.equal(authorizedAutomation(enabled, key, auth), false);
});
test("automation stages accept no overrides and have fixed conservative budgets", () => {
  assert.equal(automationStage({ stage: "intake" }), "intake");
  assert.equal(automationStage({ stage: "verify" }), "verify");
  for (const bad of [
    { stage: "audit" },
    { stage: "verify", force: true },
    { stage: "intake", limit: 100 },
    { stage: "verify", id: "x" },
    null,
    [],
  ])
    assert.equal(automationStage(bad), null);
  assert.deepEqual(Object.fromEntries(automationParams("intake")), {
    automation: "1",
    since: "168",
    pages: "2",
  });
  assert.equal(automationParams("verify").get("limit"), "3");
  assert.equal(AUTOMATION_INTAKE_LIMIT, 6);
  assert.equal(AUTOMATION_VERIFY_LIMIT, 3);
});
test("logs only bounded metrics and machine reasons, never captions or raw provider errors", () => {
  const r = automationSummary(
    "intake",
    {
      success: true,
      added: 2,
      attempted: 6,
      needsReview: 1,
      issues: [{ title: "private caption" }],
      discovery: { unvisitedSources: 4, channelsIncomplete: 2 },
      budgetReached: true,
    },
    true,
  );
  assert.equal(r.status, "completed");
  assert.equal(r.summary.queued, 2);
  assert.equal(r.summary.unvisited, 4);
  assert.equal(r.summary.budgetReached, true);
  assert.ok(!JSON.stringify(r).includes("private"));
  assert.equal(
    automationSummary(
      "verify",
      { success: true, stoppedReason: "caption_rate_limited" },
      true,
    ).status,
    "stopped",
  );
  assert.equal(
    automationSummary(
      "verify",
      { success: false, error: "private provider response" },
      false,
    ).summary.reason,
    "stage_failed",
  );
  assert.equal(
    automationSummary("intake", { success: true, timedOut: true }, true).status,
    "stopped",
  );
});
test("runner only targets configured HTTPS origin or loopback, refuses redirects, no secrets in logs", async () => {
  assert.equal(
    ingestionEndpoint("https://example.test").href,
    "https://example.test/api/ingestion/run",
  );
  assert.equal(
    ingestionEndpoint("http://127.0.0.1:3000").pathname,
    "/api/ingestion/run",
  );
  for (const u of [
    "http://example.test",
    "https://user:pass@example.test",
    "https://example.test/other",
    "https://example.test/?token=secret",
  ])
    assert.throws(() => ingestionEndpoint(u));
  const calls = [],
    logs = [];
  const fetcher = async (url, init) => {
    calls.push(JSON.parse(init.body).stage);
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.Authorization, "Bearer " + token);
    return {
      ok: true,
      json: async () => ({
        success: true,
        stage: calls.at(-1),
        status: "completed",
        raw: token,
      }),
    };
  };
  assert.equal(
    await runIngestion({
      origin: "https://example.test",
      token,
      fetcher,
      log: (x) => logs.push(x),
    }),
    true,
  );
  assert.deepEqual(calls, ["intake", "verify"]);
  assert.ok(!logs.join("").includes(token));
});
test("runner stops after failure or unclear transport, does not retry blindly", async () => {
  let calls = 0;
  const partial = async () => {
    calls++;
    return {
      ok: true,
      json: async () => ({
        success: false,
        stage: "intake",
        status: "stopped",
      }),
    };
  };
  assert.equal(
    await runIngestion({
      origin: "https://example.test",
      token,
      fetcher: partial,
      log: () => {},
    }),
    false,
  );
  assert.equal(calls, 1);
  calls = 0;
  assert.equal(
    await runIngestion({
      origin: "https://example.test",
      token,
      fetcher: async () => {
        calls++;
        throw Error(token);
      },
      log: () => {},
    }),
    false,
  );
  assert.equal(calls, 1);
});

test("all-channel discovery failure stops; concurrent claimed window is not followed by another stage", async () => {
  assert.equal(
    automationSummary(
      "intake",
      { success: true, channelFailures: 3, discovery: { channelsRead: 0 } },
      true,
    ).summary.reason,
    "discovery_unavailable",
  );
  let called = 0;
  const fetcher = async () => {
    called++;
    return {
      ok: true,
      json: async () => ({
        success: true,
        stage: "intake",
        status: "skipped",
        reason: "run_in_progress",
      }),
    };
  };
  assert.equal(
    await runIngestion({
      origin: "https://example.test",
      token,
      fetcher,
      log: () => {},
    }),
    false,
  );
  assert.equal(called, 1);
});

test("only a confirmed completed replay unlocks the following stage", async () => {
  for (const previousStatus of ["failed", "stopped", "running", undefined, "completed"]) {
    const calls = [];
    const result = await runIngestion({
      origin: "https://example.test", token, log: () => {},
      fetcher: async (_url, init) => {
        const {stage} = JSON.parse(init.body);
        calls.push(stage);
        return {ok: true, json: async () => stage === "intake" ?
          {success: true, stage, status: "skipped", reason: "window_already_used", previousStatus} :
          {success: true, stage, status: "completed"}};
      }
    });
    assert.equal(result, previousStatus === "completed");
    assert.deepEqual(calls, previousStatus === "completed" ? ["intake","verify"] : ["intake"]);
  }
});

test("records only numeric intake selection counts, not source information", () => {
  const r = automationSummary("intake", {
    success: true, queuedDiscoverySources: 42,
    selectedPriorities: { film: 3, review: 1, other: 1, due: 1, background: "private title", extra: "private data" },
  }, true);
  assert.deepEqual(r.summary.selectedPriorities, { due: 1, film: 3, review: 1, other: 1, background: 0 });
  assert.ok(!JSON.stringify(r).includes("private"));
});
