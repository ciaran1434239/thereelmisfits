import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeSearch,
  titleRank,
  resultHref,
  searchQuery,
} from "../lib/search/ranking.ts";
const result = (
  id,
  title,
  type = "movie",
  year = null,
  hasReviews = false,
) => ({ id, title, type, year, poster_path: null, hasReviews });
test("exact match beats reviewed partial matches", () =>
  assert.equal(
    mergeSearch(
      [result(1, "It"), result(2, "It Ends", "movie", null, true)],
      [],
      "it",
    )[0].id,
    1,
  ));
test("movie and TV with same ID remain distinct; duplicate film merges actual reviews", () => {
  const rows = mergeSearch(
    [
      result(1, "Harry Potter", "movie", "2001"),
      result(1, "Harry Potter", "tv", "2026"),
    ],
    [result(1, "Harry Potter", "movie", null, true)],
    "harry potter",
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].hasReviews, true);
  assert.equal(resultHref(rows[1]), "/show/1");
});
test("punctuation, year and accents, not midword", () => {
  assert.equal(titleRank("Dune: Part Three", "dune part three"), 4);
  assert.equal(titleRank("Amélie", "amelie"), 4);
  assert.equal(titleRank("Harry Potter", "harry potter 2001", "2001"), 4);
  assert.equal(titleRank("Split Rock", "lit"), 0);
  assert.equal(searchQuery("  it   ends  "), "it ends");
});
test("local results survive absent remote, invalid IDs excluded", () =>
  assert.equal(
    mergeSearch(
      [],
      [result(3, "Split Rock"), result(-4, "Split Rock")],
      "split",
    ).length,
    1,
  ));
