import test from "node:test";
import assert from "node:assert/strict";
import {audit} from "./beta-audit.mjs";
const row={videoId:"abcdefghijk",channelId:"UCabcdefghijklmnopqrstuv",medium:"movie",targetId:1,season:null};
const env={OPENAI_API_KEY:"fake",TMDB_API_KEY:"fake",YOUTUBE_API_KEY:"fake",RAPIDAPI_KEY:"fake"};
const source={channelId:row.channelId,thumbnailUrl:"https://example.test/t"};
const ops={model:"test",video:async()=>source,caption:async()=>({ok:true,transcript:"Synthetic evidence from source."}),candidate:async()=>({kind:"verified"})};
test("operational audit validates creator before spending model credits",async()=>{
 let called=0;
 const r=await audit([row],env,{...ops,video:async()=>({...source,channelId:"other"}),candidate:async()=>{called++;}});
 assert.equal(r.reports[0].reason,"video_metadata_or_channel_unverified");assert.equal(called,0);
});
test("operational audit is bounded, no duplicate, stops on provider error",async()=>{
 const rows=[row,{...row,videoId:"abcdefghij2"}];
 assert.equal((await audit([row,row],env,ops)).error,"invalid_manifest");
 const r=await audit(rows,env,{...ops,candidate:async()=>({kind:"error"})});
 assert.equal(r.reports.length,1);assert.equal(r.reports[0].reason,"engine_error");
 const ok=await audit(rows,env,ops);assert.equal(ok.reports.length,2);assert.equal(ok.reports[0].reason,"evaluated");assert.equal(ok.readOnly,true);
});
