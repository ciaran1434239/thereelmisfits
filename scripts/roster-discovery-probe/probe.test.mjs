import test from "node:test";
import assert from "node:assert/strict";
import { probe } from "./probe.mjs";
const now=Date.parse("2027-01-02");
const ids=["UUabcdefghijklmnopqrstuv","UUabcdefghijklmnopqrstuw"];
test("bounded read-only candidate scan preserves unknown and failed channels",async()=>{
 const r=await probe(ids,"key",async (p,k,pages,cutoff,deadline)=>{
   assert.deepEqual(p,ids);assert.equal(pages,2);assert.equal(cutoff,now-7*86400000);assert.equal(deadline,now+85000);
   const v={id:"abcdefghijk",title:"Example Movie Review",publishedAt:"2027-01-01"};
   return new Map([[ids[0],{pagesRead:1,complete:true,failed:false,discovered:[v],candidates:[v],dateUnknown:["x"]}],[ids[1],{pagesRead:0,complete:false,failed:true}]]);
 },now);
 assert.equal(r.summary.read,1);assert.equal(r.summary.failed,1);assert.equal(r.summary.priorities.film,1);assert.equal(r.summary.unknown,1);
});
test("missing key or duplicate playlist never calls provider",async()=>{
 const reject=()=>{throw Error("unexpected call")};
 assert.equal((await probe(ids,"",reject)).error,"invalid_config");
 assert.equal((await probe([ids[0],ids[0]],"key",reject)).error,"invalid_config");
});
