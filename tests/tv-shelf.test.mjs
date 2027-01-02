import test from "node:test";
import assert from "node:assert/strict";
import { tvShelf } from "../lib/data/tv-shelf.ts";
const show = {id: 42, title: "Test show", backdrop_path: "/test.jpg", poster_path: null};
const row = (id, fields={}) => ({id, show_id:42, shows:show, creator_id:"c"+id, recommend:true, posted_at:"2026-12-01", quality_status:"verified", season_number:1, episode_number:null, ...fields});
test("rejects legacy TV and does not pool individual episodes or seasons",()=>{
  assert.deepEqual(tvShelf(Array.from({length:8},(_,i)=>row(i,{quality_status:"legacy"}))),[]);
  assert.deepEqual(tvShelf(Array.from({length:8},(_,i)=>row(i,{episode_number:i+1}))),[]);
  assert.deepEqual(tvShelf(Array.from({length:8},(_,i)=>row(i,{season_number:i%2+1}))),[]);
});
test("qualifies five distinct critics on a single season and links to exact scope",()=>{
  const results=tvShelf(Array.from({length:5},(_,i)=>row(i,{recommend:i!==4})));
  assert.equal(results.length,1); assert.equal(results[0].pct,80);
  assert.equal(results[0].label,"Season 1"); assert.equal(results[0].href,"/show/42/season/1");
});
test("duplicates and latest neutral cannot inflate a series score",()=>{
  const series=Array.from({length:5},(_,i)=>row(i,{season_number:null}));
  assert.equal(tvShelf(series)[0].href,"/show/42");
  assert.deepEqual(tvShelf([...series,row(12,{season_number:null,creator_id:"c0",recommend:null,is_neutral:true,posted_at:"2026-12-02"})]),[]);
  assert.deepEqual(tvShelf(Array.from({length:5},(_,i)=>row(i,{creator_id:"same"}))),[]);
});
test("invalid hybrid targets and insufficient recommendations never qualify",()=>{
  assert.deepEqual(tvShelf(Array.from({length:5},(_,i)=>row(i,{movie_id:42}))),[]);
  assert.deepEqual(tvShelf(Array.from({length:5},(_,i)=>row(i,{recommend:i<3}))),[]);
});
