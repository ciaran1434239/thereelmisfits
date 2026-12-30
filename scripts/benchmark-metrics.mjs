export const GOLD_COUNT = 50;
export const usable = (r) =>
  !!(
    r?.metadata?.thumbnailUrl &&
    typeof r.source === "string" &&
    r.source.length >= 50 &&
    r.storedChannelId &&
    r.storedId
  );
export function validGold(r) {
  const e = r?.expected;
  return (
    usable(r) &&
    e?.judged === true &&
    typeof e.isReview === "boolean" &&
    typeof e.correctTitle === "boolean" &&
    [true, false, null].includes(e.recommend) &&
    typeof e.note === "string" &&
    e.note.trim().length >= 5 &&
    (!e.isReview ||
      !e.correctTitle ||
      e.recommend === null ||
      (typeof e.evidence === "string" && e.evidence.trim().length >= 3))
  );
}
export function selectGold(rows) {
  const unique = new Set(rows.map((r) => r.youtube_video_id));
  if (unique.size !== rows.length)
    throw Error("Duplicate source videos in benchmark");
  const unfinished = rows.filter(
    (r) =>
      r.slot === "primary" &&
      usable(r) &&
      !validGold(r) &&
      !(r.expected?.excluded && r.expected?.note?.trim()),
  );
  if (unfinished.length)
    throw Error(
      unfinished.length +
        " usable primary cases still need a judgment or documented exclusion.",
    );
  const fresh = rows.some((r) => r.cohort === "fresh-v5");
  if (fresh && rows.some((r) => r.cohort !== "fresh-v5"))
    throw Error("Cannot mix holdout and development cases.");
  const judged = rows.filter(validGold);
  const valid = fresh
    ? [
        ...judged.filter((r) => r.kind === "movie").slice(0, 25),
        ...judged.filter((r) => r.kind === "tv").slice(0, 25),
      ]
    : judged.slice(0, GOLD_COUNT);
  if (valid.length !== GOLD_COUNT)
    throw Error(
      "Require exactly 50 independently judged, usable source cases (" +
        valid.length +
        "/50).",
    );
  return valid;
}
export function shouldPublish(expected) {
  return (
    expected.isReview === true &&
    expected.correctTitle === true &&
    expected.correctCreator !== false &&
    typeof expected.recommend === "boolean"
  );
}
export function summarizeBenchmark(results) {
  const names = [
    ...new Set(results.flatMap((r) => Object.keys(r.outputs ?? {}))),
  ];
  return Object.fromEntries(
    names.map((name) => {
      const rows = results.map((r) => ({
        expected: r.expected,
        actual: r.outputs[name],
        quoteJudgment: r.quoteJudgments?.[name],
      }));
      const published = rows.filter((r) => r.actual?.published === true);
      const eligible = rows.filter((r) => shouldPublish(r.expected));
      const correct = published.filter(
        (r) =>
          shouldPublish(r.expected) &&
          r.actual.recommend === r.expected.recommend,
      );
      const wrong = published.filter(
        (r) =>
          shouldPublish(r.expected) &&
          r.actual.recommend !== r.expected.recommend,
      );
      const unsafe = published.filter((r) => !shouldPublish(r.expected));
      const quotes = published.filter((r) => r.actual.quote);
      const held = rows.filter(
        (r) => r.actual && !r.actual.published && !r.actual.error,
      );
      return [
        name,
        {
          total: rows.length,
          eligible: eligible.length,
          published: published.length,
          correctPublished: correct.length,
          wrongVerdict: wrong.length,
          unsafePublication: unsafe.length,
          wrongTargetPublished: unsafe.filter(
            (r) =>
              !r.expected.correctTitle || r.expected.correctCreator === false,
          ).length,
          eligibleHeld: held.filter((r) => shouldPublish(r.expected)).length,
          correctlyHeld: held.filter((r) => !shouldPublish(r.expected)).length,
          errors: rows.filter((r) => !r.actual || r.actual.error).length,
          precision: published.length
            ? correct.length / published.length
            : null,
          usefulCoverage: eligible.length
            ? correct.length / eligible.length
            : null,
          publishedQuotes: quotes.length,
          nonVerbatimQuotes: quotes.filter((r) => !r.actual.verbatim).length,
          contextAccurate: quotes.filter((r) => r.quoteJudgment === "accurate")
            .length,
          contextMisleading: quotes.filter(
            (r) => r.quoteJudgment === "misleading",
          ).length,
          contextUnverifiable: quotes.filter(
            (r) => r.quoteJudgment === "unverifiable",
          ).length,
          contextUnreviewed: quotes.filter((r) => !r.quoteJudgment).length,
        },
      ];
    }),
  );
}
