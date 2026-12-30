const relation = (r) => (Array.isArray(r) ? r[0] : r);
export function selectPilot(rows, excluded, perMedium = 12) {
  const seen = new Set(excluded);
  const grouped = { movie: new Map(), tv: new Map() };
  // The caller supplies newest first. Alternate critics within each medium.
  for (const row of rows) {
    const channel = relation(row.creators);
    const movie = row.movie_id != null,
      show = row.show_id != null;
    if (
      movie === show ||
      row.game_id != null ||
      !row.id ||
      !/^[\w-]{11}$/.test(row.youtube_video_id) ||
      seen.has(row.youtube_video_id) ||
      !channel?.youtube_channel_id
    )
      continue;
    const medium = movie ? "movie" : "tv";
    const id = Number(movie ? row.movie_id : row.show_id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    seen.add(row.youtube_video_id);
    const group = grouped[medium];
    if (!group.has(channel.youtube_channel_id))
      group.set(channel.youtube_channel_id, []);
    group.get(channel.youtube_channel_id).push({
      id: row.id,
      videoId: row.youtube_video_id,
      title: row.title,
      matchedTitle: relation(movie ? row.movies : row.shows)?.title ?? null,
      critic: channel.name,
      stored: {
        id,
        medium,
        season: movie ? null : (row.season_number ?? null),
        channelId: channel.youtube_channel_id,
      },
      current: {
        recommend: row.recommend,
        snippet: row.snippet,
        qualityStatus: row.quality_status,
      },
    });
  }
  const selected = { movie: [], tv: [] };
  for (const kind of ["movie", "tv"]) {
    const queues = [...grouped[kind].values()];
    while (selected[kind].length < perMedium && queues.some((q) => q.length)) {
      for (const queue of queues) {
        if (selected[kind].length === perMedium) break;
        if (queue.length) selected[kind].push(queue.shift());
      }
    }
  }
  // Alternate film and TV so an interrupted run still covers both.
  return Array.from(
    { length: Math.max(selected.movie.length, selected.tv.length) },
    (_, i) => [selected.movie[i], selected.tv[i]].filter(Boolean),
  ).flat();
}
export function pilotSummary(sample, results) {
  const summary = {
    selected: sample.length,
    checked: 0,
    verified: 0,
    held: 0,
    missing: 0,
    error: 0,
    agreesWithStored: 0,
    changesStoredVerdict: 0,
    addsVerdict: 0,
    storedVerdictHeld: 0,
  };
  for (const row of sample) {
    const o = results[row.id];
    if (!o) continue;
    summary.checked++;
    if (Object.hasOwn(summary, o.kind)) summary[o.kind]++;
    if (o.kind === "verified") {
      if (typeof row.current.recommend !== "boolean") summary.addsVerdict++;
      else if (row.current.recommend === o.result.recommend)
        summary.agreesWithStored++;
      else summary.changesStoredVerdict++;
    } else if (o.kind === "held" && typeof row.current.recommend === "boolean")
      summary.storedVerdictHeld++;
  }
  return summary;
}
export function pilotEvidenceContext(transcript, evidence) {
  if (typeof evidence !== "string" || !evidence) return null;
  const re = /[\p{L}\p{N}]+/gu;
  const tokens = [...transcript.toLowerCase().matchAll(re)];
  const words = [...evidence.toLowerCase().matchAll(re)].map((m) => m[0]);
  if (!words.length) return null;
  const i = tokens.findIndex(
    (t, i) =>
      t[0] === words[0] && words.every((w, j) => tokens[i + j]?.[0] === w),
  );
  if (i < 0) return null;
  const a = tokens[Math.max(0, i - 35)].index;
  const end = tokens[Math.min(tokens.length - 1, i + words.length + 35)];
  return transcript.slice(a, end.index + end[0].length).slice(0, 1200);
}
