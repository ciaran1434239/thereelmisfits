import test from "node:test";
import assert from "node:assert/strict";
import { buildChannelCoverage, matchesCoverage } from "../lib/reviews/channel-coverage.ts";
import { QUARANTINE_FILTER } from "../lib/data/review-integrity.ts";
const now=Date.parse("2027-01-02T12:00:00Z");
const roster=[
 {id:"a",content_types:["review"]},{id:"b",content_types:["review"]},
 {id:"c",content_types:["review"]},{id:"d",content_types:["gaming"]},
 {id:"e",content_types:["review"]},
];
const review=(id,extra={})=>({id,creator_id:"a",movie_id:1,show_id:null,game_id:null,season_number:null,episode_number:null,recommend:true,quality_status:"legacy",is_neutral:false,posted_at:"2026-12-20",...extra});
const scan=(id,extra={})=>({creator_id:id,last_attempt_at:null,last_complete_at:null,failed:false,pending:0,...extra});
test("coverage deduplicates film verdicts, excludes unsafe and unscored rows, and separates verified from legacy",()=>{
 const rows=[
  review("1",{posted_at:"2026-11-01"}),review("2",{quality_status:"verified",recommend:false}),
  review("3",{movie_id:2,posted_at:"2026-01-01"}),
  review("4",{movie_id:3,quality_status:"pending",recommend:null}),
  review("5",{movie_id:4,quality_status:"needs_review"}),
  review("6",{movie_id:5,show_id:10}),review("7",{movie_id:6,episode_number:1}),
  review("8",{movie_id:7,season_number:1}),review("9",{movie_id:8,is_neutral:true}),
  review("10",{movie_id:9,recommend:null}),
  review(QUARANTINE_FILTER.slice(1,-1).split(",")[0],{movie_id:11}),
  review("11",{creator_id:"d",movie_id:10}),
  review("12",{creator_id:"b",movie_id:1,posted_at:"2026-12-30"}),
  review("13",{creator_id:"b",movie_id:2,posted_at:"2030-01-01"}),
 ];
 const {summary,channels}=buildChannelCoverage(roster,rows,[scan("a",{last_attempt_at:"2027-01-01",last_complete_at:"2027-01-01",pending:4}),scan("b"),scan("c",{last_attempt_at:"2027-01-01",failed:true})],now);
 assert.equal(summary.channels,4);
 assert.equal(summary.films,4);
 assert.equal(summary.verifiedFilms,1);
 assert.equal(summary.recentFilms,2);
 assert.equal(summary.filmContributors,2);
 assert.equal(summary.recentContributors,2);
 assert.equal(summary.verifiedContributors,1);
 assert.equal(summary.pendingFilms,1);assert.equal(summary.withheldFilms,1);
 assert.equal(summary.scanned,1);assert.equal(summary.incomplete,1);assert.equal(summary.notScanned,1);assert.equal(summary.unknownScans,1);
 assert.equal(summary.uninspectedUploads,null);
 const get=id=>channels.find(c=>c.id===id);
 assert.equal(matchesCoverage(get("a"),"verified"),true);
 assert.equal(matchesCoverage(get("b"),"legacy-only"),true);
 assert.equal(matchesCoverage(get("c"),"no-films"),true);
 assert.equal(matchesCoverage(get("e"),"not-scanned"),false);
 assert.equal(matchesCoverage(undefined,"no-films"),false);
 assert.equal(matchesCoverage(get("b"),"not-scanned"),true);
});
test("TV only counts latest verified exact scopes and keeps legacy rows separate from films",()=>{
 const tv=(id,extra)=>review(id,{movie_id:null,show_id:5,...extra});
 const rows=[
  tv("1",{quality_status:"legacy"}),
  tv("2",{quality_status:"verified",season_number:1}),
  tv("3",{quality_status:"verified",season_number:1,recommend:null,is_neutral:true,posted_at:"2026-12-21"}),
  tv("4",{quality_status:"verified",season_number:1,episode_number:2,recommend:false}),
  tv("5",{quality_status:"verified",season_number:null,episode_number:2}),
  tv("6",{quality_status:"verified",season_number:2,recommend:null,is_neutral:false}),
  tv("7",{quality_status:"verified",season_number:2,creator_id:"b"}),
 ];
 const result=buildChannelCoverage(roster,rows,roster.map(c=>scan(c.id)),now);
 assert.equal(result.summary.films,0);assert.equal(result.summary.legacyTvRows,1);
 assert.equal(result.summary.verifiedTvScopes,3);
 assert.equal(result.summary.uninspectedUploads,0);
});
test("latest eligible legacy verdict is not represented as a verified contribution",()=>{
 const rows=[review("1",{quality_status:"verified",posted_at:"2026-12-20"}),review("2",{posted_at:"2026-12-21"})];
 const {summary}=buildChannelCoverage(roster,rows,[],now);
 assert.equal(summary.films,1);assert.equal(summary.verifiedFilms,0);
});
test("coverage paginates beyond provider default and refuses partial or repeated data",async()=>{
 const {readCoveragePages}=await import("../lib/reviews/coverage-pagination.ts");
 const rows=Array.from({length:1301},(_,i)=>({id:String(i).padStart(5,"0")}));
 let calls=0;
 assert.deepEqual(await readCoveragePages(async(after,limit)=>{
   calls++;
   return {data:rows.filter(r=>after===null||r.id>after).slice(0,limit),error:null};
 }),rows);
 assert.equal(calls,3);
 await assert.rejects(()=>readCoveragePages(async(after,limit)=>({data:after?null:rows.slice(0,limit),error:after?"outage":null})));
 await assert.rejects(()=>readCoveragePages(async(after,limit)=>({data:rows.slice(0,limit),error:null})));
 await assert.rejects(()=>readCoveragePages(async(after,limit)=>({data:rows.filter(r=>after===null||r.id>after).slice(0,limit),error:null}),500,1));
});
