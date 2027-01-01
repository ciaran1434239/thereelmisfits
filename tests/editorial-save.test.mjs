import test from "node:test";
import assert from "node:assert/strict";
import { editorialSaveArgs } from "../lib/data/editorial-save.ts";
const input = { id:"2fe522e6-43d4-48b9-9b48-867c2ec6adcd", title:"  Top films  ", category_tags:["DRAMA"], is_featured:false, publish:false, entries:[] };
test("draft may be empty; publishing requires an entry",()=>{
  assert.equal(editorialSaveArgs(input).p_title,"Top films");
  assert.throws(()=>editorialSaveArgs({...input,publish:true}),/at least one/);
});
test("ranks are compacted and original UUID is preserved for a retry",()=>{
  const result=editorialSaveArgs({...input,publish:true,entries:[{movieTitle:"  A",movieId:12,moviePosterPath:"/x.jpg"},{movieTitle:""},{movieTitle:"B",movieId:null}]});
  assert.equal(result.p_id,input.id);
  assert.deepEqual(result.p_entries.map(x=>[x.rank,x.title,x.movie_id]),[[1,"A",12],[2,"B",null]]);
  assert.equal(result.p_entries[0].poster_url,"https://image.tmdb.org/t/p/w185/x.jpg");
});
test("bad metadata or malformed batches are rejected before database access",()=>{
  for (const patch of [{id:123},{title:""},{is_featured:"false"},{entries:null},{entries:[{}]},{entries:[{movieTitle:"A",movieId:"1"}]},{image_url:"javascript:alert(1)"},{entries:[{movieTitle:"A",customImageUrl:"data:text/html,x"}]},{category_tags:[123]}]) assert.throws(()=>editorialSaveArgs({...input,...patch}));
});
