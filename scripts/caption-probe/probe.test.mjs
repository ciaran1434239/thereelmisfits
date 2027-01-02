import test from "node:test";
import assert from "node:assert/strict";
import { probe } from "./probe.mjs";
const env={YOUTUBE_API_KEY:"x",RAPIDAPI_KEY:"x",OPENAI_API_KEY:"x",TMDB_API_KEY:"x"};
test("no provider requests when configuration incomplete",async()=>{
 const r=await probe({}, {video(){throw Error("must not call");}});
 assert.equal(r.error,"missing_configuration");
});
test("three cases only and no plaintext transcript in report",async()=>{
 let n=0;
 const ids=["UCqGjEbwn6wGz1QYCtKV2yig","UCcrkZ_zDZPRwDj--qoxm9cw","UCbiOAho0h23IMInURiESx1w"];
 const r=await probe(env,{
   video:async()=>({channelId:ids[n++],thumbnailUrl:"fixture"}),
   caption:async()=>({ok:true,format:"webvtt",transcript:"private transcript",captionChecks:[]}),
   evaluate:async()=>({kind:"held",reason:"unverified_identity_evidence"}),
 });
 assert.equal(n,3);
 assert.equal(r.rows.length,3);
 assert.ok(!JSON.stringify(r).includes("private transcript"));
});
test("blocked caption provider stops before another source",async()=>{
 let n=0;
 const r=await probe(env,{
   video:async()=>{n++;return {channelId:"UCqGjEbwn6wGz1QYCtKV2yig",thumbnailUrl:"fixture"}},
   caption:async()=>({ok:false,reason:"caption_rate_limited",captionChecks:[]}),
   evaluate:async()=>{throw Error("must not evaluate")},
 });
 assert.equal(n,1);
 assert.equal(r.rows[0].reason,"caption_rate_limited");
});
