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

test("recovery fallback uses native English caption segments only after a recoverable failure", async () => {
  const { fetchRecoveryTranscript, decodeSupadataCaption } =
    await import("../lib/reviews/source.ts");
  const segments = {
    lang: "en",
    availableLangs: ["en"],
    content: [
      {
        text: "This is a fictional example review for a test.",
        offset: 0,
        duration: 3000,
        lang: "en",
      },
      {
        text: "I absolutely recommend the example film.",
        offset: 3000,
        duration: 2000,
        lang: "en",
      },
    ],
  };
  const calls = [];
  const r = await fetchRecoveryTranscript(
    id,
    "rapid-secret",
    "fallback-secret",
    {
      fetch: async (url, opts) => {
        const u = new URL(url);
        calls.push(u.hostname);
        if (u.hostname.endsWith("rapidapi.com")) {
          assert.equal(opts.headers["x-rapidapi-key"], "rapid-secret");
          assert.equal(opts.headers["x-api-key"], undefined);
          throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
        }
        assert.equal(u.hostname, "api.supadata.ai");
        assert.equal(
          u.searchParams.get("url"),
          "https://www.youtube.com/watch?v=" + id,
        );
        assert.equal(u.searchParams.get("mode"), "native");
        assert.equal(u.searchParams.get("lang"), "en");
        assert.equal(u.searchParams.get("text"), "false");
        assert.equal(opts.headers["x-api-key"], "fallback-secret");
        assert.equal(opts.headers["x-rapidapi-key"], undefined);
        assert.equal(opts.redirect, "error");
        return Response.json(segments);
      },
      pause: async () => {},
    },
  );
  assert.equal(calls.length, 3);
  assert.equal(r.ok, true);
  assert.equal(r.format, "supadata_segments");
  assert.equal(r.attempts, 3);
  assert.deepEqual(r.captionChecks, [
    { provider: "rapidapi", attempts: 2, outcome: "caption_timeout" },
    { provider: "supadata", attempts: 1, outcome: "ok" },
  ]);
  assert.equal(r.transcript, segments.content.map((x) => x.text).join(" "));
  for (const [body, reason] of [
    [{ ...segments, lang: "es" }, "caption_language_unavailable"],
    [
      { ...segments, content: "provider said something" },
      "caption_format_unrecognised",
    ],
    [
      { ...segments, content: segments.content.toReversed() },
      "caption_format_unrecognised",
    ],
    [
      { ...segments, content: [{ ...segments.content[0], text: "hi" }] },
      "caption_too_short",
    ],
    [
      {
        ...segments,
        content: [{ ...segments.content[0], text: "abc ".repeat(26000) }],
      },
      "caption_too_long",
    ],
  ])
    assert.equal(decodeSupadataCaption(JSON.stringify(body)).reason, reason);
});
test("native fallback remains opt-in, never hides primary auth/quota, and rejects unavailable or async response", async () => {
  const { fetchRecoveryTranscript } = await import("../lib/reviews/source.ts");
  for (const [primary, fallbackKey, expectedCalls, reason] of [
    [403, "configured", 1, "caption_access_denied"],
    [429, "configured", 1, "caption_rate_limited"],
    [404, undefined, 1, "caption_not_found"],
    [200, "configured", 1, null],
  ]) {
    let calls = 0;
    const result = await fetchRecoveryTranscript(id, "rapid", fallbackKey, {
      fetch: async () => {
        calls++;
        return new Response(primary === 200 ? vtt : "", { status: primary });
      },
      pause: async () => {},
    });
    assert.equal(calls, expectedCalls);
    assert.equal(result.ok ? null : result.reason, reason);
  }
  for (const [status, reason] of [
    [206, "caption_not_found"],
    [202, "caption_http_error"],
    [402, "caption_rate_limited"],
  ]) {
    let calls = 0;
    const result = await fetchRecoveryTranscript(id, "rapid", "fallback", {
      fetch: async () =>
        ++calls === 1
          ? new Response("", { status: 404 })
          : new Response("{}", { status }),
      pause: async () => {},
    });
    assert.equal(result.reason, reason);
    assert.equal(calls, 2);
    assert.equal(result.captionChecks.length, 2);
  }
});
test("caption streaming response is rejected at the byte limit even without content-length", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1_100_000));
    },
    cancel() {
      cancelled = true;
    },
  });
  const result = await fetchTranscriptDetailed(id, "key", {
    fetch: async () => new Response(stream),
    pause: async () => {},
  });
  assert.equal(result.reason, "caption_payload_too_large");
  assert.equal(cancelled, true);
});

