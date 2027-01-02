'use client';
import { useEffect, useState } from 'react';
import { ArrowUpRight, CircleHelp, ListChecks, LibraryBig, Users, Wrench } from 'lucide-react';
import { ListsEditor } from '@/components/admin/ListsEditor';
import { BulkChannelAdd } from '@/components/admin/bulk-channel-add';
import { ChannelCoverageSummary, useChannelCoverage } from '@/components/admin/channel-coverage';
import { matchesCoverage, type CoverageFilter } from '@/lib/reviews/channel-coverage';
import { api, jsonBody, ReviewDesk, type Creator, type Quality, type ReviewSummary } from '@/components/admin/review-desk';
import { ReviewLibrary } from '@/components/admin/review-library';
import './admin.css';

interface ClassifyResult {
  videoId: string;
  title: string;
  publishedAt: string;
  classification: {
    isReview: boolean;
    contentTitle: string | null;
    contentType: 'movie' | 'tv' | null;
  };
  tmdbMatch: {
    id: number;
    title: string;
    type: 'movie' | 'tv';
    backdrop_path: string | null;
    release_date: string | null;
  } | null;
  snippet: string | null;
}

function ManualAddTab({ creators }: { creators: Creator[] }) {
  const [input, setInput] = useState('');
  const [classifying, setClassifying] = useState(false);
  const [result, setResult] = useState<ClassifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reviewCreators = creators.filter(c => c.content_types?.includes('review'));
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>('');
  const [recommend, setRecommend] = useState<boolean | null>(null);
  const [overrideTmdb, setOverrideTmdb] = useState(false);
  const [tmdbSearch, setTmdbSearch] = useState('');
  const [tmdbResults, setTmdbResults] = useState<any[]>([]);
  const [tmdbSearching, setTmdbSearching] = useState(false);
  const [chosenTmdb, setChosenTmdb] = useState<ClassifyResult['tmdbMatch'] | null>(null);

  const [adding, setAdding] = useState(false);
  const [addedMsg, setAddedMsg] = useState<string | null>(null);

  // Set default creator once loaded
  useEffect(() => {
    if (!selectedCreatorId && reviewCreators.length > 0 && reviewCreators[0]) {
      setSelectedCreatorId(reviewCreators[0].id);
    }
  }, [creators]);

  async function classify() {
    setError(null);
    setResult(null);
    setChosenTmdb(null);
    setOverrideTmdb(false);
    setRecommend(null);
    if (!input.trim()) return;
    setClassifying(true);
    const res = await fetch(`/api/admin/add-review?videoId=${encodeURIComponent(input.trim())}`);
    const data = await res.json();
    setClassifying(false);
    if (!data.success) {
      setError(data.error ?? 'Unknown error');
    } else {
      setResult(data);
      setChosenTmdb(data.tmdbMatch);
    }
  }

  async function searchTmdb(term: string) {
    if (!term.trim()) { setTmdbResults([]); return; }
    setTmdbSearching(true);
    const [movRes, showRes] = await Promise.all([
      fetch(`/api/admin/search-content?q=${encodeURIComponent(term)}&type=movie`).then(r => r.json()),
      fetch(`/api/admin/search-content?q=${encodeURIComponent(term)}&type=show`).then(r => r.json()),
    ]);
    const results = [
      ...(movRes.results ?? []).map((m: any) => ({ id: m.id, title: m.title, release_date: m.release_date, type: 'movie' as const })),
      ...(showRes.results ?? []).map((s: any) => ({ id: s.id, title: s.name ?? s.title, release_date: s.release_date, type: 'tv' as const })),
    ];
    setTmdbResults(results.slice(0, 8));
    setTmdbSearching(false);
  }

  async function addReview() {
    if (!result || !chosenTmdb || !selectedCreatorId) return;
    if (!confirm('Confirm the original video is a review of this exact title/version (not another film or a TV episode). If you selected a verdict, confirm that it matches what the critic actually said.')) return;
    setAdding(true);
    const res = await fetch('/api/admin/add-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoId: result.videoId,
        creatorId: selectedCreatorId,
        tmdbId: chosenTmdb.id,
        tmdbType: chosenTmdb.type,
        recommend,
        publishedAt: result.publishedAt,
        title: result.title,
        confirmIdentity: true,
      }),
    });
    const data = await res.json();
    setAdding(false);
    if (data.success) {
      setAddedMsg(`✓ Added "${result.title}" to the database`);
      setInput('');
      setResult(null);
      setChosenTmdb(null);
      setRecommend(null);
    } else {
      setError(data.error ?? 'Failed to add');
    }
  }

  return (
    <div className="max-w-2xl">
      <p className="text-sm text-white/40 font-bold mb-6">
        Paste a YouTube URL to add a review the importer missed. Check the original video and confirm the exact movie or series before adding it. Leave the verdict blank unless you have watched it.
      </p>

      {addedMsg && (
        <div className="mb-4 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm font-bold text-emerald-700 flex items-center justify-between">
          {addedMsg}
          <button onClick={() => setAddedMsg(null)} className="text-emerald-400 hover:text-emerald-600 text-xs ml-4 shrink-0">Dismiss</button>
        </div>
      )}

      {/* URL input */}
      <div className="flex gap-2 mb-6">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && classify()}
          placeholder="https://youtube.com/watch?v=... or bare video ID"
          className="flex-1 border border-[#333333] rounded-lg px-4 py-2.5 text-sm font-medium focus:outline-none focus:border-[#E21D1D] bg-surface-alt text-white"
        />
        <button
          onClick={classify}
          disabled={classifying || !input.trim()}
          className="bg-gray-900 text-white text-xs font-black uppercase tracking-widest px-5 py-2.5 rounded-lg hover:bg-surface/10 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {classifying ? 'Classifying...' : 'Find review'}
        </button>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm font-bold text-red-600">
          {error}
        </div>
      )}

      {/* Classification result */}
      {result && (
        <div className="bg-surface border border-[#2A2A2A] rounded-2xl shadow-sm overflow-hidden">

          {/* Video info */}
          <div className="flex gap-4 p-5 border-b border-[#2A2A2A]">
            <img
              src={`https://i.ytimg.com/vi/${result.videoId}/mqdefault.jpg`}
              alt={result.title}
              className="w-32 aspect-video rounded-lg object-cover shrink-0"
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-black uppercase tracking-widest text-white/40 mb-1">Video</p>
              <p className="text-sm font-black text-white leading-tight mb-2">{result.title}</p>
              <p className="text-[11px] text-white/40 font-bold">
                {new Date(result.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
          </div>

          {/* AI classification */}
          <div className="p-5 border-b border-[#2A2A2A]">
            <p className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-3">AI Classification</p>
            <div className="flex items-center gap-3 flex-wrap">
              <span className={`text-[11px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${
                result.classification.isReview ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'
              }`}>
                {result.classification.isReview ? '✓ Detected as review' : '✗ Not detected as review'}
              </span>
              {result.classification.contentTitle && (
                <span className="text-[11px] font-bold text-white/60">
                  Reviewing: <span className="text-white font-black">"{result.classification.contentTitle}"</span>
                </span>
              )}
              {result.classification.contentType && (
                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-[#222222] text-white/50">
                  {result.classification.contentType === 'movie' ? '🎬 Movie' : '📺 TV'}
                </span>
              )}
            </div>
          </div>

          {/* TMDB match */}
          <div className="p-5 border-b border-[#2A2A2A]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/40">TMDB Match</p>
              <button
                onClick={() => { setOverrideTmdb(!overrideTmdb); setTmdbSearch(''); setTmdbResults([]); }}
                className="text-[10px] font-black uppercase tracking-widest text-blue-500 hover:text-blue-700"
              >
                {overrideTmdb ? 'Cancel' : 'Change Match'}
              </button>
            </div>

            {chosenTmdb ? (
              <div className="flex items-center gap-3 p-3 bg-surface rounded-lg">
                <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${
                  chosenTmdb.type === 'movie' ? 'bg-gray-200 text-white/60' : 'bg-purple-100 text-purple-600'
                }`}>
                  {chosenTmdb.type === 'movie' ? 'Movie' : 'TV Show'}
                </span>
                <p className="text-sm font-black text-white">{chosenTmdb.title}</p>
                {chosenTmdb.release_date && (
                  <p className="text-[11px] text-white/40 font-bold ml-auto">{chosenTmdb.release_date.substring(0, 4)}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-white/40 font-bold italic">No TMDB match found — search below to assign one</p>
            )}

            {(overrideTmdb || !chosenTmdb) && (
              <div className="mt-3">
                <input
                  value={tmdbSearch}
                  onChange={e => { setTmdbSearch(e.target.value); searchTmdb(e.target.value); }}
                  placeholder="Search movies & shows..."
                  className="w-full border border-[#333333] rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-blue-400 bg-surface-alt text-white"
                />
                {tmdbSearching && <p className="text-[11px] text-blue-400 font-bold mt-1">Searching...</p>}
                {tmdbResults.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1">
                    {tmdbResults.map((r: any) => (
                      <button
                        key={`${r.type}-${r.id}`}
                        onClick={() => { setChosenTmdb(r); setOverrideTmdb(false); setTmdbSearch(''); setTmdbResults([]); }}
                        className="flex items-center gap-2 px-3 py-2 rounded bg-surface border border-[#2A2A2A] hover:border-blue-200 hover:bg-blue-50 text-left transition-colors"
                      >
                        <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${
                          r.type === 'movie' ? 'bg-[#222222] text-white/50' : 'bg-purple-100 text-purple-600'
                        }`}>
                          {r.type === 'movie' ? 'Movie' : 'TV'}
                        </span>
                        <span className="text-sm font-bold text-white">{r.title} {r.release_date ? "(" + r.release_date.slice(0,4) + ")" : "(year unknown)"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Creator + Verdict + Add */}
          <div className="p-5 flex flex-col gap-4">
            {/* Creator */}
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Assign to Creator</p>
              <select
                value={selectedCreatorId}
                onChange={e => setSelectedCreatorId(e.target.value)}
                className="border border-[#333333] rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-[#E21D1D] bg-surface-alt text-white"
              >
                {reviewCreators.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Verdict */}
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-2">Verdict (optional — you can backfill later)</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setRecommend(recommend === true ? null : true)}
                  className={`flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-lg border-2 transition-all ${
                    recommend === true ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-[#333333] text-white/40 hover:border-emerald-400'
                  }`}
                >
                  👍 Recommends
                </button>
                <button
                  onClick={() => setRecommend(recommend === false ? null : false)}
                  className={`flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-lg border-2 transition-all ${
                    recommend === false ? 'bg-rose-500 border-rose-500 text-white' : 'border-[#333333] text-white/40 hover:border-rose-400'
                  }`}
                >
                  👎 Skip it
                </button>
                {recommend !== null && (
                  <button onClick={() => setRecommend(null)} className="text-xs font-bold text-white/40 hover:text-white/80 px-2">
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Add button */}
            <button
              onClick={addReview}
              disabled={adding || !chosenTmdb || !selectedCreatorId}
              className="w-full bg-gray-900 text-white text-xs font-black uppercase tracking-widest py-3 rounded-xl hover:bg-surface/10 disabled:opacity-50 transition-colors"
            >
              {adding ? 'Adding...' : 'Add review'}
            </button>

            {!chosenTmdb && (
              <p className="text-[11px] text-amber-600 font-bold text-center -mt-2">
                ⚠️ Select a TMDB match above before adding
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface BOEntry {
  id?: number;
  week_of: string;
  region: 'domestic' | 'global';
  rank: number;
  title: string;
  weekend_gross: number;
  total_gross: number;
  weeks_in_release: number;
  change_pct: number | null;
  studio: string | null;
  is_new: boolean;
  movie_id: number | null;
}

const EXAMPLE_JSON = `[
  { "rank": 1, "tmdb_id": 575265, "title": "Mission: Impossible – The Final Reckoning", "studio": "Paramount", "weekend_gross": 52300000, "total_gross": 52300000, "weeks_released": 1 },
  { "rank": 2, "tmdb_id": 552524, "title": "Lilo & Stitch", "studio": "Disney", "weekend_gross": 28100000, "total_gross": 194700000, "weeks_released": 3 },
  { "rank": 3, "tmdb_id": 574475, "title": "Final Destination Bloodlines", "studio": "New Line", "weekend_gross": 14200000, "total_gross": 71000000, "weeks_released": 2 }
]`;

function BoxOfficeTab() {
  const [weeks, setWeeks] = useState<string[]>([]);
  const [selectedWeek, setSelectedWeek] = useState<string>('');
  const [domestic, setDomestic] = useState<BOEntry[]>([]);
  const [global, setGlobal] = useState<BOEntry[]>([]);
  const [loadingWeek, setLoadingWeek] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bulk import state
  const [importWeek, setImportWeek]     = useState('');
  const [importRegion, setImportRegion] = useState<'domestic' | 'global'>('domestic');
  const [importJson, setImportJson]     = useState('');
  const [importing, setImporting]       = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);

  function flash(type: 'ok' | 'err', text: string) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 5000);
  }

  async function loadWeeks() {
    const res = await fetch('/api/admin/box-office');
    const data = await res.json();
    if (data.success) setWeeks(data.weeks ?? []);
  }

  async function loadEntriesForWeek(week: string) {
    setLoadingWeek(true);
    const res = await fetch(`/api/admin/box-office?week=${encodeURIComponent(week)}`);
    const data = await res.json();
    if (data.success) {
      setDomestic(data.domestic ?? []);
      setGlobal(data.global ?? []);
    }
    setLoadingWeek(false);
  }

  useEffect(() => { loadWeeks(); }, []);

  useEffect(() => {
    if (selectedWeek) loadEntriesForWeek(selectedWeek);
  }, [selectedWeek]);

  async function deleteWeek(week: string) {
    if (!confirm(`Delete all box office data for the week of ${week}? This cannot be undone.`)) return;
    const res = await fetch('/api/admin/box-office', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_week', week_of: week }),
    });
    if ((await res.json()).success) {
      flash('ok', `Deleted week ${week}`);
      setSelectedWeek('');
      setDomestic([]); setGlobal([]);
      loadWeeks();
    }
  }

  async function submitBulkImport() {
    if (!importWeek || !importJson.trim()) return;
    let entries: any[];
    try {
      entries = JSON.parse(importJson.trim());
      if (!Array.isArray(entries)) throw new Error('Must be a JSON array');
    } catch (e: any) {
      flash('err', `Invalid JSON: ${e.message}`);
      return;
    }

    setImporting(true);
    setImportResult(null);
    const res = await fetch('/api/admin/box-office', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk_import', week_of: importWeek, region: importRegion, entries }),
    });
    const data = await res.json();
    setImporting(false);

    if (data.success) {
      const unmatched = data.inserted - data.matched;
      setImportResult(
        `✓ Imported ${data.inserted} entries — ${data.matched} matched to a movie` +
        (unmatched > 0 ? ` · ${unmatched} unmatched (movie_id will be null — check titles)` : '')
      );
      flash('ok', `Imported ${data.inserted} rows for ${importRegion} chart`);
      if (!weeks.includes(importWeek)) setWeeks(prev => [importWeek, ...prev]);
      setSelectedWeek(importWeek);
      setImportJson('');
    } else {
      flash('err', data.error ?? 'Import failed');
    }
  }

  const fmtWeek = (w: string) => new Date(w).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div className="max-w-2xl">
      {msg && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-bold ${msg.type === 'ok' ? 'bg-emerald-900/40 border border-emerald-700 text-emerald-400' : 'bg-red-900/40 border border-red-700 text-red-400'}`}>
          {msg.text}
        </div>
      )}

      {/* ── Bulk Import ── */}
      <div className="bg-surface border border-[#2A2A2A] rounded-2xl p-6 mb-8 shadow-sm">
        <h2 className="text-sm font-black uppercase tracking-widest mb-1">Bulk Import JSON</h2>
        <p className="text-[11px] text-white/40 font-bold mb-5">
          Paste the AI-parsed Box Office Mojo array. Include{' '}
          <code className="bg-[#222] px-1 rounded">tmdb_id</code>{' '}
          (from themoviedb.org) for reliable poster matching — without it, posters fall back to fuzzy title matching which fails on colons and subtitles.
          Required fields: <code className="bg-[#222] px-1 rounded">rank</code>,{' '}
          <code className="bg-[#222] px-1 rounded">title</code>,{' '}
          <code className="bg-[#222] px-1 rounded">studio</code>,{' '}
          <code className="bg-[#222] px-1 rounded">weekend_gross</code>,{' '}
          <code className="bg-[#222] px-1 rounded">total_gross</code>,{' '}
          <code className="bg-[#222] px-1 rounded">weeks_released</code>.
          Gross values: raw numbers (<code className="bg-[#222] px-1 rounded">52300000</code>) or strings (<code className="bg-[#222] px-1 rounded">"$52,300,000"</code>) both work.
          Existing rows for the same week + region are replaced.
        </p>

        <div className="flex gap-3 mb-4 flex-wrap">
          <div>
            <label className="text-[9px] font-black uppercase tracking-widest text-white/40 block mb-1">Week of</label>
            <input
              type="date"
              value={importWeek}
              onChange={e => setImportWeek(e.target.value)}
              className="border border-[#333333] rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-[#E21D1D] bg-surface-alt text-white"
            />
          </div>
          <div>
            <label className="text-[9px] font-black uppercase tracking-widest text-white/40 block mb-1">Region</label>
            <select
              value={importRegion}
              onChange={e => setImportRegion(e.target.value as 'domestic' | 'global')}
              className="border border-[#333333] rounded-lg px-3 py-2 text-sm font-medium focus:outline-none focus:border-[#E21D1D] bg-surface-alt text-white"
            >
              <option value="domestic">🇺🇸 US Domestic</option>
              <option value="global">🌍 Global</option>
            </select>
          </div>
        </div>

        <textarea
          value={importJson}
          onChange={e => setImportJson(e.target.value)}
          placeholder={EXAMPLE_JSON}
          rows={14}
          className="w-full border border-[#333333] rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:border-[#E21D1D] bg-[#111111] text-white/80 resize-y mb-4"
        />

        {importResult && (
          <p className="text-[11px] font-bold text-emerald-400 mb-3">{importResult}</p>
        )}

        <button
          onClick={submitBulkImport}
          disabled={importing || !importWeek || !importJson.trim()}
          className="w-full bg-[#E21D1D] text-white text-sm font-black uppercase tracking-widest py-3 rounded-xl hover:bg-red-700 disabled:opacity-40 transition-colors"
        >
          {importing ? 'Importing…' : 'Submit'}
        </button>
      </div>

      {/* ── Existing weeks (read-only) ── */}
      <div className="mb-4">
        <h2 className="text-[10px] font-black uppercase tracking-widest text-white/40 mb-3">
          {weeks.length} weeks on record
        </h2>
        <div className="flex gap-2 flex-wrap">
          {weeks.map(week => (
            <button key={week} onClick={() => setSelectedWeek(selectedWeek === week ? '' : week)}
              className={`text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg border transition-colors ${
                selectedWeek === week
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'border-[#333333] text-white/50 hover:border-gray-400'
              }`}>
              {fmtWeek(week)}
            </button>
          ))}
          {weeks.length === 0 && (
            <p className="text-sm text-white/40 font-bold">No data yet</p>
          )}
        </div>
      </div>

      {selectedWeek && (
        <div className="bg-surface border border-[#2A2A2A] rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A2A2A]">
            <p className="text-sm font-black text-white">Week of {fmtWeek(selectedWeek)}</p>
            <button onClick={() => deleteWeek(selectedWeek)}
              className="text-[10px] font-black uppercase tracking-widest text-white/30 hover:text-red-500 transition-colors px-3 py-1 rounded border border-[#2A2A2A] hover:border-red-200">
              Delete week
            </button>
          </div>

          {loadingWeek ? (
            <p className="text-sm text-white/40 font-bold py-6 text-center">Loading…</p>
          ) : (
            [{ label: '🇺🇸 Domestic', entries: domestic }, { label: '🌍 Global', entries: global }].map(({ label, entries }) => {
              const sorted = [...entries].sort((a, b) => a.rank - b.rank);
              return sorted.length === 0 ? null : (
                <div key={label}>
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/30 px-5 pt-4 pb-1">{label}</p>
                  {sorted.map((entry, i) => (
                    <div key={entry.id} className={`flex items-center gap-3 px-5 py-2.5 ${i < sorted.length - 1 ? 'border-b border-[#1E1E1E]' : ''}`}>
                      <span className="text-sm font-black text-white/30 w-4 tabular-nums shrink-0">{entry.rank}</span>
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-black text-white">{entry.title}</span>
                        {entry.is_new && <span className="ml-2 text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#E21D1D] text-white">NEW</span>}
                        {!entry.movie_id && <span className="ml-2 text-[9px] font-bold text-amber-500">⚠ unmatched</span>}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-black text-white">${entry.weekend_gross}M</p>
                        <p className="text-[10px] text-white/30 font-bold">${entry.total_gross}M total</p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// ── Lists Tab ─────────────────────────────────────────────────────────────────

interface Chart {
  id: number;
  title: string;
  subtitle: string | null;
  image_url: string | null;
  is_featured: boolean;
  published_at: string;
  chart_entries: ChartEntry[];
}

interface ChartEntry {
  id: number;
  chart_id: number;
  title: string;
  year: number | null;
  rank: number;
  poster_url: string | null;
  quote: string | null;
  movie_id: number | null;
}


function ListsTab() {
  return <ListsEditor />;
}


type Tab = 'desk'|'library'|'channels'|'tools'|'add';

function Channels({creators,onReload,onReview}:{creators:Creator[];onReload:()=>void;onReview:()=>void}) {
  const [search,setSearch]=useState('');
  const [coverageFilter,setCoverageFilter]=useState<CoverageFilter>("all");
  const [refresh,setRefresh]=useState(0);
  const coverage=useChannelCoverage(refresh);
  const byCoverage=new Map(coverage.report?.channels.map(c=>[c.id,c])??[]);
  const reload=()=>{onReload();setRefresh(n=>n+1);};
  const visible=creators.filter(c=>(c.name+" "+c.handle).toLowerCase().includes(search.trim().toLowerCase()) &&
    matchesCoverage(byCoverage.get(c.id),coverage.report?coverageFilter:"all"));
  return <div className="rd-stack">
    <div className="rd-section-head"><div><h2>Critic channels</h2><p>Manage the YouTube sources used by The Reel Misfits.</p></div><button className="rd-button quiet" onClick={onReview}>Import or verify reviews</button></div>
    <BulkChannelAdd onReload={reload} registeredChannelIds={creators.map(c=>c.youtube_channel_id)}/>
    <div className="rd-list-header"><strong>{creators.filter(c=>c.content_types?.includes("review")).length} review channels · {creators.length} total</strong><button className="rd-button quiet" onClick={reload}>Refresh status</button></div>
    {coverage.loading?<p className="rd-muted" role="status">Checking review coverage…</p>:coverage.error?<p className="rd-error" role="alert">{coverage.error}</p>:coverage.report?<ChannelCoverageSummary report={coverage.report}/>:null}
    <div className="rd-search"><input aria-label="Find a critic channel" placeholder="Find a critic…" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Filter critic coverage" disabled={!coverage.report} value={coverageFilter} onChange={e=>setCoverageFilter(e.target.value as CoverageFilter)}>
        <option value="all">All channels</option><option value="no-films">No film verdicts</option><option value="legacy-only">Legacy film verdicts only</option><option value="verified">Verified film verdicts</option><option value="not-scanned">Awaiting first scan</option>
      </select></div>
    {!visible.length&&<p className="rd-muted">No channels match these filters.</p>}
    <div className="rd-channels">{visible.map(c=><div key={c.id} className="rd-channel">
      {c.avatar_url?<img src={c.avatar_url} alt="" loading="lazy"/>:<span className="rd-avatar">{c.name.slice(0,1)}</span>}
      <div><strong>{c.name}</strong><p>{c.handle===c.youtube_channel_id?c.handle:"@"+c.handle}</p><p>{!c.content_types?.includes("review")?"Not a review channel":!c.discovery?"Scan status unavailable":c.discovery.failed?"Last scan incomplete — will retry":c.discovery.last_attempt_at?"Scanned "+new Date(c.discovery.last_attempt_at).toLocaleString():"Waiting for first scheduled scan"}{c.discovery&&c.discovery.pending>0?" · "+c.discovery.pending+" candidates waiting":""}</p>
      {byCoverage.has(c.id)&&<p className="rd-coverage-line">{byCoverage.get(c.id)!.films} film verdicts · {byCoverage.get(c.id)!.verifiedFilms} verified · {byCoverage.get(c.id)!.recentFilms} recent{byCoverage.get(c.id)!.pendingFilms>0?" · "+byCoverage.get(c.id)!.pendingFilms+" awaiting checks":""}</p>}</div><a className="rd-link" href={'https://www.youtube.com/channel/'+encodeURIComponent(c.youtube_channel_id)} target="_blank" rel="noreferrer">YouTube <ArrowUpRight size={14}/></a>
    </div>)}</div>
    <p className="rd-muted">Channel-wide deletion controls have been removed from the daily admin. Individual inaccurate reviews can be withheld without deleting their history.</p>
  </div>
}

function ToolsPanel({onReload}:{onReload:()=>void}) {
  const [panel,setPanel]=useState<'lists'|'boxoffice'|'maintenance'|'security'|null>(null);
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
  async function security(){setBusy(true);setError('');setMessage('');try{const result=await api('/api/admin/security-status');setMessage(result.message)}catch(e){setError(e instanceof Error?e.message:'Check failed')}finally{setBusy(false)}}
  async function avatars(){setBusy(true);setError('');setMessage('');try{const data=await api('/api/admin/refresh-avatars');setMessage(data.message??'Avatar refresh finished.');onReload()}catch(e){setError(e instanceof Error?e.message:'Refresh failed')}finally{setBusy(false)}}
  return <div className="rd-stack">
    <div className="rd-section-head"><div><h2>Other tools</h2><p>Occasional editorial and maintenance tasks. None are required for daily review imports.</p></div></div>
    <div className="rd-tool-grid">
      {([
        ['lists','Editorial lists','Edit ranked lists and curated film collections.'],
        ['boxoffice','Box office data','Manage manually imported weekend totals. Use only current, sourced figures.'],
        ['maintenance','Channel maintenance','Refresh critic profile pictures only.'],
        ['security','Database security','Check server-only administrator credentials.'],
      ] as const).map(([id,title,copy])=><button key={id} className={'rd-tool '+(panel===id?'active':'')} onClick={()=>setPanel(panel===id?null:id)}><strong>{title}</strong><span>{copy}</span><span className="rd-link">{panel===id?'Close':'Open'} <ArrowUpRight size={14}/></span></button>)}
    </div>
    {panel==='lists'&&<section className="rd-legacy"><ListsTab/></section>}
    {panel==='boxoffice'&&<section className="rd-legacy"><BoxOfficeTab/></section>}
    {panel==='security'&&<section className="rd-audit"><h3>Database security</h3><p>This checks whether the server-only Supabase credential is ready. It does not change database permissions or show your key.</p><button className="rd-button" disabled={busy} onClick={security}>{busy?'Checking…':'Check server key'}</button>{message&&<p role="status">{message}</p>}{error&&<p className="rd-error" role="alert">{error}</p>}</section>}
    {panel==='maintenance'&&<section className="rd-audit"><h3>Refresh critic pictures</h3><p>Fetches current YouTube avatars. It does not change ratings or quotes.</p><button className="rd-button" onClick={avatars} disabled={busy}>{busy?'Refreshing…':'Refresh avatars'}</button>{message&&<p role="status">{message}</p>}{error&&<p className="rd-error" role="alert">{error}</p>}</section>}
  </div>;
}

export default function AdminPage() {
  const [tab,setTab]=useState<Tab>('desk');
  const [creators,setCreators]=useState<Creator[]>([]);
  const [summary,setSummary]=useState<ReviewSummary|null>(null);
  const [summaryError,setSummaryError]=useState('');
  const [creatorError,setCreatorError]=useState('');
  const [library,setLibrary]=useState<{quality:Quality;id?:string;key:number}>({quality:'all',key:0});

  async function reloadCounts(){setSummaryError('');try{setSummary(await api<ReviewSummary>('/api/admin/review-summary'))}catch(e){setSummary(null);setSummaryError(e instanceof Error?e.message:'Could not load review counts')}}
  async function reloadCreators(){setCreatorError('');try{const data=await api<Creator[]>('/api/admin/creators');setCreators(Array.isArray(data)?data:[])}catch(e){setCreatorError(e instanceof Error?e.message:'Could not load critics')}}
  useEffect(()=>{reloadCreators();reloadCounts()},[]);
  function openLibrary(quality:Quality,id?:string){setLibrary(l=>({quality,id,key:l.key+1}));setTab('library')}
  const nav = [
    {key:'desk',label:'Review desk',icon:ListChecks},
    {key:'library',label:'Review library',icon:LibraryBig},
    {key:'channels',label:'Critic channels',icon:Users},
    {key:'tools',label:'Other tools',icon:Wrench},
  ] as const;
  return <div className="rm-admin">
    <div className="rd-shell">
      <header className="rd-header"><div><p className="rd-eyebrow">The Reel <span>Misfits</span> / Admin</p><h1>Control room</h1></div><a href="/" className="rd-button quiet">View website <ArrowUpRight size={15}/></a></header>
      <nav className="rd-nav" aria-label="Administration">
        {nav.map(({key,label,icon:Icon})=><button key={key} aria-current={tab===key||key==='library'&&tab==='add'?'page':undefined} onClick={()=>key==='library'?openLibrary('all'):setTab(key)}><Icon size={18}/>{label}</button>)}
      </nav>
      {creatorError&&<p className="rd-error" role="alert">{creatorError} <button className="rd-link" onClick={reloadCreators}>Retry</button></p>}
      <div className="rd-main">
        {/* Stay mounted so changing sections won't reset a running batch or its cursor. */}
        <div hidden={tab!=='desk'}><ReviewDesk creators={creators} summary={summary} summaryError={summaryError} onRefresh={reloadCounts} openLibrary={openLibrary}/></div>
        {tab==='library'&&<ReviewLibrary key={library.key} creators={creators} initialQuality={library.quality} initialId={library.id} onChanged={reloadCounts} onAdd={()=>setTab('add')}/>}
        {tab==='add'&&<div className="rd-stack"><div className="rd-section-head"><div><button className="rd-link" onClick={()=>openLibrary('all')}>← Review library</button><h2>Add a missing review</h2></div></div><section className="rd-legacy"><ManualAddTab creators={creators}/></section></div>}
        <div hidden={tab!=='channels'}><Channels creators={creators} onReload={reloadCreators} onReview={()=>setTab('desk')}/></div>
        {tab==='tools'&&<ToolsPanel onReload={reloadCreators}/>}
      </div>
      <footer className="rd-footer"><CircleHelp size={17}/><span>Review desk is your daily workflow. Audit old reviews before changing models or running a large re-score.</span></footer>
    </div>
  </div>
}
