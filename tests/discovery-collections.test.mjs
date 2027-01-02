import test from "node:test";
import assert from "node:assert/strict";
import {
  COLLECTIONS,
  collectionHref,
  collectionPage,
  collectionSlice,
  isCollection,
} from "../lib/data/discovery-collections.ts";
import { resolveRegion } from "../lib/data/availability-rules.ts";
import { usesMisfitsShell } from "../lib/data/public-shell.ts";
test("collection links have a real light-shell route, explicit region and stable page", () => {
  for (const key of Object.keys(COLLECTIONS)) {
    assert(isCollection(key));
    assert(usesMisfitsShell(collectionHref(key).split("?")[0]));
    assert.equal(
      collectionHref(key, "IE", 2),
      "/discover/" + key + "?region=IE&page=2",
    );
  }
  assert(!isCollection("constructor"));
  assert(!isCollection("not-a-collection"));
});
test("bounded pages and independent full collection pagination", () => {
  assert.equal(collectionPage("501"), 500);
  assert.equal(collectionPage("0"), 1);
  assert.equal(collectionPage("1e2"), 1);
  assert.equal(collectionPage(["1", "2"]), 1);
  const rows = Array.from({ length: 49 }, (_, i) => i);
  assert.deepEqual(collectionSlice(rows, 1), {
    items: rows.slice(0, 24),
    hasNext: true,
  });
  assert.deepEqual(collectionSlice(rows, 3), { items: [48], hasNext: false });
  assert.deepEqual(collectionSlice(rows, 4), { items: [], hasNext: false });
});
test("country precedence: explicit link, saved choice, infrastructure detection, default", () => {
  assert.equal(resolveRegion("IE", "US", "GB"), "IE");
  assert.equal(resolveRegion(undefined, "US", "IE"), "IE");
  assert.equal(resolveRegion("XX", "US", "XX"), "US");
  assert.equal(resolveRegion(undefined, undefined, undefined), "GB");
});
