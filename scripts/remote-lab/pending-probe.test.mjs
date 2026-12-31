import test from "node:test";
import assert from "node:assert/strict";
import {probe} from "./pending-probe.mjs";
const row={videoId:"abcdefghijk",channelId:"UCabcdefghijklmnopqrstuv",medium:"movie",targetId:1,season:null};
const env={OPENAI_API_KEY:"fake",TMDB_API_KEY:"fake",YOUTUBE_API_KEY:"fake",RAPIDAPI_KEY:"fake"};
const source={channelId:row.channelId,thumbnailUrl:"https://example.test/t"};
let candidateCalls=0;
const ops={models:{current:"test",candidate:"candidate"},video:async()=>source,caption:async()=>({ok:true,transcript:"Synthetic evidence from source."}),current:async()=>({kind:"verified"}),candidate:async()=>{candidateCalls++;return {kind:"verified"};}};
test("pending probe runs baseline first and candidate only on held cases",async()=>{
 candidateCalls=0;let r=await probe([row],env,ops);assert.equal(r.reports[0].current.kind,"verified");assert.equal(candidateCalls,0);
 r=await probe([row],env,{...ops,current:async()=>({kind:"held"})});assert.equal(r.reports[0].candidate.kind,"verified");assert.equal(candidateCalls,1);
});
test("no model for wrong creator and no continued spend after baseline failure",async()=>{
 candidateCalls=0;
 const r=await probe([row],env,{...ops,video:async()=>({...source,channelId:"other"}),current:async()=>{throw Error("must not run");}});
 assert.equal(r.reports[0].reason,"video_metadata_or_channel_unverified");
 const bad=await probe([row,{...row,videoId:"abcdefghij2"}],env,{...ops,current:async()=>({kind:"error"})});
 assert.equal(bad.reports.length,1);assert.equal(candidateCalls,0);
});
