import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeCaptionBody,
  fetchTranscriptDetailed,
  parseWebVTT,
} from "../lib/reviews/source.ts";
import { tvScopeHint } from "../lib/reviews/tv-scope-hint.ts";
const vtt =
  "WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nI recommend this example film because it is a compelling, well acted story.";
const id = "abcdefghijk";
test("VTT and explicit VTT envelope are supported; arbitrary provider text is not evidence", () => {
  assert.equal(decodeCaptionBody(vtt).transcript, parseWebVTT(vtt));
  assert.equal(
    decodeCaptionBody(JSON.stringify({ data: { webvtt: vtt } })).format,
    "json_webvtt",
  );
  assert.equal(
    decodeCaptionBody(
      JSON.stringify({
        message: "Caption not found",
        transcript:
          "I recommend this example film because it is a compelling, well acted story.",
      }),
    ).reason,
    "caption_format_unrecognised",
  );
  assert.equal(
    decodeCaptionBody("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHi").reason,
    "caption_too_short",
  );
  assert.equal(
    decodeCaptionBody(
      "WEBVTT\n\n00:00:00.000 --> 00:00:10.000\n" + "abc ".repeat(26000),
    ).reason,
    "caption_too_long",
  );
});
test("transient provider failures retry once; hard auth/quota/not-found errors do not", async () => {
  let calls = 0;
  let result = await fetchTranscriptDetailed(id, "key", {
    fetch: async () =>
      ++calls === 1 ? new Response("", { status: 503 }) : new Response(vtt),
    pause: async () => {},
  });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 2);
  for (const [status, reason] of [
    [401, "caption_access_denied"],
    [403, "caption_access_denied"],
    [404, "caption_not_found"],
    [429, "caption_rate_limited"],
    [400, "caption_http_error"],
  ]) {
    calls = 0;
    result = await fetchTranscriptDetailed(id, "key", {
      fetch: async () => {
        calls++;
        return new Response("", { status });
      },
      pause: async () => {},
    });
    assert.equal(result.reason, reason);
    assert.equal(result.httpStatus, status);
    assert.equal(calls, 1);
  }
  calls = 0;
  result = await fetchTranscriptDetailed(id, "key", {
    fetch: async () => {
      calls++;
      throw Object.assign(new Error("network"), { name: "TimeoutError" });
    },
    pause: async () => {},
  });
  assert.equal(result.reason, "caption_timeout");
  assert.equal(calls, 2);
});
test("scope warning applies only to TV and is not a verdict", () => {
  assert.equal(
    tvScopeHint("Example Season 2 Episode 9 Review", true),
    "Episode scope mentioned",
  );
  assert.equal(
    tvScopeHint("Example Series Premiere", true),
    "Premiere mentioned",
  );
  assert.equal(
    tvScopeHint("Example S2E9 review", true),
    "Episode scope mentioned",
  );
  assert.equal(tvScopeHint("Star Wars Episode 1 review", false), null);
  assert.equal(tvScopeHint("Example season 2 review", true), null);
  assert.equal(
    tvScopeHint("Episode 1-8 complete season review", true),
    "Episode scope mentioned",
  );
});
