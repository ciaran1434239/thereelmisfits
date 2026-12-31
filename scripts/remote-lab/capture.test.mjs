import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,privateDecrypt,createDecipheriv,createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import {capture,sealCapture} from "./capture.mjs";
const row={videoId:"abcdefghijk",channelId:"UCabcdefghijklmnopqrstuv",medium:"movie",targetId:1,season:null};
const env={YOUTUBE_API_KEY:"fake",RAPIDAPI_KEY:"fake"};
test("source-only capture has a digest, no model output, and refuses wrong channel",async()=>{
 const source={channelId:row.channelId,thumbnailUrl:"https://example.test/thumbnail"};
 const transcript="Synthetic evidence from a long enough fixture for an actual test.";
 const report=await capture([row],env,{video:async()=>source,caption:async()=>({ok:true,transcript})});
 assert.equal(report.reports[0].reason,"captured");
 assert.equal(report.reports[0].sourceSha256,createHash("sha256").update(transcript).digest("hex"));
 assert.equal(report.modelOutputsIncluded,false);
 const wrong=await capture([row],env,{video:async()=>({...source,channelId:"other"}),caption:async()=>{throw Error("must not fetch");}});
 assert.equal(wrong.reports[0].reason,"video_metadata_or_channel_unverified");
});
test("private evidence survives authenticated encryption and compression, not plaintext",()=>{
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const report={evidence:"Sensitive synthetic caption text."};
 const sealed=sealCapture(report,publicKey);
 assert(!JSON.stringify(sealed).includes(report.evidence));
 const key=privateDecrypt({key:privateKey,oaepHash:"sha256"},Buffer.from(sealed.key,"base64"));
 const d=createDecipheriv("aes-256-gcm",key,Buffer.from(sealed.iv,"base64"));d.setAuthTag(Buffer.from(sealed.tag,"base64"));
 assert.deepEqual(JSON.parse(gunzipSync(Buffer.concat([d.update(Buffer.from(sealed.ciphertext,"base64")),d.final()]))),report);
});
