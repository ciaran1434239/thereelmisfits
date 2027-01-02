"use client";
import { useEffect, useState } from "react";
import type { CoverageReport } from "@/lib/reviews/channel-coverage";

export function useChannelCoverage(refresh: number) {
  const [report,setReport] = useState<(CoverageReport & {asOf:string}) | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError("");setReport(null);
    fetch("/api/admin/channel-coverage",{cache:"no-store",signal:controller.signal})
      .then(async r=>{
        const d=await r.json();
        if(!r.ok || !d.success || !Array.isArray(d.channels) || !d.summary) throw Error();
        if(!controller.signal.aborted) setReport(d);
      }).catch(()=>{if(!controller.signal.aborted)setError("Channel coverage unavailable.");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[refresh]);
  return {report,loading,error};
}

export function ChannelCoverageSummary({report}:{report:CoverageReport & {asOf:string}}) {
  const s=report.summary;
  return <section className="rd-audit" aria-label="Critic coverage">
    <div className="rd-section-head"><div><h3>Review coverage</h3><p>Distinct critic–film verdicts, not uploaded-video counts.</p></div></div>
    <div className="rd-coverage-stats">
      <div><span>Film contributors</span><strong>{s.filmContributors}/{s.channels}</strong><small>{s.films.toLocaleString()} film verdicts stored</small></div>
      <div><span>Verified film contributors</span><strong>{s.verifiedContributors}/{s.channels}</strong><small>{s.verifiedFilms.toLocaleString()} verified film verdicts</small></div>
      <div><span>Recent film contributors</span><strong>{s.recentContributors}/{s.channels}</strong><small>{s.recentFilms.toLocaleString()} film verdicts in last 30 days</small></div>
      <div><span>Latest discovery scan complete</span><strong>{s.scanned}/{s.channels}</strong><small>{s.uninspectedUploads===null?"Upload count unavailable":s.uninspectedUploads.toLocaleString()+" uploads awaiting inspection"}</small></div>
    </div>
    <p className="rd-muted">{(s.films-s.verifiedFilms).toLocaleString()} film verdicts are legacy records, not newly verified. {s.pendingFilms} film reviews awaiting checks · {s.withheldFilms} withheld film rows.</p>
    <p className="rd-muted">TV: {s.verifiedTvScopes} verified critic–show scopes · {s.legacyTvRows} legacy TV rows not counted as verified scopes.</p>
    {s.notScanned===s.channels && s.channels>0 && <p className="rd-callout">No completed discovery scans recorded yet. Check that the scheduled worker is running the latest code before increasing import limits.</p>}
    {s.incomplete>0 && <p className="rd-muted">{s.incomplete} channels have an incomplete latest scan.</p>}
    {s.unknownScans>0 && <p className="rd-muted">{s.unknownScans} channels have unknown scan status.</p>}
  </section>;
}
