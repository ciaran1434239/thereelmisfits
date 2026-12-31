// Laboratory only; no database key or write path. Locked source hashes prevent
// changed captions from entering a previously source-judged comparison.
import {readFile,writeFile} from "node:fs/promises";
import {capture,sealCapture} from "./capture.mjs";
const PIN="eb6264547c164f716d1fc8b377e368f3c81359df";
function reduced(r) {
  const t=r.target,v=r.result,i=r.inspection;
  return {kind:r.kind,reason:r.reason??null,
    target:t?{id:t.id,title:t.title,medium:t.medium,season:t.season,episode:t.episode??null}:null,
    result:v?{recommend:v.recommend,isNeutral:v.isNeutral??false,snippet:v.snippet??null,verdictEvidence:v.verdictEvidence??null}:null,
    inspection:i?{identity:i.identity,scopeChanged:i.scopeChanged,targetChanged:i.targetChanged,verdict:i.verdict,ratingProfile:i.ratingProfile,verdictEvidence:i.verdictEvidence,ratingEvidence:i.ratingEvidence}:null};
}
export async function compare(cases,env,ops) {
  const report={readOnly:true,cohort:"blind-source-03",productionCommit:PIN,independentlyHumanJudged:false,models:ops.models,reports:[]};
  if(!Array.isArray(cases)||cases.length<1||cases.length>4||new Set(cases.map(r=>r.videoId)).size!==cases.length||!cases.every(r=>/^[a-f0-9]{64}$/.test(r.sourceSha256))){report.error="invalid_locked_manifest";return report;}
  if(!env.OPENAI_API_KEY||!env.TMDB_API_KEY){report.error="missing_model_configuration";return report;}
  for(const row of cases) {
    const item={videoId:row.videoId,reason:"not_checked"};report.reports.push(item);
    try {
      const result=await capture([row],env,{video:ops.video,caption:ops.caption});
      const c=result.reports[0];
      if(c?.reason!=="captured"){item.reason=c?.reason??result.error;continue;}
      item.sourceSha256=c.sourceSha256;
      if(c.sourceSha256!==row.sourceSha256){item.reason="source_digest_changed";continue;}
      const stored={id:row.targetId,medium:row.medium,season:row.season,episode:null,channelId:row.channelId};
      const keys={ai:env.OPENAI_API_KEY,tmdb:env.TMDB_API_KEY};
      const current=await ops.current(c.source,c.transcript,stored,keys);
      item.current=reduced(current);
      if(current.kind==="error"){item.reason="current_engine_error";break;}
      const candidate=await ops.candidate(c.source,c.transcript,stored,keys,ops.models.candidate,undefined,true,true);
      item.candidate=reduced(candidate);
      item.reason=candidate.kind==="error"?"candidate_engine_error":"comparison_complete";
      if(candidate.kind==="error")break;
    } catch {item.reason="unexpected_provider_or_engine_failure";break;}
  }
  return report;
}
if(import.meta.main) {
  const {fetchVideoSource,fetchRecoveryTranscript}=await import("../../engine/lib/reviews/source.ts");
  const {evaluateIncomingReview}=await import("../../engine/lib/reviews/evaluate.ts");
  const {inspectScopedCandidate,SCOPED_MODEL}=await import("../../engine/lib/reviews/scoped-candidate.ts");
  const {DEFAULT_MODEL}=await import("../../engine/lib/reviews/policy.ts");
  const cases=JSON.parse(await readFile(new URL("./locked-cases-03.json",import.meta.url),"utf8"));
  const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
  const report=await compare(cases,process.env,{video:fetchVideoSource,caption:fetchRecoveryTranscript,current:evaluateIncomingReview,candidate:inspectScopedCandidate,models:{current:DEFAULT_MODEL,candidate:SCOPED_MODEL}});
  const sealed=sealCapture(report,recipient);
  await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
  const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
  for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_COMPARE_PART:${i+1}/${chunks.length}:${chunks[i]}`);
  console.log("Compared:",report.reports.filter(r=>r.reason==="comparison_complete").length,"of",cases.length);
  if(report.error)process.exitCode=1;
}
