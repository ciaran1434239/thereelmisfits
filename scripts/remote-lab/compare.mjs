// No database credential, database client or write path. Public repository:
// publish only encrypted, reduced diagnostic output, not raw source captions.
import { readFile, writeFile } from "node:fs/promises";
import { randomBytes, publicEncrypt, constants, createCipheriv, createHash } from "node:crypto";
import { fetchVideoSource, fetchRecoveryTranscript } from "../../lib/reviews/source.ts";
import { inspectScopedCandidate, SCOPED_MODEL } from "../../lib/reviews/scoped-candidate.ts";

const cases = JSON.parse(await readFile(new URL("./cases.json", import.meta.url), "utf8"));
const recipient = await readFile(new URL("./report-public.pem", import.meta.url));
const required = ["OPENAI_API_KEY","YOUTUBE_API_KEY","TMDB_API_KEY","RAPIDAPI_KEY"];
const report = {readOnly: true, independentlyJudged: false, tuningOnly: true, experiment:"coverage-pilot", model: SCOPED_MODEL, createdAt: new Date().toISOString(), missing: required.filter(k=>!process.env[k]?.trim()), reports: []};
const valid = r=> /^[\w-]{11}$/.test(r.videoId) && /^UC[\w-]{22}$/.test(r.channelId)
  && ["movie","tv"].includes(r.medium) && Number.isSafeInteger(r.targetId) && r.targetId>0
  && (r.season===null || (r.medium==="tv" && Number.isInteger(r.season) && r.season>0));
async function save() {
  const key=randomBytes(32), iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(report),"utf8"),cipher.final()]);
  const sealed={version:1,key:publicEncrypt({key:recipient,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
  await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
  console.log("Encrypted report prepared.");
  // Connector can retrieve job logs even if artifact download is unavailable.
  console.log("REEL_LAB_SEALED:"+Buffer.from(JSON.stringify(sealed)).toString("base64"));
}
function reduced(r) {
  if(!r)return null;
  const t=r.target, v=r.result, i=r.inspection;
  return {kind:r.kind,reason:r.reason??null,
    target:t?{id:t.id,title:t.title,medium:t.medium,season:t.season,episode:t.episode??null}:null,
    result:v?{recommend:v.recommend,isNeutral:v.isNeutral??false,snippet:v.snippet??null,verdictEvidence:v.verdictEvidence??null}:null,
    inspection:i?{identity:i.identity,scopeChanged:i.scopeChanged,targetChanged:i.targetChanged,creditFallback:i.creditFallback,verdict:i.verdict,ratingProfile:i.ratingProfile,verdictEvidence:i.verdictEvidence,ratingEvidence:i.ratingEvidence}:null};
}
if (!Array.isArray(cases)||cases.length<1||cases.length>4||!cases.every(valid)||new Set(cases.map(c=>c.videoId)).size!==cases.length) {
  report.error="invalid_or_unbounded_case_manifest";
} else if(report.missing.length) {
  report.error="missing_configuration";
} else {
  for(const row of cases) {
    const item={videoId:row.videoId,reason:"not_checked"};
    report.reports.push(item);
    try {
      const source=await fetchVideoSource(row.videoId,process.env.YOUTUBE_API_KEY);
      if(!source || source.channelId!==row.channelId || !source.thumbnailUrl) {
        item.reason="video_metadata_or_channel_unverified"; continue;
      }
      item.title=source.title;
      const caption=await fetchRecoveryTranscript(row.videoId,process.env.RAPIDAPI_KEY,process.env.SUPADATA_API_KEY);
      if(!caption.ok){
        item.reason=caption.reason;
        if(["caption_access_denied","caption_rate_limited"].includes(caption.reason))break;
        continue;
      }
      item.sourceSha256=createHash("sha256").update(caption.transcript,"utf8").digest("hex");
      const stored={id:row.targetId,medium:row.medium,season:row.season,episode:null,channelId:row.channelId};
      const keys={ai:process.env.OPENAI_API_KEY,tmdb:process.env.TMDB_API_KEY};
      const candidate=await inspectScopedCandidate(source,caption.transcript,stored,keys,SCOPED_MODEL,undefined,true,true);
      item.candidate=reduced(candidate);
      item.reason=candidate.kind==="error"?candidate.reason:"comparison_complete";
      if(candidate.kind==="error")break;
      const pilot=await inspectScopedCandidate(source,caption.transcript,stored,keys,SCOPED_MODEL,undefined,true,true,{});
      item.pilot=reduced(pilot);
      if(pilot.kind==="error"){item.reason=pilot.reason;break;}
    } catch { item.reason="unexpected_provider_or_engine_failure";break; }
  }
}
await save();
console.log("Cases processed:",report.reports.length,"of",cases.length);
if(report.error) process.exitCode=1;
