import {readFile,writeFile} from "node:fs/promises";
import {sealCapture,capture} from "./capture.mjs";
import {fetchVideoSource,fetchRecoveryTranscript} from "../../engine/lib/reviews/source.ts";
import {evaluateIncomingReview} from "../../engine/lib/reviews/evaluate.ts";
import {qualityFields} from "../../engine/lib/reviews/quality.ts";
import {INCOMING_ENGINE} from "../../engine/lib/reviews/incoming-guard.ts";
const ids=["mTnkoMJSXHA","BQ9zxkFnIEE","ANYrSrNqX2o"];
const manifest=JSON.parse(await readFile(new URL("./historical-cases-01.json",import.meta.url),"utf8"));
const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
const report={readOnly:true,cohort:"historical-03",productionCommit:"f5485bad736749627c6114d66b3b9b721b7899d2",target:693134,checks:[]};
for(let i=0;i<ids.length;i++){
 const c=manifest.channels[i], videoId=ids[i], row={creatorId:c.id,critic:c.name,videoId,channelId:c.youtube_channel_id,medium:"movie",targetId:693134,season:null}; 
 const evidence=(await capture([row],process.env,{video:fetchVideoSource,caption:fetchRecoveryTranscript})).reports[0];
 const item={case:row,reason:evidence?.reason??"source_unavailable"};report.checks.push(item);
 if(evidence?.reason!=="captured"){if(["caption_access_denied","caption_rate_limited"].includes(item.reason))break;continue;}
 try{
 const e=await evaluateIncomingReview(evidence.source,evidence.transcript,{id:693134,medium:"movie",season:null,channelId:c.youtube_channel_id},{ai:process.env.OPENAI_API_KEY,tmdb:process.env.TMDB_API_KEY});
 item.evaluation=e;item.reason=e.kind==="verified"?"verified":e.reason;item.transcript=evidence.transcript;item.source={videoId:evidence.source.videoId,channelId:evidence.source.channelId};item.sourceSha256=evidence.sourceSha256;
 if(e.kind==="verified")item.result={targetTitle:e.target.title,score:e.result.score,recommend:e.result.recommend,snippet:e.result.snippet,quality_audit:qualityFields("verified",null,e.target,evidence.transcript,e.result.verdictEvidence,INCOMING_ENGINE).quality_audit};
 if(e.kind==="error")break;
 }catch{item.reason="engine_failure";break;}
}
const sealed=sealCapture(report,recipient);
await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_HISTORICAL3_PART:${i+1}/${chunks.length}:${chunks[i]}`);
console.log("Checked",report.checks.length,"verified",report.checks.filter(r=>r.reason==="verified").length);
