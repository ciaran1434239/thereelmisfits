// Private read-only admin pagination. Fail instead of showing partial totals.
export async function readCoveragePages<T extends {id:string}>(
  load:(after:string|null,limit:number)=>PromiseLike<{data:T[]|null;error:unknown}>,
  limit=500,
  maxPages=200,
):Promise<T[]>{
  const rows:T[]=[];
  let after:string|null=null;
  for(let page=0;page<maxPages;page++){
    const {data,error}=await load(after,limit);
    if(error||!data||data.length>limit)throw Error("coverage page unavailable");
    // UUIDs returned in ascending order, with strict exclusive cursor.
    for(const row of data){
      if(typeof row.id!=="string"||!row.id||(after!==null&&row.id<=after))throw Error("coverage cursor invalid");
      rows.push(row);after=row.id;
    }
    if(data.length<limit)return rows;
  }
  throw Error("coverage limit reached");
}
