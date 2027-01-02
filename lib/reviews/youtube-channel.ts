// Only canonical YouTube channel identifiers are sent to the fixed API host.
type Lookup = { filter: "id" | "forHandle" | "forUsername"; value: string };
const channelId = /^UC[A-Za-z0-9_-]{22}$/;
const handle = /^[\p{L}\p{M}\p{N}_.-]{3,30}$/u;
const username = /^[A-Za-z0-9_-]{1,100}$/;
const allowedTabs = new Set([
  "featured",
  "videos",
  "shorts",
  "streams",
  "playlists",
  "community",
  "about",
  "live",
  "podcasts",
]);
export function channelLookups(input: unknown): Lookup[] {
  if (typeof input !== "string" || input.length > 500) return [];
  const value = input.trim();
  if (channelId.test(value)) return [{ filter: "id", value }];
  if (value.startsWith("@"))
    return handle.test(value.slice(1)) ? [{ filter: "forHandle", value }] : [];
  if (handle.test(value))
    return [
      { filter: "forHandle", value: "@" + value },
      ...(username.test(value)
        ? [{ filter: "forUsername" as const, value }]
        : []),
    ];
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
  } catch {
    return [];
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
  )
    return [];
  let path: string[];
  try {
    path = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return [];
  }
  const [first = "", second = "", third = ""] = path;
  if (
    first.startsWith("@") &&
    handle.test(first.slice(1)) &&
    (path.length === 1 || (path.length === 2 && allowedTabs.has(second)))
  )
    return [{ filter: "forHandle", value: first }];
  if (path.length !== 2 && !(path.length === 3 && allowedTabs.has(third)))
    return [];
  if (first === "channel" && channelId.test(second))
    return [{ filter: "id", value: second }];
  if (first === "user" && username.test(second))
    return [{ filter: "forUsername", value: second }];
  return [];
}

export class ChannelLookupError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function resolveYouTubeChannel(
  input: unknown,
  key: string,
  fetcher: typeof fetch = fetch,
) {
  const lookups = channelLookups(input);
  if (!lookups.length)
    throw new ChannelLookupError(
      400,
      "Paste a YouTube channel URL, @handle or channel ID (not a video URL).",
    );
  if (!key)
    throw new ChannelLookupError(503, "YouTube API configuration is missing.");
  for (const lookup of lookups) {
    const query = new URLSearchParams({
      key,
      part: "snippet,contentDetails",
      [lookup.filter]: lookup.value,
    });
    let result;
    try {
      const response = await fetcher(
        "https://www.googleapis.com/youtube/v3/channels?" + query,
        { cache: "no-store", signal: AbortSignal.timeout(10000) },
      );
      if (!response.ok) throw Error();
      result = await response.json();
    } catch {
      throw new ChannelLookupError(
        503,
        "YouTube channel lookup is temporarily unavailable.",
      );
    }
    if (!Array.isArray(result?.items))
      throw new ChannelLookupError(
        503,
        "YouTube returned an invalid channel response.",
      );
    if (!result.items.length) continue;
    const c = result.items[0];
    const uploads = c?.contentDetails?.relatedPlaylists?.uploads;
    if (
      result.items.length !== 1 ||
      typeof c?.id !== "string" ||
      !channelId.test(c.id) ||
      (lookup.filter === "id" && c.id !== lookup.value) ||
      typeof c?.snippet?.title !== "string" ||
      !c.snippet.title.trim() ||
      uploads !== c.id.replace(/^UC/, "UU")
    )
      throw new ChannelLookupError(
        503,
        "YouTube did not return a confirmed channel and uploads playlist.",
      );
    const canonical = c.snippet.customUrl;
    let avatar: string | null = null;
    const image =
      c.snippet.thumbnails?.high?.url ?? c.snippet.thumbnails?.default?.url;
    try {
      const u = new URL(image);
      if (
        u.protocol === "https:" &&
        ["yt3.ggpht.com", "yt3.googleusercontent.com"].includes(u.hostname)
      )
        avatar = u.href;
    } catch {}
    return {
      youtube_channel_id: c.id as string,
      uploads_playlist_id: uploads as string,
      name: c.snippet.title.trim().slice(0, 200) as string,
      handle:
        typeof canonical === "string" &&
        canonical.startsWith("@") &&
        handle.test(canonical.slice(1))
          ? canonical.slice(1).toLowerCase()
          : (c.id as string),
      avatar_url: avatar,
    };
  }
  throw new ChannelLookupError(
    404,
    "No channel matched that address. Try its @handle or channel ID.",
  );
}
