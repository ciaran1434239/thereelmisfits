import {readFile,writeFile} from "node:fs/promises";
import {sealCapture} from "./capture.mjs";
import {fetchVideoSource} from "../../engine/lib/reviews/source.ts";
import {classifyMetadata} from "../../engine/lib/reviews/model.ts";
import {identityIssue,candidateMultiReview} from "../../engine/lib/reviews/policy.ts";
import {resolveTarget} from "../../engine/lib/reviews/resolve.ts";
const ids=["mTnkoMJSXHA","BQ9zxkFnIEE","ANYrSrNqX2o","yvuSl6rLleU","ePzlbdKYvUU"];
const manifest=JSON.parse(await readFile(new URL("./historical-cases-01.json",import.meta.url),"utf8"));
const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
const report={readOnly:true,cohort:"historical-02",productionCommit:"f5485bad736749627c6114d66b3b9b721b7899d2",target:693134,checks:[]};
for(let i=0;i<ids.length;i++){
 const c=manifest.channels[i], videoId=ids[i], row={creatorId:c.id,critic:c.name,videoId,reason:"not_checked"};report.checks.push(row);
 try{
 const source=await fetchVideoSource(videoId,process.env.YOUTUBE_API_KEY);
 if(!source||source.channelId!==c.youtube_channel_id||!source.thumbnailUrl){row.reason="source_or_creator_unavailable";continue;}
 if(candidateMultiReview(source)){row.reason="multi_review_or_commentary";continue;}
 const identity=await classifyMetadata(source,process.env.OPENAI_API_KEY);
 if(!identity){row.reason="classification_unavailable";break;}
 if(identity.status==="not_review"){row.reason="metadata_not_review";continue;}
 const issue=identityIssue(identity,source);
 if(issue){row.reason=issue;continue;}
 const target=await resolveTarget(identity,source,process.env.TMDB_API_KEY);
 if(!target||target.medium!=="movie"||target.id!==693134||target.season!==null||target.episode!=null){row.reason="target_not_confirmed";continue;}
 row.reason="matched_for_pending_only";row.source={videoId:source.videoId,channelId:source.channelId,title:source.title,publishedAt:source.publishedAt};row.target=target;
 }catch{row.reason="provider_failure";break;}
}
const sealed=sealCapture(report,recipient);
await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_HISTORICAL2_PART:${i+1}/${chunks.length}:${chunks[i]}`);
console.log("Checked",report.checks.length,"pending-eligible exact matches",report.checks.filter(r=>r.reason==="matched_for_pending_only").length);
