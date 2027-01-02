import test from "node:test";
import assert from "node:assert/strict";
import {localPreflight,localWorkerEnv,requiredCredentials,isolatedProject} from "../scripts/local-ingestion.mjs";
import { mkdtemp, mkdir, rm, lstat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fetchCachedRecoveryTranscript, scheduledCaptionDirectory } from "../lib/reviews/caption-cache.ts";
import {launchAgentPlist} from "../scripts/install-local-ingestion.mjs";
test("local preflight requires every existing provider and server credential without printing values",()=>{
  assert.deepEqual(localPreflight({}),requiredCredentials);
  assert.deepEqual(localPreflight(Object.fromEntries(requiredCredentials.map(k=>[k,"fixture"]))),[]);
});
test("local worker uses a temporary token, isolated build, and overrides disabled env",()=>{
  const result=localWorkerEnv({REEL_INGESTION_ENABLED:"false",REEL_INGESTION_TOKEN:"old"},"ephemeral");
  assert.equal(result.REEL_INGESTION_ENABLED,"true");
  assert.equal(result.REEL_INGESTION_TOKEN,"ephemeral");
  assert.equal(result.NEXT_DIST_DIR,".next-ingestion-runner");
});
test("launch agent is explicit, does not run at load, and stores paths not secrets",()=>{
  const plist=launchAgentPlist({project:"/tmp/films & things",node:"/bin/node",logs:"/tmp/logs"});
  assert.match(plist,/<key>RunAtLoad<\/key><false\/>/);
  assert.match(plist,/films &amp; things/);
  assert.equal((plist.match(/<key>Hour<\/key>/g)||[]).length,4);
  assert.ok(plist.includes("--env-file="));
  assert.ok(!plist.includes("REEL_INGESTION_TOKEN"));
});

test("isolated worker reuses actual private project cache across temporary server lifetimes",async t=>{
 const project=await mkdtemp(join(tmpdir(),"reel-worker-cache-"));
 t.after(()=>rm(project,{recursive:true,force:true}));
 await mkdir(join(project,"node_modules"));
 const env=localWorkerEnv({REEL_CAPTION_CACHE_DIR:"/untrusted"},"token",project);
 const directory=scheduledCaptionDirectory(env.REEL_CAPTION_CACHE_DIR);
 assert.equal(directory,join(project,".review-cache-private"));
 assert.equal(scheduledCaptionDirectory("relative/.review-cache-private"),undefined);
 assert.equal(scheduledCaptionDirectory("/tmp/other"),undefined);
 const one=isolatedProject(project);
 t.after(()=>rm(one,{recursive:true,force:true}));
 assert.equal((await lstat(directory)).isSymbolicLink(),false);
 let calls=0;
 const retrieve=async()=>{calls++;return {ok:true,transcript:"A sufficiently long synthetic transcript for testing re-use in a new worker.",format:"webvtt",attempts:1,captionChecks:[{provider:"rapidapi",attempts:1,outcome:"ok"}]}};
 const run=()=>fetchCachedRecoveryTranscript("abcdefghijk","channel","secret",undefined,{directory,retrieve});
 assert.equal((await run()).captionCache.status,"saved");
 await rm(one,{recursive:true,force:true});
 const two=isolatedProject(project);t.after(()=>rm(two,{recursive:true,force:true}));
 assert.equal((await run()).captionCache.status,"hit");
 assert.equal(calls,1);
});
