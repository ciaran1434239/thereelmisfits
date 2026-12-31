import test from "node:test";
import assert from "node:assert/strict";
import { directoryQuery, directoryPage, movieDirectoryScore, tvDirectoryScore } from "../lib/data/review-directory.ts";
const entries = Array.from({length: 80}, (_, i) => ({
  id: i+1, type: i%2 ? "movie" : "tv", title: "Title " + String(i+1).padStart(2,"0"),
  poster_path: null, date:null, latest:i, count:5+i, pct:i%2 ? 80 : null
}));
test("directory pages the full sorted result, with stable boundaries", () => {
  const first = directoryPage(entries, directoryQuery({sort:"alpha"}));
  const second = directoryPage(entries, directoryQuery({sort:"alpha", page:"2"}));
  assert.equal(first.total,80);
  assert.equal(first.entries.length,36);
  assert.equal(second.entries[0].id,37);
  assert.equal(directoryPage(entries, directoryQuery({page:"999"})).page,3);
  assert.equal(new Set([...first.entries,...second.entries].map(e=>e.id)).size,72);
});
test("filters and sorts before paginating; pending scores follow real scores", () => {
  const result = directoryPage(entries, directoryQuery({type:"movie",sort:"score"}));
  assert.equal(result.total,40);
  assert.equal(result.entries[0].id,80);
  assert.ok(result.entries.every(e=>e.type==="movie"));
  assert.equal(directoryPage(entries,directoryQuery({search:"Title 01"})).total,1);
  assert.equal(directoryPage(entries,directoryQuery({sort:"score"})).entries[0].pct,80);
});
test("malformed repeated parameters do not crash the directory",()=>{
  assert.deepEqual(directoryQuery({search:["one","two"],sort:"bogus",type:["tv"],page:"-2",genre:"Drama"}),{sort:"recent",type:"all",search:"",page:1,oldGenre:true});
});
test("minimum and TV scope still apply", () => {
  assert.deepEqual(movieDirectoryScore({count:4,yes:4}),{count:4,pct:null});
  assert.deepEqual(movieDirectoryScore({count:5,yes:3}),{count:5,pct:60});
  const reviews = Array.from({length:6},(_,i)=>({id:i,creator_id:"c"+i,recommend:true,posted_at:"2026-01-01",quality_status:"verified",season_number:1}));
  assert.deepEqual(tvDirectoryScore(reviews),{count:0,pct:null});
  assert.deepEqual(tvDirectoryScore(reviews.map(r=>({...r,season_number:null,quality_status:"legacy"}))),{count:0,pct:null});
});
