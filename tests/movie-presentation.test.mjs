import test from "node:test";
import assert from "node:assert/strict";
import {
  standoutTake,
  stillCandidates,
} from "../lib/data/movie-presentation.ts";
import { displayQuote } from "../lib/data/review-integrity.ts";
import { headline, summarize, charts } from "../lib/data/home-rules.ts";
const take = (quote, handle, quality_status = "legacy") => ({
  quote: displayQuote(quote, true, 180),
  critic: { handle },
  youtube_video_id: "abcdefghijk",
  quality_status,
});
test("punchier actual excerpt wins without rewriting it; verified evidence takes priority", () => {
  const a = take(
    "This is a great example of a Hunger Games movie and really it’s just a great film.",
    "austin",
  );
  const b = take("This is my favorite Hunger Games movie.", "sean");
  const c = take(
    "I liked it. For me, it's the best Hunger Games since Catching Fire.",
    "jeremy",
  );
  assert.equal(standoutTake([a, c, b], true), b);
  assert.equal(
    standoutTake([b, { ...a, quality_status: "verified" }], true)?.critic
      .handle,
    "austin",
  );
  assert.equal(standoutTake([a, b], false), undefined);
  assert.equal(standoutTake([b], true, "sean"), undefined);
});
test("artwork: text-free high-resolution alternatives, deduplicated primary and no image case", () => {
  assert.deepEqual(
    stillCandidates("/default.jpg", [
      { file_path: "/small.jpg", width: 320, height: 180, vote_count: 100 },
      {
        file_path: "/text.jpg",
        width: 1920,
        height: 1080,
        iso_639_1: "en",
        vote_count: 100,
      },
      { file_path: "/other.jpg", width: 1920, height: 1080, vote_count: 2 },
      { file_path: "/default.jpg", width: 1920, height: 1080, vote_count: 1 },
      { file_path: "/good.jpg", width: 1920, height: 1080, vote_count: 9 },
    ]),
    ["/good.jpg", "/other.jpg", "/default.jpg"],
  );
  assert.deepEqual(stillCandidates(null), []);
  assert.deepEqual(stillCandidates("//external.jpg"), []);
});
test("Dune remains selectable as a lead at the new 60% boundary", () => {
  const now = Date.now(),
    title = "Dune: Part Three";
  const [film] = summarize(
    Array.from({ length: 20 }, (_, i) => ({
      movie_id: 1170608,
      title,
      backdrop: null,
      posted_at: new Date(now - 1000).toISOString(),
      recommend: i < 12,
    })),
    now,
  );
  assert.equal(film.pct, 60);
  assert.equal(film.count, 20);
  assert.equal(film.yes, 12);
  assert.equal(charts([film]).hero.id, 1170608);
  assert.equal(
    headline(film.title, film.pct, film.count),
    "Dune: Part Three breaks the comments section",
  );
});

test("known weak backdrops are excluded and text-free alternatives considered", async () => {
  const { preferredStills } = await import("../lib/data/movie-presentation.ts");
  const weak = "/9Wf1xwPOycnxvdVnpr6Di381Zf.jpg";
  const alt = {file_path:"/better.jpg",width:1920,height:1080,iso_639_1:null,vote_count:5};
  assert.deepEqual(preferredStills(1422011,weak,[{...alt,file_path:weak,vote_count:20},alt]),["/better.jpg"]);
  assert.deepEqual(preferredStills(1422011,weak,[]),[]);
});
