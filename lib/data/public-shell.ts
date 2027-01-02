// Only migrate routes whose content itself uses the current light treatment.
export function usesMisfitsShell(path: string) {
  return (
    path === "/" ||
    ["/movie/", "/show/", "/channel/", "/person/", "/discover/"].some((p) =>
      path.startsWith(p),
    ) ||
    [
      "/tv",
      "/channels",
      "/reviews",
      "/ranked",
      "/clash",
      "/box-office",
      "/search",
      "/about",
    ].includes(path)
  );
}
