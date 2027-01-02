import { readFile } from "node:fs/promises";
import { randomBytes, createCipheriv, publicEncrypt, constants } from "node:crypto";
import { discoverChannelPlaylists, filmIntakePriority } from "../../lib/reviews/discovery.ts";
export async function probe(ids,key,discover=discoverChannelPlaylists,now=Date.now()){
  if(!key||ids.length>41||new Set(ids).size!==ids.length||!ids.every(id=>/^UU[\w-]{22}$/.test(id)))return {error:"invalid_config"};
  const scans=await discover(ids,key,2,now-7*86400000,now+85_000);
  const rows=ids.map(id=>{
    const s=scans.get(id);
    const uploads=(s?.candidates??[]).filter(v=>Date.parse(v.publishedAt??"")<=now);
    const priorities={film:0,review:0,other:0,background:0};
    for(const v of uploads){const tier=filmIntakePriority(v);if(tier!=="due")priorities[tier]++;}
    return {playlist:id,pages:s?.pagesRead??0,complete:!!s?.complete,failed:!!s?.failed,
      discovered:(s?.discovered??[]).filter(v=>Date.parse(v.publishedAt??"")<=now).length,
      unknown:s?.dateUnknown?.length??0,priorities,candidates:uploads};
  });
  const summary={channels:rows.length,read:rows.filter(r=>r.pages>0).length,
    complete:rows.filter(r=>r.complete&&!r.failed).length,failed:rows.filter(r=>r.failed).length,
    pages:rows.reduce((n,r)=>n+r.pages,0),withCandidates:rows.filter(r=>r.candidates.length>0).length,
    withExplicitReview:rows.filter(r=>r.priorities.film+r.priorities.review>0).length,
    discovered:rows.reduce((n,r)=>n+r.discovered,0),unknown:rows.reduce((n,r)=>n+r.unknown,0),
    priorities:Object.fromEntries(["film","review","other","background"].map(k=>[k,rows.reduce((n,r)=>n+r.priorities[k],0)]))};
  return {readOnly:true,asOf:new Date(now).toISOString(),summary,rows};
}
if(import.meta.main){
 const ids=JSON.parse(await readFile(new URL("./roster.json",import.meta.url),"utf8"));
 const report=await probe(ids,process.env.YOUTUBE_API_KEY);
 const key=randomBytes(32),iv=randomBytes(12);
 const cipher=createCipheriv("aes-256-gcm",key,iv);
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(report),"utf8"),cipher.final()]);
 const pub=await readFile(new URL("./report-public.pem",import.meta.url));
 const sealed={key:publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key).toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),ciphertext:ciphertext.toString("base64")};
 const encoded=Buffer.from(JSON.stringify(sealed),"utf8").toString("base64");
 for(let start=0;start<encoded.length;start+=8000){
   console.log("ROSTER_DISCOVERY_CHUNK:"+String(start/8000)+":"+encoded.slice(start,start+8000));
 }
 if(report.error)process.exitCode=1;
}
