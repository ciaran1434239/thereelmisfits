import assert from "node:assert/strict";
import test from "node:test";
import {
  prepareChannelBatch,
  remainingChannels,
  runChannelBatch,
} from "../lib/reviews/channel-batch.ts";

test("bulk list accepts one-per-line and comma-separated input, skips canonical duplicates and rejects non-channel addresses", () => {
  const id = "UC" + "a".repeat(22),
    distinct = "UC" + "A".repeat(22);
  const rows = prepareChannelBatch(
    "\n@Creator, https://www.youtube.com/@creator/videos\r\n" +
      id +
      "\nhttps://youtube.com/channel/" +
      id +
      "\n" +
      distinct +
      "\nhttps://youtube.com/watch?v=abc\n",
  );
  assert.deepEqual(
    rows.map((r) => r.status),
    ["pending", "duplicate", "pending", "duplicate", "pending", "invalid"],
  );
  assert.equal(remainingChannels(rows), 3);
  assert.throws(
    () =>
      prepareChannelBatch(
        Array.from({ length: 101 }, (_, i) => "@reviewer" + i).join("\n"),
      ),
    /at most 100/,
  );
});
test("batch processes sequentially, continues permanent row errors, skips invalid and exact duplicate input", async () => {
  const initial = prepareChannelBatch(
    "@one\n@ONE\nhttps://youtu.be/abc\n@two\n@three\n@four",
  );
  let active = 0,
    peak = 0,
    calls = [],
    updates = 0;
  const result = await runChannelBatch(
    initial,
    async (input) => {
      active++;
      peak = Math.max(active, peak);
      calls.push(input);
      await Promise.resolve();
      active--;
      if (input === "@two")
        return { status: 404, body: { error: "Not found" } };
      return {
        status: 200,
        body: { success: true, existing: input === "@three", name: input },
      };
    },
    () => false,
    () => updates++,
  );
  assert.equal(peak, 1);
  assert.equal(updates, 4);
  assert.deepEqual(calls, ["@one", "@two", "@three", "@four"]);
  assert.deepEqual(
    result.rows.map((r) => r.status),
    ["added", "duplicate", "invalid", "rejected", "existing", "added"],
  );
  assert.equal(result.paused, false);
  assert.equal(initial[0].status, "pending");
});
test("provider, security and ambiguous errors pause immediately; resume starts on the uncertain row", async () => {
  for (const status of [401, 403, 429, 500, 503, 200]) {
    const initial = prepareChannelBatch("@one\n@two\n@three");
    let calls = [];
    const first = await runChannelBatch(
      initial,
      async (input) => {
        calls.push(input);
        return input === "@one"
          ? {
              status: 200,
              body: { success: true, existing: false, name: "One" },
            }
          : { status, body: null };
      },
      () => false,
      () => {},
    );
    assert.equal(first.paused, true);
    assert.deepEqual(calls, ["@one", "@two"]);
    assert.deepEqual(
      first.rows.map((r) => r.status),
      ["added", "retry", "pending"],
    );
    calls = [];
    const resumed = await runChannelBatch(
      first.rows,
      async (input) => {
        calls.push(input);
        return {
          status: 200,
          body: { success: true, existing: true, name: input },
        };
      },
      () => false,
      () => {},
    );
    assert.deepEqual(calls, ["@two", "@three"]);
    assert.equal(resumed.paused, false);
  }
});
test("stop completes current request, preserves remaining work and avoids further calls", async () => {
  let stop = false,
    calls = [];
  const first = await runChannelBatch(
    prepareChannelBatch("@one\n@two"),
    async (input) => {
      calls.push(input);
      stop = true;
      return {
        status: 200,
        body: { success: true, existing: false, name: input },
      };
    },
    () => stop,
    () => {},
  );
  assert.equal(first.paused, true);
  assert.deepEqual(calls, ["@one"]);
  assert.equal(remainingChannels(first.rows), 1);
});
test("connection interruption leaves a retryable row instead of claiming success", async () => {
  const first = await runChannelBatch(
    prepareChannelBatch("@one\n@two"),
    async () => {
      throw Error("transport");
    },
    () => false,
    () => {},
  );
  assert.equal(first.paused, true);
  assert.deepEqual(
    first.rows.map((r) => r.status),
    ["retry", "pending"],
  );
});
