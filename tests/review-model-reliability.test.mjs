import test from "node:test";
import assert from "node:assert/strict";
import { classifyMetadata, extractReview, verifyReview } from "../lib/reviews/model.ts";
import { evaluateIncomingReview } from "../lib/reviews/evaluate.ts";
import { providerBlocked, retryOutcome } from "../lib/reviews/ingestion-policy.ts";
const source={title:"Example Movie Review",description:"",videoId:"abcdefghijk",channelId:"c",publishedAt:"2026-01-01",thumbnailUrl:"https://example.com/x.jpg"};
const transcript="I watched Example Movie and I recommend this movie to everyone.";
const identity={status:"review",title:"Example Movie",medium:"movie",year:2025,season:null,scope:"whole",evidence:"Example Movie",thumbnailText:null};
const proposal={identity,recommend:true,basis:"explicit",verdictEvidence:"I recommend this movie to everyone",ratingEvidence:null,quote:null};
const json=x=>Response.json(x);
const completion=x=>json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(x)}}]});
const stored={id:1,medium:"movie",season:null,channelId:"c"};
test("model transport reports safe, distinct operational errors, without retrying or leaking bodies",async t=>{
  const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
  for(const [response,expected] of [
    [()=>new Response("private", {status:401}),"access_denied"],
    [()=>new Response("private", {status:429}),"rate_limited"],
    [()=>new Response("private", {status:503}),"provider_error"],
    [()=>new Response("private", {status:400}),"request_rejected"],
    [()=>{throw new DOMException("private","TimeoutError")},"timeout"],
    [()=>{throw Error("private")},"network_error"],
    [()=>json({choices:[{finish_reason:"length"}]}),"incomplete"],
    [()=>json({choices:[{finish_reason:"stop",message:{refusal:"private"}}]}),"refused"],
    [()=>new Response("private"),"invalid_response"],
    [()=>completion({invalid:true}),"invalid_response"],
  ]){
    let count=0;const failures=[];
    globalThis.fetch=async()=>{count++;return response()};
    assert.equal(await classifyMetadata(source,"secret",r=>failures.push(r)),null);
    assert.deepEqual(failures,[expected]);assert.equal(count,1);
  }
  globalThis.fetch=async()=>completion(identity);
  assert.deepEqual(await classifyMetadata(source,"secret",()=>assert.fail("unexpected failure")),identity);
});
test("an individual model refusal retries the source without blocking other reviews; outage stops the batch",()=>{
  for(const stage of ["classification","extraction","verification"]) {
    for(const reason of ["refused","incomplete","invalid_response"]){
      assert.equal(providerBlocked(stage+"_"+reason),false);
      assert.equal(retryOutcome(stage+"_"+reason,1).status,"retry");
      assert.equal(retryOutcome(stage+"_"+reason,3).status,"attention");
    }
    for(const reason of ["access_denied","rate_limited","provider_error","request_rejected","timeout","network_error"])
      assert.equal(providerBlocked(stage+"_"+reason),true);
  }
});
test("incoming verification distinguishes verifier outage and clean disagreement, keeping both unscored",async t=>{
  const orig=globalThis.fetch;t.after(()=>{globalThis.fetch=orig;});
  for (const [verifier,expected,kind] of [
    [()=>new Response("private",{status:503}),"verification_provider_error","error"],
    [()=>json({choices:[{finish_reason:"length"}]}),"verification_incomplete","error"],
    [()=>completion({identity:"confirmed",recommend:false,verdictSupported:false,quoteSupported:false,firsthandVerdictSupported:true,channelVerdictSupported:true}),"verifier_disagrees","held"],
  ]){
    let aiCalls=0;
    globalThis.fetch=async(url)=>{
      if(String(url).includes("api.openai.com")) return ++aiCalls===1?completion(proposal):verifier();
      return json({total_pages:1,results:String(url).includes("/search/movie")?[{id:1,title:"Example Movie",release_date:"2025-01-01"}]:[]});
    };
    const result=await evaluateIncomingReview(source,transcript,stored,{ai:"secret",tmdb:"secret"});
    assert.equal(result.kind,kind);assert.equal(result.reason,expected);assert.equal(aiCalls,2);
  }
});
