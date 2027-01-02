import { readFile } from "node:fs/promises";
import { randomBytes, createCipheriv, publicEncrypt, constants, createHash } from "node:crypto";
import { fetchVideoSource, fetchScheduledTranscript } from "../../lib/reviews/source.ts";
import { compareEvidenceRecovery } from "../../lib/reviews/evidence-recovery.ts";
import { extractReview, verifyReview, retryVerdictEvidence } from "../../lib/reviews/model.ts";
import { resolveTargetDetailed } from "../../lib/reviews/resolve.ts";
import { providerBlocked } from "../../lib/reviews/ingestion-policy.ts";
async function compare(source, transcript, stored, keys) {
  let failure = null;
  const result = await compareEvidenceRecovery(source, transcript, stored, keys, {
    extractReview: (s,t,k,m) => extractReview(s,t,k,m,f=>{failure="extraction_"+f}),
    verifyReview: (s,t,target,p,k,m) => verifyReview(s,t,target,p,k,m,f=>{failure="verification_"+f}),
    resolveTarget: async (identity,s,k,t,candidate) => {
      const lookup=await resolveTargetDetailed(identity,s,k,t,candidate);
      if(lookup.kind==="error") failure=lookup.reason;
      return lookup.kind==="matched"?lookup.target:null;
    },
    retryVerdictEvidence,
  }, { identityOnly:true });
  return {...result, operationalFailure:failure};
}
export async function probe(env,cases,ops={video:fetchVideoSource,caption:fetchScheduledTranscript,evaluate:compare}) {
  const report={readOnly:true,fallbackConfigured:!!env.SUPADATA_API_KEY,rows:[]};
  if(!Array.isArray(cases)||cases.length>6||new Set(cases.map(c=>c.videoId)).size!==cases.length||!cases.every(c=>/^[\w-]{11}$/.test(c.videoId)&&/^UC[\w-]{22}$/.test(c.channelId)&&Number.isSafeInteger(c.id)&&c.id>0&&["movie","tv"].includes(c.medium)&&(c.season===null||(c.medium==="tv"&&Number.isSafeInteger(c.season)&&c.season>0))&&/^[a-f0-9]{64}$/.test(c.sourceSha256)&&/^[a-f0-9]{64}$/.test(c.titleSha256))) return {...report,error:"invalid_cases"};
  if(!env.YOUTUBE_API_KEY||!env.RAPIDAPI_KEY||!env.OPENAI_API_KEY||!env.TMDB_API_KEY) return {...report,error:"missing_configuration"};
  for(const c of cases) {
    const row={videoId:c.videoId};
    report.rows.push(row);
    try {
      const source=await ops.video(c.videoId,env.YOUTUBE_API_KEY);
      if(!source||source.channelId!==c.channelId||!source.thumbnailUrl) {row.reason="source_unconfirmed";continue;}
      if(createHash("sha256").update(source.title,"utf8").digest("hex")!==c.titleSha256){row.reason="source_title_digest_changed";continue;}
      const caption=await ops.caption(c.videoId,env.RAPIDAPI_KEY,env.SUPADATA_API_KEY);
      row.captionChecks=caption.captionChecks;
      if(!caption.ok) {
        row.reason=caption.reason;
        if(providerBlocked(row.reason)) break;
        continue;
      }
      if(createHash("sha256").update(caption.transcript,"utf8").digest("hex")!==c.sourceSha256){row.reason="source_caption_digest_changed";continue;}
      row.captionFormat=caption.format;
      row.captionChars=caption.transcript.length;
      const result=await ops.evaluate(source,caption.transcript,{id:c.id,medium:c.medium,season:c.season,channelId:c.channelId},{ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY});
      const compact = r => r && ({kind:r.kind, reason:r.kind==="verified"?"verified":r.reason, recommend:r.kind==="verified"?r.result.recommend:null});
      row.baseline=compact(result.baseline);
      row.candidate=compact(result.candidate);
      row.repair=result.repair;
      row.operationalFailure=result.operationalFailure??null;
      if(result.operationalFailure || result.baseline.kind==="error" || result.candidate?.kind==="error")break;
    } catch {row.reason="unexpected_failure";break;}
  }
  return report;
}
if(import.meta.main){
  const cases=JSON.parse(await readFile(new URL("./cases.json",import.meta.url),"utf8"));
  const report=await probe(process.env,cases);
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(report),"utf8"),cipher.final()]);
  const pub=await readFile(new URL("./report-public.pem",import.meta.url));
  const sealed={key:publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
  console.log("EVIDENCE_PROBE_ENCRYPTED:"+JSON.stringify(sealed));
  if(report.error) process.exitCode=1;
}
