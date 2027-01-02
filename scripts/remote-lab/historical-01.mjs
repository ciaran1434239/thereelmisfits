import {readFile,writeFile} from "node:fs/promises";
import {sealCapture,capture} from "./capture.mjs";
import {searchHistoricalFilm} from "./historical-search.ts";
import {fetchVideoSource,fetchRecoveryTranscript} from "../../engine/lib/reviews/source.ts";
import {inspectScopedCandidate,SCOPED_MODEL} from "../../engine/lib/reviews/scoped-candidate.ts";
const manifest=JSON.parse(await readFile(new URL("./historical-cases-01.json",import.meta.url),"utf8"));
const recipient=await readFile(new URL("./report-public.pem",import.meta.url));
const report={readOnly:true,cohort:"historical-01",productionCommit:"f5485bad736749627c6114d66b3b9b721b7899d2",search:null,tv:[]};
try{report.search=await searchHistoricalFilm(manifest.movie,manifest.channels,process.env.YOUTUBE_API_KEY);}catch{report.search={error:"search_unavailable"};}
for(const row of manifest.tv.slice(0,4)){
 const c=(await capture([row],process.env,{video:fetchVideoSource,caption:fetchRecoveryTranscript})).reports[0];
 const item={case:row,reason:c?.reason??"source_unavailable"};report.tv.push(item);
 if(c?.reason!=="captured"){if(["caption_access_denied","caption_rate_limited"].includes(item.reason))break;continue;}
 try{ const r=await inspectScopedCandidate(c.source,c.transcript,{id:row.targetId,medium:"tv",season:row.season,episode:null,channelId:row.channelId},{ai:process.env.OPENAI_API_KEY,tmdb:process.env.TMDB_API_KEY},SCOPED_MODEL,undefined,false,true);
 item.preview=r;item.reason=r.kind==="error"?"engine_error":"evaluated";
 if(r.kind==="error")break;
 }catch{item.reason="engine_failure";break;}
}
const sealed=sealCapture(report,recipient);
await writeFile("remote-lab-report.enc.json",JSON.stringify(sealed),{mode:0o600});
const chunks=Buffer.from(JSON.stringify(sealed)).toString("base64").match(/.{1,6000}/g)??[];
for(let i=0;i<chunks.length;i++)console.log(`REEL_LAB_HISTORICAL_PART:${i+1}/${chunks.length}:${chunks[i]}`);
console.log("Channels searched:",report.search?.searched?.length??0,"candidate sources:",report.search?.candidates?.length??0,"TV cases evaluated:",report.tv.filter(r=>r.reason==="evaluated").length);
