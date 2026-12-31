// A review of a source novel or an explicitly unwatched movie is not a
// firsthand film verdict. Keep this deliberately narrow: future tense, an
// early screening, a comparison with the book, or speculation about a sequel
// is not sufficient. A possible speaker/context conflict goes to manual
// review; it must not automatically become a negative vote.
export function movieViewingUnconfirmed(transcript: string): boolean {
  const text = transcript.replace(/[’‘]/g, "'");
  return (
    /\bi (?:haven't|have not) (?:actually |personally |even )?(?:(?:seen|watched) (?:this|the) (?:movie|film) yet|yet (?:seen|watched) (?:this|the) (?:movie|film))\b/i.test(
      text,
    ) ||
    /\bi am reviewing the (?:book|novel),? not (?:this|the) (?:movie|film)\b/i.test(
      text.replace(/\bi'm\b/gi, "I am"),
    )
  );
}
