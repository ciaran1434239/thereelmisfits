import test from "node:test";
import assert from "node:assert/strict";
import { filmIntakePriority, orderFilmIntakeCandidates, orderIntakeCandidates } from "../lib/reviews/discovery.ts";

const sample = [
  ["Harry Potter Series Review (EP 1-2)", "background"],
  ["The Day - Season 1 Episode 3 Recap & Review", "background"],
  ["The Åre Murders - Season 2 (2026) Netflix Review", "background"],
  ["Top 10 Worst Movies of 2026", "background"],
  ["Dexter Resurrection Season 2 REVIEW (SPOILER)", "background"],
  ["2026 Box Office - Avengers Doomsday 2nd Weekend Drop", "background"],
  ["Werwulf Movie Review", "film"],
  ["Pendulum (2026) Movie Review", "film"],
  ["Dune: Part Two - Review", "review"],
  ["Jumanji: Open World – Game Over For This Franchise", "other"],
  ["Season of the Witch (2011) Movie Review", "film"],
  ["They Live Movie Review", "film"],
  ["The Last Picture Show Review", "review"],
  ["Movie Review - 12 Angry Men", "film"],
];
test("film-specific scheduling distinguishes explicit film, TV, roundup and ambiguous headlines without judging verdict", () => {
  for (const [title, expected] of sample)
    assert.equal(filmIntakePriority({ id: "fixture", title }), expected, title);
  assert.equal(filmIntakePriority({id:"fixture",title:sample[0][0],due:true}),"due");
});
test("six-slot scheduled budget reserves retry, generic and unmarked slots and prioritises explicit film reviews", () => {
  const work = [
    {creator:"A",uploads:[
      {id:"episode",title:sample[0][0]},
      {id:"film-a",title:sample[6][0]},
      {id:"film-a2",title:sample[7][0]},
      {id:"other-a",title:sample[9][0]},
      {id:"generic-a",title:sample[8][0]},
    ]},
    {creator:"B",uploads:[
      {id:"rank",title:sample[3][0]},
      {id:"film-b",title:sample[10][0]},
      {id:"due-b",title:"Retry",due:true},
      {id:"generic-b",title:"Another review"},
    ]}
  ];
  const list = [...orderFilmIntakeCandidates(work)];
  assert.deepEqual(list.slice(0,6).map(x=>x.upload.id),
    ["due-b","film-a","film-b","generic-a","film-a2","other-a"]);
  assert.equal(list.length,9);
  assert.deepEqual(new Set(list.map(x=>x.upload.id)),new Set(work.flatMap(x=>x.uploads.map(y=>y.id))));
  assert.ok([...orderIntakeCandidates(work)].some(x=>x.upload.id==="episode"));
});
test("when only generic and background titles exist, schedule still drains all candidates", () => {
  const work=[{creator:"A",uploads:[{id:"a",title:"Series review"},{id:"b",title:"Thoughts on a film"},{id:"c",title:"Another review"}]}];
  assert.deepEqual([...orderFilmIntakeCandidates(work)].map(x=>x.upload.id),["c","b","a"]);
});
