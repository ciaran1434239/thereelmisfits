import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {compare} from "./blind-compare.mjs";
const transcript="Synthetic evidence for locked comparison.";
const hash=createHash("sha256").update(transcript).digest("hex");
const cases=Array.from({length:4},(_,i)=>({videoId:"abcdefghij"+i,channelId:"UCabcdefghijklmnopqrstuv",medium:"movie",targetId:i+1,season:null,sourceSha256:hash}));
const env={OPENAI_API_KEY:"fake",TMDB_API_KEY:"fake",RAPIDAPI_KEY:"fake",YOUTUBE_API_KEY:"fake"};
const source={channelId:cases[0].channelId,thumbnailUrl:"https://example.test/t"};
test("same source passed to both engines, changed caption never evaluated",async()=>{
 const seen=[];
 const ops={video:async()=>source,caption:async id=>({ok:true,transcript:id.endsWith("0")?"changed":transcript}),current:async(s,t)=>{seen.push(t);return {kind:"held"};},candidate:async(s,t)=>{seen.push(t);return {kind:"held"};},models:{}};
 const r=await compare(cases,env,ops);
 assert.equal(r.reports[0].reason,"source_digest_changed");
 assert.equal(r.reports.filter(x=>x.reason==="comparison_complete").length,3);
 assert.deepEqual(seen,Array(6).fill(transcript));
});
test("current provider failure stops candidate and further runs",async()=>{
 const ops={video:async()=>source,caption:async()=>({ok:true,transcript}),current:async()=>({kind:"error"}),candidate:async()=>{throw Error("must not run");},models:{}};
 const r=await compare(cases,env,ops);
 assert.equal(r.reports.length,1);assert.equal(r.reports[0].reason,"current_engine_error");
});
test("missing caption reduces cohort without admitting duplicates or over-budget sources",async()=>{
 const ops={video:async()=>source,caption:async()=>({ok:true,transcript}),current:async()=>({kind:"held"}),candidate:async()=>({kind:"held"}),models:{}};
 const r=await compare(cases.slice(0,3),env,ops);
 assert.equal(r.reports.length,3);
 for(const invalid of [[],[cases[0],cases[0]],[...cases,{...cases[0],videoId:"abcdefghij9"}]]) {
  assert.equal((await compare(invalid,env,ops)).error,"invalid_locked_manifest");
 }
});
