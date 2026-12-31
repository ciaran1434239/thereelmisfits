// Operational audit, not a blind benchmark. No database access;
// captions and verdict evidence are returned only in an encrypted report.
import {readFile,writeFile} from "node:fs/promises";
import {capture,sealCapture} from "./capture.mjs";
const PIN="60f2c78c19043a04020001736d30ceffc55190c4";
export async function audit(cases,env,ops) {
  const report={readOnly:true,cohort:"beta-audit-01",productionCommit:PIN,model:ops.model,independentlyHumanJudged:false,reports:[]};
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
      const r=await ops.candidate(c.source,c.transcript,{id:row.targetId,medium:"movie",season:null,episode:null,channelId:row.channelId},{ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY},ops.model,undefined,true,true);
      item.candidate=r;
      item.reason=r.kind==="error"?"engine_error":"evaluated";
      if(r.kind==="error")break;
    } catch {item.reason="engine_failure";break;}
  }
  return report;
}
if(import.meta.main){
  const {fetchVideoSource,fetchRecoveryTranscript}=await import("../../engine/lib/reviews/source.ts");
  const {inspectScopedCandidate,SCOPED_MODEL}=await import("../../engine/lib/reviews/scoped-candidate.ts");
  const cases=JSON.parse(await readFile(new URL("./beta-cases-01.json",import.meta.url),"utf8"));
  const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
  const result=await audit(cases,process.env,{video:fetchVideoSource,caption:fetchRecoveryTranscript,candidate:inspectScopedCandidate,model:SCOPED_MODEL});
  const sealed=sealCapture(result,recipient);
  await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
  const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
  for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_BETA_PART:${i+1}/${chunks.length}:${chunks[i]}`);
  console.log("Sources evaluated:",result.reports.filter(r=>r.reason==="evaluated").length,"of",cases.length);
  if(result.error)process.exitCode=1;
}
