import test from "node:test";
import assert from "node:assert/strict";
import { selectDiverseReviews } from "../lib/data/latest-review-rules.ts";
test("latest grid selects different creators and films without padding", () => {
  const rows = [
    {creatorId:"a",movieId:1}, {creatorId:"a",movieId:2},
    {creatorId:"b",movieId:1}, {creatorId:"b",movieId:3},
    {creatorId:"c",movieId:4}, {creatorId:"",movieId:5},
  ];
  assert.deepEqual(selectDiverseReviews(rows,6),[rows[0],rows[3],rows[4]]);
});
