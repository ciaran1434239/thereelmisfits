import test from "node:test";
import assert from "node:assert/strict";
import { responsiveArtwork } from "../lib/data/responsive-artwork.ts";
const cdn = "https://image.tmdb.org/t/p/";
test("backdrops offer small and medium sizes without exceeding original", () => {
  assert.equal(responsiveArtwork(cdn+"w780/film.jpg"), cdn+"w300/film.jpg 300w, "+cdn+"w780/film.jpg 780w");
  assert.match(responsiveArtwork(cdn+"w1280/hero.webp"), /w1280\/hero.webp 1280w$/);
});
test("poster fallback uses poster widths rather than backdrop widths", () => {
  assert.equal(responsiveArtwork(cdn+"w500/poster.png"), cdn+"w185/poster.png 185w, "+cdn+"w342/poster.png 342w, "+cdn+"w500/poster.png 500w");
});
test("custom and malformed URLs retain the original source", () => {
  for (const src of ["/brand/example.webp", "https://other.example/t/p/w780/a.jpg", cdn+"w780/a.jpg?x=1", cdn+"w780//a.jpg", cdn+"original/a.jpg"]) assert.equal(responsiveArtwork(src), undefined);
});
