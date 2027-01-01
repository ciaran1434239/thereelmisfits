import test from "node:test";
import assert from "node:assert/strict";
import {localPreflight,localWorkerEnv,requiredCredentials} from "../scripts/local-ingestion.mjs";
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
