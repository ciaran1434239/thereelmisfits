'use client';
import { ScopePreviewButton } from './scope-preview';
import { useEffect, useState } from 'react';
import { tvScopeHint } from '@/lib/reviews/tv-scope-hint';
import { ArrowLeft, ArrowRight, ArrowUpRight, Search } from 'lucide-react';
import { api, AuditReport, humanReason, jsonBody, qualityTitles, verdictText, type Creator, type EngineResult, type Quality } from './review-desk';

type Movie = { id: number; title: string; release_date?: string | null; first_air_date?: string | null };
type Review = {
  id:string; title:string; snippet:string|null; score:number|null; recommend:boolean|null; is_manual_override:boolean;
  quality_status:Exclude<Quality,'all'>; quality_audit:{reason?:string;model?:string;checkedAt?:string;verdictEvidence?:string}|null;
  posted_at:string; youtube_video_id:string; season_number:number|null; episode_number:number|null; is_neutral:boolean;
  movies:Movie|null; shows:Movie|null; games:Movie|null;
  creators:{id:string;name:string;avatar_url:string|null}|null;
};
type Target = Movie & {type:'movie'|'show'};
const PAGE=20;
export function ReviewLibrary({creators,initialQuality,initialId,onChanged,onAdd}:{
  creators:Creator[];initialQuality:Quality;initialId?:string;onChanged:()=>void;onAdd:()=>void;
}) {
  const [quality,setQuality]=useState<Quality>(initialQuality);
  const [focusId,setFocusId]=useState(initialId??'');
  const [channel,setChannel]=useState('');
  const [medium,setMedium]=useState('all');
  const [input,setInput]=useState('');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState<Review[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  const [expanded,setExpanded]=useState(initialId??'');
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setError('');
    const params=new URLSearchParams({limit:String(PAGE),offset:String(page*PAGE),quality});
    if(channel)params.set('creator_id',channel);
    if(medium!=='all')params.set('medium',medium);
    if(search)params.set('search',search);
    if(focusId)params.set('id',focusId);
    api<{reviews:Review[];total:number}>('/api/admin/reviews?'+params).then(data=>{
      if(!cancelled){setRows(data.reviews??[]);setTotal(data.total??0);}
    }).catch(e=>{if(!cancelled)setError(e.message)}).finally(()=>{if(!cancelled)setLoading(false)});
    return()=>{cancelled=true};
  },[quality,channel,medium,search,page,focusId,version]);
  function refresh(){setVersion(v=>v+1);onChanged();}
  function reset(){setPage(0);setFocusId('');}
  return <div className="rd-stack">
    <div className="rd-section-head"><div><h2>Review library</h2><p>Search source videos and inspect, correct or withhold individual reviews.</p></div><button className="rd-button primary" onClick={onAdd}>+ Add a review</button></div>
    <div className="rd-library-filters">
      <form className="rd-search" onSubmit={e=>{e.preventDefault();reset();setSearch(input.trim())}}><input aria-label="Search video titles" placeholder="Search YouTube video titles…" value={input} onChange={e=>setInput(e.target.value)}/><button className="rd-button" type="submit"><Search size={16}/> Search</button></form>
      <label>Status<select value={quality} onChange={e=>{setQuality(e.target.value as Quality);reset()}}>{Object.entries(qualityTitles).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label>Media<select value={medium} onChange={e=>{setMedium(e.target.value);reset()}}><option value="all">All media</option><option value="tv">TV only</option><option value="movie">Movies only</option></select></label>
      <label>Critic<select value={channel} onChange={e=>{setChannel(e.target.value);reset()}}><option value="">All critics</option>{creators.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    </div>
    {focusId && <div className="rd-callout">Showing the review selected from the audit. <button className="rd-link" onClick={()=>{setFocusId('');setExpanded('')}}>Show all results</button></div>}
    {quality==='needs_review' && <p className="rd-callout">These reviews are excluded from public scores. The stored verdict and quote are historical, not published.</p>}
    {quality==='legacy' && <p className="rd-callout">These older automatic verdicts have not passed the new evidence checks yet.</p>}
    {error && <p className="rd-error" role="alert">{error}</p>}
    <div className="rd-list-header"><strong>{loading?'Loading reviews…':total.toLocaleString('en-IE')+(total===1?' review':' reviews')}</strong><button className="rd-button quiet" onClick={refresh}>Refresh</button></div>
    {!loading && !rows.length && !error && <p className="rd-empty">No reviews match these filters.</p>}
    <div className="rd-library">
      {!loading && rows.map(r=><ReviewRow key={r.id} review={r} expanded={expanded===r.id} toggle={()=>setExpanded(expanded===r.id?'':r.id)} refresh={refresh}/>)}
    </div>
    {total>PAGE && <nav className="rd-pagination" aria-label="Review pages"><button className="rd-button quiet" disabled={page===0||loading} onClick={()=>{setPage(p=>p-1);setExpanded('')}}><ArrowLeft size={16}/> Previous</button><span>{page*PAGE+1}–{Math.min(total,(page+1)*PAGE)} of {total}</span><button className="rd-button quiet" disabled={(page+1)*PAGE>=total||loading} onClick={()=>{setPage(p=>p+1);setExpanded('')}}>Next <ArrowRight size={16}/></button></nav>}
  </div>
}
function ReviewRow({review:r,expanded,toggle,refresh}:{review:Review;expanded:boolean;toggle:()=>void;refresh:()=>void}) {
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [audit,setAudit]=useState<EngineResult|null>(null);
  const [editing,setEditing]=useState(false);
  const [term,setTerm]=useState('');
  const [targets,setTargets]=useState<Target[]>([]);
  const [target,setTarget]=useState<Target|null>(null);
  const [season,setSeason]=useState('');
  const [scope,setScope]=useState(r.episode_number?'episode':r.season_number?'season':'');
  const [scopeSeason,setScopeSeason]=useState(String(r.season_number??''));
  const [scopeEpisode,setScopeEpisode]=useState(String(r.episode_number??''));
  const [evidence,setEvidence]=useState('');
  function confirmScoped(verdict:string){
    if(r.shows&&(!scope||(scope!=='series'&&!/^[1-9]\d*$/.test(scopeSeason))||(scope==='episode'&&!/^[1-9]\d*$/.test(scopeEpisode)))){setError('Select the exact series, season or episode reviewed.');return;}
    if(evidence.trim().length<15){setError('Enter brief evidence from the original video (15 characters minimum).');return;}
    if(!confirm('Publish this verified scope and verdict? The old quotation will be retained in the audit history, not displayed.'))return;
    action('scope',async()=>{await api('/api/admin/review-scope',jsonBody({id:r.id,verdict,confirmIdentity:true,evidence,season_number:r.shows&&scope!=='series'?Number(scopeSeason):null,episode_number:r.shows&&scope==='episode'?Number(scopeEpisode):null}));refresh()});
  }
  const matched=r.movies??r.shows??r.games;
  const year=(matched?.release_date??matched?.first_air_date??'').slice(0,4);
  const medium=r.movies?'Movie':r.shows?'TV series':r.games?'Game':'Unmatched';
  const status=r.quality_status==='legacy'&&r.recommend===null?'pending':r.quality_status;
  const statusTone=status==='verified'?'good':status==='needs_review'?'warn':'';
  const scopeHint=tvScopeHint(r.title,!!r.shows);
  async function action(label:string,fn:()=>Promise<void>){setBusy(label);setError('');try{await fn()}catch(e){setError(e instanceof Error?e.message:'Request failed')}finally{setBusy('')}}
  function changeVerdict(recommend:boolean|null){
    const yes=recommend===null?confirm('Withhold this review from public results? Its existing score and quotation will be retained.'):confirm('Have you watched the original video and confirmed that it reviews this exact title/version (and season, if relevant) and that this is the critic’s overall conclusion?');
    if(!yes)return;
    action('verdict',async()=>{await api('/api/admin/score-review',jsonBody({id:r.id,recommend,confirmIdentity:true}));refresh()});
  }
  function clearQuote(){if(!confirm('Remove this quotation from the public review? The verdict and score will not change.'))return;action('quote',async()=>{await api('/api/admin/reviews',{...jsonBody({id:r.id,action:'clear_snippet'}),method:'PATCH'});refresh()})}
  function auditOne(luna=false){if(!confirm((luna?'Run the experimental Luna evidence inspection for this one review?':'Run the AI evidence checks for this review?')+' This uses API credits and does not change the stored record.'))return;action('audit',async()=>setAudit(await api<EngineResult>('/api/backfill?audit=true&id='+encodeURIComponent(r.id)+(luna?'&engine=luna-inspection':''))))}
  function searchTargets(e:React.FormEvent){e.preventDefault();if(!term.trim())return;setTarget(null);setTargets([]);action('search',async()=>{
    const [m,s]=await Promise.all([api('/api/admin/search-content?type=movie&q='+encodeURIComponent(term)),api('/api/admin/search-content?type=show&q='+encodeURIComponent(term))]);
    setTargets([...(m.results??[]).map((x:any)=>({...x,type:'movie'})),...(s.results??[]).map((x:any)=>({...x,title:x.name,type:'show'}))]);
  })}
  function correctMatch(){
    if(!target||target.type==='show'&&!season.trim())return;
    if(target.type==='show'&&season!=='whole'&&(!/^\d+$/.test(season)||Number(season)<=0)){setError('Enter a positive season number, or choose whole series.');return;}
    if(!confirm('Confirm that the original video reviews this exact production. The old verdict will remain withheld until you confirm it separately.'))return;
    action('match',async()=>{await api('/api/admin/reviews',{...jsonBody({id:r.id,...(target.type==='movie'?{movie_id:target.id}:{show_id:target.id,season_number:season==='whole'?null:Number(season)}),confirmIdentity:true}),method:'PATCH'});setEditing(false);refresh()})
  }
  return <article className="rd-review">
    <div className="rd-review-summary">
      <a className="rd-thumb" href={'https://www.youtube.com/watch?v='+encodeURIComponent(r.youtube_video_id)} target="_blank" rel="noreferrer" aria-label="Watch source video"><span>Watch source</span><img loading="lazy" src={'https://i.ytimg.com/vi/'+encodeURIComponent(r.youtube_video_id)+'/mqdefault.jpg'} alt="" onError={e=>{e.currentTarget.style.display="none"}}/></a>
      <div className="rd-review-main"><div className="rd-review-title">{r.title}</div><div className="rd-muted">{r.creators?.name??'Unknown critic'} · {r.posted_at?new Date(r.posted_at).toLocaleDateString('en-IE'):''}</div><div className="rd-matched"><span>Matched to:</span> {matched?.title??'No title'} {year&&'('+year+')'} · {medium}{r.season_number?' · Season '+r.season_number:''}{r.episode_number?' · Episode '+r.episode_number:''}</div></div>
      <div className="rd-review-state"><span className={'rd-badge '+statusTone}>{qualityTitles[status]??status}</span>{scopeHint&&<span className="rd-badge warn">{scopeHint}</span>}<span className={r.recommend===true?'rd-positive':r.recommend===false?'rd-negative':'rd-muted'}>{r.recommend!==null?verdictText(r.recommend):r.is_neutral?'Mixed / neutral':'Unscored'}{status==='needs_review'&&r.recommend!==null?' (stored)':''}</span></div>
      <button className="rd-button quiet" aria-expanded={expanded} onClick={toggle}>{expanded?'Close':'Inspect'}</button>
    </div>
    {expanded && <div className="rd-review-detail">
      {scopeHint&&<p className="rd-callout">Check the actual video scope before confirming a season or series verdict. A title hint is not proof of a mismatch.</p>}
      <div className="rd-detail-info"><div><small>Stored quotation</small><p>{r.snippet?'“'+r.snippet+'”':'No quotation'}</p></div><div><small>Quality evidence</small><p>{r.quality_audit?.reason?humanReason(r.quality_audit.reason):'No evidence record from the new engine'}</p>{r.is_manual_override&&<p>Manually managed · automatic scoring disabled</p>}{r.quality_audit?.model&&<p>{r.quality_audit.model}</p>}{r.quality_audit?.verdictEvidence&&<p>“{r.quality_audit.verdictEvidence}”</p>}</div></div>
      <div className="rd-actions"><a className="rd-button" target="_blank" rel="noreferrer" href={'https://www.youtube.com/watch?v='+encodeURIComponent(r.youtube_video_id)}>Watch original video <ArrowUpRight size={14}/></a>
        <button className="rd-button quiet" disabled={!!busy||r.is_manual_override} onClick={()=>auditOne()}>{busy==='audit'?'Auditing…':'Audit this review (read-only)'}</button>{process.env.NODE_ENV==='development'&&<button className="rd-button quiet" disabled={!!busy||r.is_manual_override} onClick={()=>auditOne(true)}>Inspect with Luna</button>}
        <button className="rd-button quiet" disabled={!!busy||!r.snippet} onClick={clearQuote}>Remove bad quote</button>
        <button className="rd-button quiet" disabled={!!busy||status==='needs_review'} onClick={()=>changeVerdict(null)}>Withhold</button>
      </div>
      {process.env.NODE_ENV==='development'&&!r.is_manual_override&&<ScopePreviewButton id={r.id}/>}
      {audit && <div className="rd-outcome">{audit.reports?.length?audit.reports.map((report,i)=><AuditReport key={i} report={report} showOpen={false}/>):<p>No eligible automatic review found.</p>}</div>}
      <details className="rd-corrections"><summary>Correct match or confirm a verdict manually</summary>
        <p>Only publish after watching the original. Confirm a single exact scope; videos covering multiple episodes or productions should stay withheld.</p>
        <div className="rd-actions"><button className="rd-button good" disabled={!!busy||!matched||!!r.shows||r.is_neutral} onClick={()=>changeVerdict(true)}>Confirm recommends</button><button className="rd-button bad" disabled={!!busy||!matched||!!r.shows||r.is_neutral} onClick={()=>changeVerdict(false)}>Confirm skips it</button><button className="rd-button" disabled={!!busy} onClick={()=>setEditing(v=>!v)}>{editing?'Cancel match correction':'Correct film / TV match'}</button></div>
        {process.env.NODE_ENV==='development'&&matched&&<div className="rd-match-panel">
          <h3>Confirm exact scope and verdict</h3>
          {r.shows&&<><label>Review covers <select value={scope} onChange={e=>setScope(e.target.value)}><option value="">Select scope</option><option value="series">Whole series</option><option value="season">Full season</option><option value="episode">Single episode</option></select></label>
          {scope&&scope!=='series'&&<label>Season number <input type="number" min="1" value={scopeSeason} onChange={e=>setScopeSeason(e.target.value)}/></label>}
          {scope==='episode'&&<label>Episode number <input type="number" min="1" value={scopeEpisode} onChange={e=>setScopeEpisode(e.target.value)}/></label>}</>}
          <label>Evidence from original video <textarea maxLength={500} value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="What did the critic actually review and conclude?"/></label>
          <div className="rd-actions"><button className="rd-button good" disabled={!!busy} onClick={()=>confirmScoped('recommend')}>Recommends</button><button className="rd-button" disabled={!!busy} onClick={()=>confirmScoped('neutral')}>Mixed / neutral</button><button className="rd-button bad" disabled={!!busy} onClick={()=>confirmScoped('skip')}>Skip it</button></div>
        </div>}
        {editing&&<div className="rd-match-panel">
          <form className="rd-search" onSubmit={searchTargets}><input value={term} onChange={e=>setTerm(e.target.value)} placeholder="Search existing catalogue titles" aria-label="Find correct title"/><button className="rd-button" disabled={!!busy}>Find title</button></form>
          <div className="rd-targets">{targets.map(t=><button key={t.type+t.id} className={'rd-button '+(target?.id===t.id&&target.type===t.type?'chosen':'quiet')} onClick={()=>{setTarget(t);setSeason('')}}>{t.title} ({(t.release_date??'').slice(0,4)||'year unknown'}) · {t.type==='movie'?'Movie':'TV'} · ID {t.id}</button>)}</div>
          {target?.type==='show'&&<label>Reviewed season (number), or type “whole” only if it reviews the whole series<input value={season} onChange={e=>setSeason(e.target.value.trim().toLowerCase())} placeholder="e.g. 1 or whole"/></label>}
          {target&&<button className="rd-button primary" disabled={!!busy||target.type==='show'&&!season} onClick={correctMatch}>Save corrected match (keep withheld)</button>}
        </div>}
      </details>
      {busy && <p className="rd-progress" role="status">Working…</p>}{error&&<p className="rd-error" role="alert">{error}</p>}
    </div>}
  </article>
}
