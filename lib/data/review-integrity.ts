export const PUBLIC_QUALITY_STATUSES = ["legacy", "verified"];

// Confirmed mismatches (and one ambiguous TV/movie match pending confirmation).
// Preserve the original records for manual review; exclude from public totals/feed.
export const QUARANTINE_FILTER =
  "(15e52c96-4e2d-41fc-9068-49688074d220,65ac7202-ea1d-4f6e-bf97-3f1da388094a,fe372c34-626b-42d4-bbf6-7fc22ca55a6d,23dd858a-3290-44ad-bf84-e5fe8c0d02f8,672719f1-78e2-4544-9804-4032792c21fe,fa2bf2d5-5241-44a6-b14a-bbcb2d1b0792,c2b4c288-0260-40c7-9b54-847f6c42a07e,527c74ab-416f-4def-9006-93029c8db6d5,12dbae6e-f9a9-4150-a6a6-328b71e555d3,451bdff3-a455-4fff-8689-b0d588cf9be4,6b41a4aa-f24e-41f6-bcb5-8056c948b420,5e5ef25f-ea80-482b-8845-588e7ce4932f,35266cdc-039b-43f7-8cc8-f7dcb69fcc19,847a5926-1f0c-42de-bbc9-6ef2bcc4bdd9)";

export function displayMovieTitle(title: string) {
  return title.toUpperCase() === "THE FURTHER MIS-ADVENTURES OF CLIFF BOOTH"
    ? "The Further Mis-Adventures of Cliff Booth"
    : title;
}

// Conservative presentation filter: not a sentiment classifier. When a quote
// is ambiguous, incomplete, promotional or obviously contradicts its verdict,
// omit it rather than paraphrase or change the critic's verdict.
export function displayQuote(
  raw: string | null | undefined,
  recommend: boolean | null,
  max = 95,
): string | null {
  const text = raw
    ?.trim()
    .replace(/^[“"]|[”"]$/g, "")
    .trim();
  if (
    !text ||
    text.length < 12 ||
    /https?:|subscribe|patreon|sponsored by|\.\.\.|…|from (?:the way|what) you (?:describe|say|said|tell)|as you describe it/i.test(text)
  )
    return null;
  if (
    /\b(?:it['’]s fine|it was fine|could have been (?:so |much )*worse|not (?:that |too )?bad|okay at best)\b/i.test(
      text,
    )
  )
    return null;
  if (
    recommend === false &&
    /\b(?:i (?:really )?(?:enjoyed|loved|recommend)|worth watching|masterpiece|must[- ]see)\b/i.test(
      text,
    )
  )
    return null;
  if (
    recommend === true &&
    /\b(?:not recommend|can['’]t recommend|don['’]t recommend|skip (?:it|this)|waste of time|i hated)\b/i.test(
      text,
    )
  )
    return null;
  // Do not select one half of a mixed statement.
  if (/\b(?:but|however|although)\b/i.test(text) && text.length > max)
    return null;
  const sentences = text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [];
  if (text.length <= max && /[.!?]$/.test(text)) return text;
  return (
    sentences
      .map((s) => s.trim())
      .find((s) => s.length >= 12 && s.length <= max) ?? null
  );
}

export function verifiedQuote(
  raw: string | null,
  source: string,
  recommend: boolean | null,
  max = 180,
) {
  const quote = displayQuote(raw, recommend, max);
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return quote &&
    (" " + normalize(source) + " ").includes(" " + normalize(quote) + " ")
    ? quote
    : null;
}
