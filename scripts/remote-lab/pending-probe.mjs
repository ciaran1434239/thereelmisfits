// One bounded read-only operational verification batch using the production
// evaluator and fresh source evidence. Candidate is diagnostic on held cases.
import {readFile,writeFile} from "node:fs/promises";
import {capture,sealCapture} from "./capture.mjs";
const PIN="2800668e64d694ba54ad26664cb17a0b4f3d3ce5";
export async function probe(cases,env,ops) {
  const report={readOnly:true,cohort:"pending-probe-01",productionCommit:PIN,models:ops.models,reports:[]};
  if(!Array.isArray(cases)||cases.length<1||cases.length>4||new Set(cases.map(r=>r.videoId)).size!==cases.length||!cases.every(r=>r.medium==="movie"&&r.season===null)){report.error="invalid_manifest";return report;}
  if(!env.OPENAI_API_KEY||!env.TMDB_API_KEY){report.error="missing_model_configuration";return report;}
  for(const row of cases){
    const c=(await capture([row],env,{video:ops.video,caption:ops.caption})).reports[0];
    const item={case:row,reason:c?.reason??"source_unavailable"};report.reports.push(item);
    if(c?.reason!=="captured"){
      if(["caption_access_denied","caption_rate_limited"].includes(item.reason))break;
      continue;
    }
    Object.assign(item,{source:c.source,transcript:c.transcript,sourceSha256:c.sourceSha256});
    try{
      const stored={id:row.targetId,medium:"movie",season:null,episode:null,channelId:row.channelId};
      const keys={ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY};
      const r=await ops.current(c.source,c.transcript,stored,keys);
      item.current=r;item.reason=r.kind==="error"?"engine_error":"evaluated";
      if(r.kind==="error")break;
      if(r.kind==="held"){
        const candidate=await ops.candidate(c.source,c.transcript,stored,keys,ops.models.candidate,undefined,true,true);
        item.candidate=candidate;
        if(candidate.kind==="error"){item.reason="candidate_error";break;}
      }
    } catch {item.reason="engine_failure";break;}
  }
  return report;
}
if(import.meta.main){
  const {fetchVideoSource,fetchRecoveryTranscript}=await import("../../engine/lib/reviews/source.ts");
  const {evaluateIncomingReview}=await import("../../engine/lib/reviews/evaluate.ts");
  const {inspectScopedCandidate,SCOPED_MODEL}=await import("../../engine/lib/reviews/scoped-candidate.ts");
  const {DEFAULT_MODEL}=await import("../../engine/lib/reviews/policy.ts");
  const cases=JSON.parse(await readFile(new URL("./pending-cases-01.json",import.meta.url),"utf8"));
  const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
  const result=await probe(cases,process.env,{video:fetchVideoSource,caption:fetchRecoveryTranscript,current:evaluateIncomingReview,candidate:inspectScopedCandidate,models:{current:DEFAULT_MODEL,candidate:SCOPED_MODEL}});
  const sealed=sealCapture(result,recipient);
  await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
  const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
  for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_PENDING_PART:${i+1}/${chunks.length}:${chunks[i]}`);
  console.log("Sources evaluated:",result.reports.filter(r=>r.reason==="evaluated").length,"of",cases.length);
  if(result.error)process.exitCode=1;
}
