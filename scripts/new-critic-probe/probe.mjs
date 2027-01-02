import { readFile } from "node:fs/promises";
import { randomBytes,createCipheriv,publicEncrypt,constants } from "node:crypto";
import { fetchVideoSource,fetchScheduledTranscript } from "../../lib/reviews/source.ts";
import { classifyMetadata } from "../../lib/reviews/model.ts";
import { resolveTargetDetailed } from "../../lib/reviews/resolve.ts";
import { evaluateIncomingReview } from "../../lib/reviews/evaluate.ts";
import { candidateMultiReview,identityIssue } from "../../lib/reviews/policy.ts";
import { providerBlocked } from "../../lib/reviews/ingestion-policy.ts";
import { qualityFields } from "../../lib/reviews/quality.ts";
import { INCOMING_ENGINE } from "../../lib/reviews/incoming-guard.ts";
const defaultOps={video:fetchVideoSource,classify:classifyMetadata,resolve:resolveTargetDetailed,caption:fetchScheduledTranscript,evaluate:evaluateIncomingReview};
export async function probe(cases,env,ops=defaultOps){
 const report={readOnly:true,rows:[],verifyAttempts:0};
 if(!env.YOUTUBE_API_KEY||!env.OPENAI_API_KEY||!env.TMDB_API_KEY||!env.RAPIDAPI_KEY||
    cases.length>6||new Set(cases.map(c=>c.videoId)).size!==cases.length||
    !cases.every(c=>/^[\w-]{11}$/.test(c.videoId)&&/^UC[\w-]{22}$/.test(c.channelId)))return {...report,error:"invalid_config"};
 const queue=[];
 for(const c of cases){
   const row={videoId:c.videoId,channelId:c.channelId};
   report.rows.push(row);
   try{
    const s=await ops.video(c.videoId,env.YOUTUBE_API_KEY);
    if(!s||s.channelId!==c.channelId||!s.thumbnailUrl){row.intake={status:"retry",reason:"source_unconfirmed"};continue;}
    row.source={videoId:s.videoId,channelId:s.channelId,title:s.title,publishedAt:s.publishedAt};
    if(candidateMultiReview(s)){row.intake={status:"held",reason:"multi_review_or_commentary"};continue;}
    let failure;
    const identity=await ops.classify(s,env.OPENAI_API_KEY,f=>failure=f);
    if(!identity){row.intake={status:"retry",reason:failure?"classification_"+failure:"classification_unavailable"};if(providerBlocked(row.intake.reason))break;continue;}
    if(identity.status==="not_review"){row.intake={status:"not_review",reason:"metadata_not_review"};continue;}
    const issue=identityIssue(identity,s);
    if(issue||identity.medium!=="movie"){row.intake={status:"held",reason:issue??"nonfilm_automation_deferred"};continue;}
    const lookup=await ops.resolve(identity,s,env.TMDB_API_KEY);
    if(lookup.kind==="error"){row.intake={status:"retry",reason:lookup.reason};if(providerBlocked(lookup.reason))break;continue;}
    if(lookup.kind!=="matched"||lookup.target.medium!=="movie"||lookup.target.season!==null){row.intake={status:"held",reason:lookup.kind==="unconfirmed"?lookup.reason:"ambiguous_catalogue_match"};continue;}
    row.intake={status:"matched",target:lookup.target};
    queue.push({row,source:s});
   }catch{row.intake={status:"retry",reason:"unexpected_failure"};break;}
 }
 // No additional model calls for sources without a metadata match.
 for(const {row,source} of queue.slice(0,3)){
   report.verifyAttempts++;
   try{
     const caption=await ops.caption(source.videoId,env.RAPIDAPI_KEY,env.SUPADATA_API_KEY);
     row.captionChecks=caption.captionChecks;
     if(!caption.ok){row.verification={kind:"missing",reason:caption.reason};if(providerBlocked(caption.reason))break;continue;}
     const target=row.intake.target;
     const result=await ops.evaluate(source,caption.transcript,{id:target.id,medium:"movie",season:null,channelId:source.channelId},{ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY});
     if(result.kind==="verified"){
       row.verification={kind:"verified",target:result.target,score:result.result.score,recommend:result.result.recommend,snippet:result.result.snippet,
        quality_audit:qualityFields("verified",null,result.target,caption.transcript,result.result.verdictEvidence,INCOMING_ENGINE).quality_audit};
     }else{row.verification={kind:result.kind,reason:result.reason};if(providerBlocked(result.reason))break;}
   }catch{row.verification={kind:"error",reason:"unexpected_failure"};break;}
 }
 return report;
}
if(import.meta.main){
 const cases=JSON.parse(await readFile(new URL("./cases.json",import.meta.url),"utf8"));
 const report=await probe(cases,process.env);
 const key=randomBytes(32),iv=randomBytes(12);const cipher=createCipheriv("aes-256-gcm",key,iv);
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(report),"utf8"),cipher.final()]);
 const pub=await readFile(new URL("./report-public.pem",import.meta.url));
 const sealed={key:publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
 const encoded=Buffer.from(JSON.stringify(sealed)).toString("base64");
 for(let start=0;start<encoded.length;start+=8000)console.log("NEW_CRITIC_CHUNK:"+start/8000+":"+encoded.slice(start,start+8000));
 if(report.error)process.exitCode=1;
}
