import test from "node:test";
import assert from "node:assert/strict";
import { boxOfficeFreshness } from "../lib/data/box-office-freshness.ts";
import { charts, rankFilmCharts, criticallyPanned, summarize } from "../lib/data/home-rules.ts";
const now = Date.parse("2027-01-01T12:00:00Z");
test("box office distinguishes archive, current, invalid and future dates", () => {
  assert.equal(boxOfficeFreshness("2026-06-01", now), "archive");
  assert.equal(boxOfficeFreshness("2026-12-18", now), "current");
  assert.equal(boxOfficeFreshness("2026-12-17", now), "archive");
  for (const invalid of ["2026-02-30", "2027-01-02", "2026-1-01", "", null, undefined]) {
    assert.equal(boxOfficeFreshness(invalid, now), "unavailable");
  }
});
function rows(id, reviews, recommend, age = 1) {
  return Array.from({length:reviews},(_,i)=>({movie_id:id, title:"Film "+id, backdrop:null, creator:{id:"c"+i,name:"Critic "+i, handle:null,avatarUrl:null},posted_at:new Date(now-age*86400000).toISOString(),recommend:i<recommend,reviewId:id+"-"+i}));
}
test("expanded rankings and homepage share the same top five and enforce five recent votes",()=>{
  const films=summarize([ ...rows(1,8,7), ...rows(2,7,6), ...rows(3,6,6), ...rows(4,5,4), ...rows(5,5,5), ...rows(6,5,4), ...rows(7,4,4), ...rows(8,10,9,91), ...rows(9,8,2)],now);
  const expanded=rankFilmCharts(films);
  const home=charts(films);
  assert.deepEqual(expanded.popular.slice(0,5),home.popular);
  assert.deepEqual(expanded.best.slice(0,5),home.best);
  assert.equal(expanded.best.length,6);
  assert.ok(!expanded.best.some(f=>[7,8,9].includes(f.id)));
  assert.deepEqual(criticallyPanned(films,new Set(),10).map(f=>f.id),[9]);
});
test("latest eligible binary vote replaces older vote; chart windows are not lifetime percentages",()=>{
  const data = [...rows(1,7,7,100),...rows(1,5,2,1)];
  const [film] = summarize(data,now);
  assert.equal(film.month,5);
  assert.equal(film.recentCount,5);
  assert.equal(film.recentPct,40);
  assert.equal(film.count,7);
  assert.equal(film.pct,57);
});