test("scheduled verification switches to native fallback after one transient primary failure", async () => {
  const {fetchScheduledTranscript} = await import("../lib/reviews/source.ts");
  const checks=[];
  const result=await fetchScheduledTranscript(id,"fixture","native-fixture",{
    fetch:async url=>{
      checks.push(new URL(url).hostname);
      if(checks.length===1) throw Object.assign(new Error("timeout"),{name:"TimeoutError"});
      return Response.json({lang:"en",content:[{lang:"en",text:"I recommend this example film because it is a compelling, well acted story.",offset:0,duration:1000}]});
    },
    pause:async()=>{throw Error("no scheduled repeat pause")},
  });
  assert.equal(result.ok,true);
  assert.equal(result.attempts,2);
  assert.deepEqual(result.captionChecks.map(x=>[x.provider,x.outcome,x.attempts]),[
    ["rapidapi","caption_timeout",1],["supadata","ok",1],
  ]);
  assert.equal(checks.length,2);
});
test("scheduled primary retries are retained without a fallback key, hard blocks never switch providers",async()=>{
  const {fetchScheduledTranscript}=await import("../lib/reviews/source.ts");
  let calls=0;
  const result=await fetchScheduledTranscript(id,"fixture",undefined,{
    fetch:async()=>++calls===1?new Response("",{status:503}):new Response(vtt),
    pause:async()=>{},
  });
  assert.equal(result.ok,true);
  assert.equal(calls,2);
  for(const status of [403,429]){
    calls=0;
    const blocked=await fetchScheduledTranscript(id,"fixture","fallback",{
      fetch:async()=>{calls++;return new Response("",{status})},pause:async()=>{},
    });
    assert.equal(blocked.ok,false);
    assert.equal(calls,1);
  }
});

test("a documented fallback video restriction never becomes a provider-wide block", async () => {
  const { fetchScheduledTranscript } = await import("../lib/reviews/source.ts");
  const { retryOutcome, providerBlocked } = await import("../lib/reviews/ingestion-policy.ts");
  for (const [status, body, reason, blocked] of [
    [403, { error: "forbidden" }, "caption_source_restricted", false],
    [403, { error: "unauthorized" }, "caption_access_denied", true],
    [403, "not json", "caption_access_denied", true],
    [401, { error: "forbidden" }, "caption_access_denied", true],
    [429, { error: "forbidden" }, "caption_rate_limited", true],
    [206, { error: "transcript-unavailable" }, "caption_no_native_track", false],
    [206, {}, "caption_not_found", false],
  ]) {
    let requests = 0;
    const r = await fetchScheduledTranscript(id, "primary", "fallback", {
      fetch: async () => ++requests === 1
        ? new Response("", { status: 404 })
        : typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status }),
      pause: async () => { throw Error("no retries"); },
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, reason);
    assert.equal(requests, 2);
    assert.equal(providerBlocked(r.reason), blocked);
    assert.equal(r.captionChecks.at(-1).outcome, reason);
    assert.ok(!("transcript" in r));
  }
  const now = Date.UTC(2027, 0, 2);
  assert.equal(retryOutcome("caption_source_restricted", 1, now).status, "attention");
  assert.equal(retryOutcome("caption_no_native_track", 1, now).nextAttemptAt, new Date(now + 24*3600000).toISOString());
  assert.equal(retryOutcome("caption_no_native_track", 2, now).nextAttemptAt, new Date(now + 72*3600000).toISOString());
  assert.equal(retryOutcome("caption_no_native_track", 3, now).status, "attention");
});
