// TMDB's backdrop and poster size families differ. Only rewrite the exact
// image CDN URLs we generate; preserve custom art and unknown formats.
export function responsiveArtwork(src: string): string | undefined {
  const match = /^https:\/\/image\.tmdb\.org\/t\/p\/(w780|w1280|w500)(\/[\w.-]+\.(?:jpg|jpeg|png|webp))$/i.exec(src);
  if (!match) return undefined;
  const widths =
    match[1] === "w500" ? [185, 342, 500] :
    match[1] === "w1280" ? [300, 780, 1280] : [300, 780];
  return widths.map(w => `https://image.tmdb.org/t/p/w${w}${match[2]} ${w}w`).join(", ");
}
