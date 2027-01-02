import test from "node:test";
import assert from "node:assert/strict";
import { repairMovieIdentity, repairVerdict, compareEvidenceRecovery } from "../lib/reviews/evidence-recovery.ts";
const source={title:"Dune Part Two Movie Review",description:"",videoId:"x",channelId:"c",publishedAt:"2024-03-01",thumbnailUrl:"https://example.com/x.jpg"};
const transcript="I watched Dune Part Two and I would recommend this movie to everybody.";
const p={identity:{status:"review",title:"Dune Part Two",medium:"movie",year:2024,season:null,scope:"whole",evidence:"made up",thumbnailText:null},recommend:true,basis:"explicit",verdictEvidence:"I would recommend this movie to everybody",ratingEvidence:null,quote:null};
test("only exact movie title evidence is repaired, without changing the proposal",()=>{
  assert.deepEqual(repairMovieIdentity(p,source,transcript),{...p,identity:{...p.identity,evidence:source.title}});
  assert.equal(repairMovieIdentity(p,{...source,title:"Dune Part 2 Review"},transcript),null);
  assert.equal(repairMovieIdentity(p,{...source,title:"Dune Part Two HBO series review"},transcript),null);
  assert.equal(repairMovieIdentity({...p,identity:{...p.identity,evidence:"HBO series"}},source,transcript),null);
  assert.equal(repairMovieIdentity({...p,identity:{...p.identity,scope:"episode"}},source,transcript),null);
});
test("retry cannot manufacture a verdict or replace valid evidence",()=>{
  const invalid={...p,verdictEvidence:"invented",recommend:false};
  assert.equal(repairVerdict(invalid,transcript,"invented"),null);
  assert.equal(repairVerdict({...invalid,recommend:null},transcript,p.verdictEvidence),null);
  assert.equal(repairVerdict(p,transcript,p.verdictEvidence),null);
  assert.equal(repairVerdict({...invalid,basis:"rating",ratingEvidence:"5 out of 10"},transcript,p.verdictEvidence),null);
  assert.deepEqual(repairVerdict(invalid,transcript,p.verdictEvidence),{...invalid,verdictEvidence:p.verdictEvidence});
});
test("full verification rejects recovered evidence when verifier disagrees",async()=>{
  let extractions=0,verifications=0;
  const result=await compareEvidenceRecovery(source,transcript,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
    extractReview:async()=>{extractions++;return p;},
    resolveTarget:async()=>({id:1,title:"Dune Part Two",medium:"movie",releaseDate:"2024-03-01",season:null}),
    verifyReview:async()=>{verifications++;return {identity:"confirmed",recommend:false,verdictSupported:false,quoteSupported:false,firsthandVerdictSupported:true,channelVerdictSupported:true};},
    retryVerdictEvidence:async()=>{throw Error("unexpected retry");}
  });
  assert.equal(extractions,1);assert.equal(verifications,1);
  assert.equal(result.baseline.reason,"unverified_identity_evidence");
  assert.equal(result.candidate.reason,"verifier_disagrees");
});
