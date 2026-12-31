// Laboratory branch only. Capture source evidence BEFORE model evaluation.
// Absolutely no model requests, database credentials, or plaintext log data.
import {readFile,writeFile} from "node:fs/promises";
import {createHash,createCipheriv,publicEncrypt,randomBytes,constants} from "node:crypto";
import {gzipSync} from "node:zlib";
import {fetchVideoSource,fetchRecoveryTranscript} from "../../lib/reviews/source.ts";

export function sealCapture(report,recipient) {
  const packed=gzipSync(Buffer.from(JSON.stringify(report),"utf8"));
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  const ciphertext=Buffer.concat([cipher.update(packed),cipher.final()]);
  return {version:2,compression:"gzip",key:publicEncrypt({key:recipient,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
}
const valid=r=>/^[\w-]{11}$/.test(r?.videoId)&&/^UC[\w-]{22}$/.test(r?.channelId)&&["movie","tv"].includes(r.medium)&&Number.isSafeInteger(r.targetId)&&r.targetId>0&&(r.season===null||(r.medium==="tv"&&Number.isSafeInteger(r.season)&&r.season>0));
export async function capture(cases,env,ops={video:fetchVideoSource,caption:fetchRecoveryTranscript}) {
  const report={readOnly:true,modelOutputsIncluded:false,cohort:"blind-source-02",createdAt:new Date().toISOString(),reports:[]};
  if(!Array.isArray(cases)||cases.length<1||cases.length>4||!cases.every(valid)||new Set(cases.map(r=>r.videoId)).size!==cases.length){report.error="invalid_or_unbounded_case_manifest";return report;}
  if(!env.YOUTUBE_API_KEY||!env.RAPIDAPI_KEY){report.error="missing_configuration";return report;}
  for(const row of cases){
    const item={case:row,reason:"not_checked"};report.reports.push(item);
    try {
      const source=await ops.video(row.videoId,env.YOUTUBE_API_KEY);
      if(!source||source.channelId!==row.channelId||!source.thumbnailUrl){item.reason="video_metadata_or_channel_unverified";continue;}
      const caption=await ops.caption(row.videoId,env.RAPIDAPI_KEY,env.SUPADATA_API_KEY);
      if(!caption.ok){
        item.reason=caption.reason;
        if(["caption_access_denied","caption_rate_limited"].includes(item.reason))break;
        continue;
      }
      item.source=source;
      item.transcript=caption.transcript;
      item.sourceSha256=createHash("sha256").update(caption.transcript,"utf8").digest("hex");
      item.reason="captured";
    }catch{item.reason="unexpected_source_failure";break;}
  }
  return report;
}
if(import.meta.main) {
  const cases=JSON.parse(await readFile(new URL("./cases.json",import.meta.url),"utf8"));
  const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
  const report=await capture(cases,process.env);
  const sealed=sealCapture(report,recipient);
  await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
  const encoded=Buffer.from(JSON.stringify(sealed)).toString("base64");
  const chunks=encoded.match(/.{1,6000}/g)??[];
  for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_CAPTURE_PART:${i+1}/${chunks.length}:${chunks[i]}`);
  console.log("Source cases captured:",report.reports.filter(r=>r.reason==="captured").length,"of",cases.length);
  if(report.error)process.exitCode=1;
}
