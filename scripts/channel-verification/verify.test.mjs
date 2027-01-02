import test from "node:test";
import assert from "node:assert/strict";
import { verifyShortlist, shortlist } from "./verify.mjs";
import { ChannelLookupError } from "../../lib/reviews/youtube-channel.ts";
test("missing key makes no requests", async () => {
  const r = await verifyShortlist("", () => { throw Error("must not call"); });
  assert.equal(r.error, "missing_youtube_configuration");
  assert.equal(r.rows.length, 0);
});
test("one provider lookup per shortlisted ID; missing channels skipped, no retries", async () => {
  let calls = 0;
  const r = await verifyShortlist("fixture", async id => {
    if (++calls === 2) throw new ChannelLookupError(404, "not found");
    return { youtube_channel_id: id };
  });
  assert.equal(calls, shortlist.length);
  assert.equal(r.rows.filter(x => x.status === "confirmed").length, shortlist.length - 1);
});
test("provider failure stops immediately", async () => {
  let calls = 0;
  const r = await verifyShortlist("fixture", async id => {
    calls++;
    throw new ChannelLookupError(503, "temporary failure");
  });
  assert.equal(calls, 1);
  assert.equal(r.error, "provider_stopped");
  assert.equal(r.rows[0].status, "provider_stopped");
});
