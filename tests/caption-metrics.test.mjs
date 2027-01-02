import test from "node:test";
import assert from "node:assert/strict";
import { emptyCaptionMetrics, recordCaptionMetrics, sanitizedCaptionMetrics } from "../lib/reviews/caption-metrics.ts";
import { automationSummary } from "../lib/reviews/automation.ts";
test("caption metrics record actual provider attempts, successes and timeout sources without transcript",()=>{
 const m=emptyCaptionMetrics(true);
 recordCaptionMetrics(m,{ok:true,transcript:"private source",format:"supadata_segments",attempts:2,captionChecks:[{provider:"rapidapi",attempts:1,outcome:"caption_timeout"},{provider:"supadata",attempts:1,outcome:"ok"}]});
 recordCaptionMetrics(m,{ok:false,reason:"caption_not_found",attempts:1,captionChecks:[{provider:"rapidapi",attempts:1,outcome:"caption_not_found"}]});
 assert.deepEqual(m,{sources:2,primaryRequests:2,primarySuccesses:0,primaryTimeouts:1,fallbackRequests:1,fallbackSuccesses:1,failedSources:1,cacheHits:0,fallbackConfigured:true});
 const summary=automationSummary("verify",{success:true,captionMetrics:{...m,extra:"private source"}},true);
 assert.deepEqual(summary.summary.captionMetrics,m);
 assert.ok(!JSON.stringify(summary).includes("private source"));
 assert.equal(sanitizedCaptionMetrics({...m,primaryRequests:"secret"}),undefined);
 assert.equal(sanitizedCaptionMetrics({...m,primaryRequests:10}),undefined);
});

test("cached sources count as successes without consuming provider requests; old logs still load",()=>{
 const m=emptyCaptionMetrics(false);
 recordCaptionMetrics(m,{ok:true,transcript:"hidden",format:"webvtt",attempts:0,captionChecks:[],captionCache:{status:"hit"}});
 assert.equal(m.cacheHits,1); assert.equal(m.sources,1); assert.equal(m.primaryRequests,0); assert.equal(m.failedSources,0);
 const {cacheHits,...old}=m; assert.equal(sanitizedCaptionMetrics(old).cacheHits,0);
});
