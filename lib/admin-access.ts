// Pure authorization helpers: no database, no secret or user-editable metadata.
export const loopback = (hostname: string) =>
  ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname);
export function trustedLocalDevelopment(
  hostname: string,
  environment: string | undefined,
) {
  return environment === "development" && loopback(hostname);
}
export function acceptsAdminRequestOrigin(
  origin: string | null,
  expectedOrigin: string,
  fetchSite: string | null,
) {
  // Mutation endpoints historically use GET. Reject cross-origin browser
  // requests for ALL administrative APIs, not only POST.
  if (origin && origin !== expectedOrigin) return false;
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")
    return false;
  return true;
}
export function listedAdmin(
  userId: string | undefined,
  list: string | undefined,
) {
  return (
    !!userId &&
    !!list &&
    list
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean)
      .includes(userId)
  );
}

// Next can normalize its internal URL to localhost even when the browser
// used 127.0.0.1. Use the actual, strictly loopback Host header in dev only.
export function localAdminOrigin(
  host: string | null,
  protocol: string,
  hostname: string,
  environment: string | undefined,
) {
  if (
    !trustedLocalDevelopment(hostname, environment) ||
    !host ||
    !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host) ||
    !["http:", "https:"].includes(protocol)
  )
    return null;
  try {
    const url = new URL(protocol + "//" + host);
    return loopback(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}
