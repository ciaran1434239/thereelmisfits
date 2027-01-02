import test from "node:test";
import assert from "node:assert/strict";
import { repairMovieIdentity, repairVerdict, compareEvidenceRecovery } from "../lib/reviews/evidence-recovery.ts";
const source={title:"Dune Part Two Movie Review",description:"",videoId:"x",channelId:"c",publishedAt:"2024-03-01",thumbnailUrl:"https://example.com/x.jpg"};
const transcript="I watched Dune Part Two and I would recommend this movie to everybody.";
const p={identity:{status:"review",title:"Dune Part Two",medium:"movie",year:2024,season:null,scope:"whole",evidence:"made up",thumbnailText:null},recommend:true,basis:"explicit",verdictEvidence:"I would recommend this movie to everybody",ratingEvidence:null,quote:null};
test("only exact movie title evidence is repaired, without changing the proposal",()=>{
  assert.deepEqual(repairMovieIdentity(p,source,transcript),{...p,identity:{...p.identity,evidence:source.title}});
  assert.equal(repairMovieIdentity(p,{...source,title:"Dune Part 2 Review"},transcript),null);
  assert.equal(repairMovieIdentity(p,source,"I watched some different film and recommend it."),null);
  assert.equal(repairMovieIdentity(p,{...source,title:"Dune Part Two Review plus another film"},transcript),null);
  assert.equal(repairMovieIdentity({...p,recommend:null,basis:"none"},source,transcript),null);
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
test("target mismatch stays held even when literal title is recovered",async()=>{
  const result=await compareEvidenceRecovery(source,transcript,{id:2,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
    extractReview:async()=>p,
    resolveTarget:async()=>({id:1,title:"Dune Part Two",medium:"movie",releaseDate:"2024-03-01",season:null}),
    verifyReview:async()=>{throw Error("wrong target must not be verified");},
    retryVerdictEvidence:async()=>{throw Error("unexpected retry");}
  });
  assert.equal(result.candidate.reason,"stored_target_mismatch");
});
test("verified, ambiguous and conditional verdicts are never retried",async()=>{
  const target={id:1,title:"Dune Part Two",medium:"movie",releaseDate:"2024-03-01",season:null};
  for(const proposal of [
    {...p,identity:{...p.identity,evidence:source.title}},
    {...p,identity:{...p.identity,evidence:source.title},recommend:null,basis:"none"},
    {...p,identity:{...p.identity,evidence:source.title},verdictEvidence:"if you're a Dune fan you may like it"}
  ]){
    const result=await compareEvidenceRecovery(source,transcript,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
      extractReview:async()=>proposal,resolveTarget:async()=>target,
      verifyReview:async()=>({identity:"confirmed",recommend:proposal.recommend,verdictSupported:true,quoteSupported:false,firsthandVerdictSupported:true,channelVerdictSupported:true}),
      retryVerdictEvidence:async()=>{throw Error("unexpected retry");}
    });
    assert.equal(result.candidate,null);
  }
});
test("verdict repair uses at most one evidence request and a new independent check",async()=>{
  let retries=0, checks=0;
  const proposal={...p,identity:{...p.identity,evidence:source.title},verdictEvidence:"invented"};
  const result=await compareEvidenceRecovery(source,transcript,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
    extractReview:async()=>proposal,
    resolveTarget:async()=>({id:1,title:"Dune Part Two",medium:"movie",releaseDate:"2024-03-01",season:null}),
    verifyReview:async(s,t,target,extraction)=>{checks++;return {identity:"confirmed",recommend:true,verdictSupported:extraction.verdictEvidence===p.verdictEvidence,quoteSupported:false,firsthandVerdictSupported:true,channelVerdictSupported:true};},
    retryVerdictEvidence:async(s,t,extraction)=>{retries++;assert.equal(extraction,proposal);return p.verdictEvidence;}
  });
  assert.equal(result.baseline.reason,"verdict_evidence_missing");
  assert.equal(result.candidate.kind,"verified");
  assert.equal(result.candidate.result.recommend,true);
  assert.equal(retries,1);assert.equal(checks,2);
});

test("recovery cannot inspect or change a verdict based on metadata alone",async()=>{
 const result=await compareEvidenceRecovery(source,"I watched a different film and I recommend this movie to everybody.",{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
   extractReview:async()=>p,
   resolveTarget:async()=>{throw Error("must not resolve missing spoken identity");},
   verifyReview:async()=>{throw Error("must not verify missing spoken identity");},
   retryVerdictEvidence:async()=>{throw Error("must not retry");}
 });
 assert.equal(result.baseline.reason,"unverified_identity_evidence");
 assert.equal(result.candidate,null);
});

test("identity-only pilot preserves both verdict directions and never requests verdict repair",async()=>{
 const target={id:1,title:"Dune Part Two",medium:"movie",releaseDate:"2024-03-01",season:null};
 for(const [recommend,evidence] of [[true,"I recommend this film to everybody."],[false,"I do not recommend this film to anybody."]]){
   const text="I watched Dune Part Two. "+evidence;
   const prop={...p,recommend,verdictEvidence:evidence};
   let checks=0;
   const ops={
     extractReview:async()=>prop,resolveTarget:async()=>target,
     verifyReview:async(s,t,tar,extraction)=>{checks++;assert.equal(extraction.recommend,recommend);assert.equal(extraction.verdictEvidence,evidence);return {identity:"confirmed",recommend,verdictSupported:true,quoteSupported:false,firsthandVerdictSupported:true,channelVerdictSupported:true};},
     retryVerdictEvidence:async()=>{throw Error("identity-only never requests verdict repair");}
   };
   const result=await compareEvidenceRecovery(source,text,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},ops,{identityOnly:true});
   assert.equal(result.baseline.reason,"unverified_identity_evidence");
   assert.equal(result.candidate.kind,"verified");
   assert.equal(result.candidate.result.recommend,recommend);
   assert.equal(checks,1);
 }
});
test("identity-only pilot does not turn a neutral or partial TV or multiple-film proposal into a vote",async()=>{
 for(const [s,prop] of [
   [source,{...p,recommend:null,basis:"none"}],
   [{...source,title:"Dune Part Two Review plus another movie"},p],
   [{...source,title:"Dune Part Two HBO series review"},p],
   [source,{...p,identity:{...p.identity,medium:"tv",season:1,scope:"season"}}],
 ]){
   const r=await compareEvidenceRecovery(s,transcript,{id:1,medium:"movie",season:null,channelId:"c"},{ai:"",tmdb:""},{
     extractReview:async()=>prop,
     resolveTarget:async()=>{throw Error("must not resolve rejected identity");},
     verifyReview:async()=>{throw Error("must not verify rejected identity");},
     retryVerdictEvidence:async()=>{throw Error("must not retry verdict");},
   },{identityOnly:true});
   assert.equal(r.candidate,null);
 }
});
