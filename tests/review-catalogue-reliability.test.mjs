import test from "node:test";
import assert from "node:assert/strict";
import { resolveTargetDetailed, resolveTarget } from "../lib/reviews/resolve.ts";
import { evaluateIncomingReview } from "../lib/reviews/evaluate.ts";
import { providerBlocked, retryOutcome } from "../lib/reviews/ingestion-policy.ts";
const source={title:"Example Movie Review",description:"",videoId:"abcdefghijk",channelId:"c",publishedAt:"2026-01-01",thumbnailUrl:"https://example.com/x.jpg"};
const transcript="I watched Example Movie and I recommend this movie to everyone.";
const movie={status:"review",title:"Example Movie",medium:"movie",year:2025,season:null,scope:"whole",evidence:"Example Movie",thumbnailText:null};
const hit={id:1,title:"Example Movie",release_date:"2025-01-01"};
const proposal={identity:movie,recommend:true,basis:"explicit",verdictEvidence:"I recommend this movie to everyone",ratingEvidence:null,quote:null};
const json=x=>Response.json(x);
const results=(rows=[],total_pages=1,page=1)=>json({results:rows,total_pages,page});
const completion=x=>json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(x)}}]});
const isMovie=u=>new URL(u).pathname.endsWith("/search/movie");
test("both catalogue searches must succeed; operational failures never become an editorial match",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 for(const [failure,reason] of [
   [()=>new Response("private",{status:401}),"catalogue_access_denied"],
   [()=>new Response("private",{status:429}),"catalogue_rate_limited"],
   [()=>new Response("private",{status:503}),"catalogue_provider_error"],
   [()=>new Response("private",{status:404}),"catalogue_request_rejected"],
   [()=>{throw new DOMException("private","TimeoutError")},"catalogue_timeout"],
   [()=>{throw Error("private")},"catalogue_network_error"],
   [()=>json({results:[null],total_pages:1}),"catalogue_invalid_response"],
   [()=>json({results:[{id:2,name:"Example Movie",original_name:99}],total_pages:1}),"catalogue_invalid_response"],
   [()=>json({results:[],total_pages:-1}),"catalogue_invalid_response"],
   [()=>new Response("private"),"catalogue_invalid_response"],
 ]){
   globalThis.fetch=async u=>isMovie(u)?results([hit]):failure();
   assert.deepEqual(await resolveTargetDetailed(movie,source,"secret",transcript),{kind:"error",reason});
   assert.equal(await resolveTarget(movie,source,"secret",transcript),null);
   assert.equal(retryOutcome(reason,1).status,"retry");
   assert.equal(retryOutcome(reason,3).status,"attention");
   assert.equal(providerBlocked(reason),reason!=="catalogue_invalid_response");
 }
});
test("incomplete pagination cannot discard a possible competing adaptation",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 for(const [response,reason] of [
   [()=>new Response("private",{status:503}),"catalogue_provider_error"],
   [()=>results([hit],2,2),"catalogue_invalid_response"], // duplicated first-page ID
   [()=>results([{...hit,id:2}],1,2),"catalogue_invalid_response"], // totals drift
   [()=>results([],2,2),"catalogue_invalid_response"],
   [()=>results([{...hit,id:2}],2,1),"catalogue_invalid_response"], // wrong page
 ]){
   globalThis.fetch=async u=>!isMovie(u)?results():new URL(u).searchParams.get("page")==="1"?results([hit],2,1):response();
   assert.deepEqual(await resolveTargetDetailed(movie,source,"secret",transcript),{kind:"error",reason});
 }
 globalThis.fetch=async u=>!isMovie(u)?results():new URL(u).searchParams.get("page")==="1"?results([hit],2,1):results([{...hit,id:2}],2,2);
 assert.deepEqual(await resolveTargetDetailed(movie,source,"secret",transcript),{kind:"unconfirmed",reason:"catalogue_multiple_versions"});
});
test("empty, ambiguous and overly broad complete results stay unconfirmed; unique exact match still works",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 for(const [response,reason] of [
   [()=>results([],0),"catalogue_exact_title_missing"],
   [()=>results([hit,{...hit,id:2}]),"catalogue_multiple_versions"],
   [()=>results([hit],6),"catalogue_search_too_broad"],
   [()=>results([{...hit,release_date:"2027-01-01"}]),"catalogue_release_unconfirmed"],
   [()=>results([{...hit,release_date:""}]),"catalogue_release_unconfirmed"],
   [()=>results([{...hit,release_date:"2024-01-01"}]),"catalogue_year_mismatch"],
 ]){
   globalThis.fetch=async u=>isMovie(u)?response():results();
   assert.deepEqual(await resolveTargetDetailed(movie,source,"secret",transcript),{kind:"unconfirmed",reason});
 }
 globalThis.fetch=async u=>isMovie(u)?results([hit]):results();
 const match=await resolveTargetDetailed(movie,source,"secret",transcript);
 assert.equal(match.kind,"matched");assert.equal(match.target.id,1);
});
test("a failed season lookup for a competing series never resolves to the surviving series",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 const tv={...movie,title:"Example Show",medium:"tv",scope:"season",season:2,evidence:"Example Show Season 2",year:2025};
 const s={...source,title:"Example Show Season 2 Review"};
 const show={id:10,name:"Example Show",first_air_date:"2023-01-01"};
 const show2={...show,id:11};
 let failure=()=>new Response("private",{status:503});
 globalThis.fetch=async u=>{
   const path=new URL(u).pathname;
   if(path.endsWith("/search/movie"))return results();
   if(path.endsWith("/search/tv"))return results([show,show2]);
   if(path.includes("/tv/10/"))return json({season_number:2,air_date:"2025-01-01"});
   return failure();
 };
 assert.deepEqual(await resolveTargetDetailed(tv,s,"secret"),{kind:"error",reason:"catalogue_provider_error"});
 failure=()=>json({season_number:1,air_date:"2025-01-01"});
 assert.deepEqual(await resolveTargetDetailed(tv,s,"secret"),{kind:"error",reason:"catalogue_invalid_response"});
 failure=()=>new Response("",{status:404});
 assert.equal((await resolveTargetDetailed(tv,s,"secret")).target?.id,10);
 failure=()=>json({season_number:2,air_date:"2025-02-01"});
 assert.deepEqual(await resolveTargetDetailed(tv,s,"secret"),{kind:"unconfirmed",reason:"catalogue_multiple_versions"});
});
test("production evaluator leaves source pending on TMDB failure, while exact ambiguity remains held",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 for(const [tvResponse,expected,kind] of [
   [()=>new Response("private",{status:429}),"catalogue_rate_limited","error"],
   [()=>results(),"catalogue_match_unconfirmed","held"],
 ]){
   let calls=0;
   globalThis.fetch=async u=>{
     if(String(u).includes("api.openai.com")){calls++;return completion(proposal);}
     return isMovie(u)?results(kind==="held"?[hit,{...hit,id:2}]:[hit]):tvResponse();
   };
   const result=await evaluateIncomingReview(source,transcript,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"secret",tmdb:"secret"});
   assert.equal(result.kind,kind);assert.equal(result.reason,expected);
   assert.equal(calls,1); // no independent verifier until target is confirmed
 }
});

test("cross-medium ambiguity and unsupported older releases have distinct diagnostics without changing nullable resolution",async t=>{
 const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
 const ambiguous={...source,title:"Example Movie Review".replace(" Movie Review"," Review")};
 const identity={...movie,title:"Example",evidence:"Example",year:null};
 const film={id:1,title:"Example",release_date:"2025-12-01"};
 globalThis.fetch=async u=>isMovie(u)?results([film]):results([{id:2,name:"Example",first_air_date:"2025-12-01"}]);
 assert.deepEqual(await resolveTargetDetailed(identity,ambiguous,"secret"),{kind:"unconfirmed",reason:"catalogue_cross_medium_ambiguous"});
 assert.equal(await resolveTarget(identity,ambiguous,"secret"),null);
 globalThis.fetch=async u=>isMovie(u)?results([{...film,release_date:"2001-01-01"}]):results();
 assert.deepEqual(await resolveTargetDetailed(identity,ambiguous,"secret"),{kind:"unconfirmed",reason:"catalogue_target_evidence_unconfirmed"});
 assert.equal(await resolveTarget(identity,ambiguous,"secret"),null);
});
