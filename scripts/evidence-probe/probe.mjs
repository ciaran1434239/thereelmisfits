import { readFile } from "node:fs/promises";
import { randomBytes, createCipheriv, publicEncrypt, constants } from "node:crypto";
import { fetchVideoSource, fetchRecoveryTranscript } from "../../lib/reviews/source.ts";
import { compareEvidenceRecovery } from "../../lib/reviews/evidence-recovery.ts";
const cases = [
  { videoId:"mTnkoMJSXHA", channelId:"UCqGjEbwn6wGz1QYCtKV2yig", id:693134 },
  { videoId:"BQ9zxkFnIEE", channelId:"UCcrkZ_zDZPRwDj--qoxm9cw", id:693134 },
  { videoId:"ANYrSrNqX2o", channelId:"UCbiOAho0h23IMInURiESx1w", id:693134 },
];
export async function probe(env,ops={video:fetchVideoSource,caption:fetchRecoveryTranscript,evaluate:compareEvidenceRecovery}) {
  const report={fallbackConfigured:!!env.SUPADATA_API_KEY,rows:[]};
  if(!env.YOUTUBE_API_KEY||!env.RAPIDAPI_KEY||!env.OPENAI_API_KEY||!env.TMDB_API_KEY) return {...report,error:"missing_configuration"};
  for(const c of cases) {
    const row={videoId:c.videoId};
    report.rows.push(row);
    try {
      const source=await ops.video(c.videoId,env.YOUTUBE_API_KEY);
      if(!source||source.channelId!==c.channelId||!source.thumbnailUrl) {row.reason="source_unconfirmed";continue;}
      const caption=await ops.caption(c.videoId,env.RAPIDAPI_KEY,env.SUPADATA_API_KEY);
      row.captionChecks=caption.captionChecks;
      if(!caption.ok) {
        row.reason=caption.reason;
        if(["caption_access_denied","caption_rate_limited"].includes(row.reason)) break;
        continue;
      }
      row.captionFormat=caption.format;
      row.captionChars=caption.transcript.length;
      const result=await ops.evaluate(source,caption.transcript,{id:c.id,medium:"movie",season:null,channelId:c.channelId},{ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY});
      const compact = r => r && ({kind:r.kind, reason:r.kind==="verified"?"verified":r.reason, recommend:r.kind==="verified"?r.result.recommend:null});
      row.baseline=compact(result.baseline);
      row.candidate=compact(result.candidate);
      row.repair=result.repair;
      if(result.baseline.kind==="error" || result.candidate?.kind==="error")break;
    } catch {row.reason="unexpected_failure";break;}
  }
  return report;
}
if(import.meta.main){
  const report=await probe(process.env);
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(report),"utf8"),cipher.final()]);
  const pub=await readFile(new URL("./report-public.pem",import.meta.url));
  const sealed={key:publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
  console.log("EVIDENCE_PROBE_ENCRYPTED:"+JSON.stringify(sealed));
  if(report.error) process.exitCode=1;
}
