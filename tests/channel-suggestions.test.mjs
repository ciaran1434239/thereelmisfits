import assert from "node:assert/strict";
import test from "node:test";
import {
  appendChannelSuggestions,
  availableChannelSuggestions,
  channelSuggestionGroups,
  channelSuggestionUrl,
} from "../lib/reviews/channel-suggestions.ts";
import { prepareChannelBatch, MAX_CHANNEL_BATCH } from "../lib/reviews/channel-batch.ts";

const all = channelSuggestionGroups.flatMap((g) => g.channels);
test("curated groups are unique, valid and fit in a single batch", () => {
  assert.equal(channelSuggestionGroups.length, 3);
  assert.ok(all.length >= 40 && all.length <= MAX_CHANNEL_BATCH);
  assert.equal(new Set(all.map(([name]) => name.toLowerCase())).size, all.length);
  assert.equal(new Set(all.map(([, id]) => id)).size, all.length);
  assert.ok(all.every(([name, id, focus]) =>
    name.trim() && focus.trim() && /^UC[A-Za-z0-9_-]{22}$/.test(id)));
  assert.ok(all.every(([name]) => !/stuckmann/i.test(name)));
  const rows = prepareChannelBatch(appendChannelSuggestions("", all.map(([, id]) => id)));
  assert.equal(rows.length, all.length);
  assert.ok(rows.every((row) => row.status === "pending"));
});
test("registered channels are not suggested again, including across groups", () => {
  const ids = channelSuggestionGroups.map((g) => g.channels[0][1]);
  const remaining = availableChannelSuggestions(ids).flatMap((g) => g.channels);
  assert.equal(remaining.length, all.length - ids.length);
  assert.ok(remaining.every(([, id]) => !ids.includes(id)));
});
test("append preserves manual entries and skips IDs already present", () => {
  const [a, b, c] = all.map(([, id]) => id);
  const text = `@manual, ${a}\n${channelSuggestionUrl(b)}/videos`;
  const result = appendChannelSuggestions(text, [a, b, c, c]);
  assert.equal(result, text + "\n" + channelSuggestionUrl(c));
  assert.equal(appendChannelSuggestions(result, [a, b, c]), result);
});
test("append does not discard an oversized manually entered list", () => {
  const text = Array.from({length: MAX_CHANNEL_BATCH}, (_, i) => "@channel" + i).join("\n");
  assert.throws(() => appendChannelSuggestions(text, [all[0][1]]), /exceed 100/);
});
