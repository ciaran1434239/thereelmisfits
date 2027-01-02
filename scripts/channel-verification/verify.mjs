import { channelSuggestionGroups } from "../../lib/reviews/channel-suggestions.ts";
import { resolveYouTubeChannel, ChannelLookupError } from "../../lib/reviews/youtube-channel.ts";

export const shortlist = channelSuggestionGroups.flatMap(g => g.channels);
export async function verifyShortlist(key, resolve = resolveYouTubeChannel) {
  if (!key) return { error: "missing_youtube_configuration", rows: [] };
  const rows = [];
  for (const [suggestedName, id] of shortlist) {
    try {
      const channel = await resolve(id, key);
      rows.push({ suggestedName, id, channel, status: "confirmed" });
    } catch (error) {
      const notFound = error instanceof ChannelLookupError && error.status === 404;
      rows.push({ suggestedName, id, status: notFound ? "not_found" : "provider_stopped" });
      if (!notFound) return { error: "provider_stopped", rows };
    }
  }
  return { rows };
}
if (import.meta.main) {
  const report = await verifyShortlist(process.env.YOUTUBE_API_KEY);
  // Only public channel IDs, names, handles and avatar URLs. No raw responses,
  // user data, API keys, transcripts or database credentials.
  console.log("CHANNEL_VERIFICATION_JSON:" + JSON.stringify(report));
  if (report.error) process.exitCode = 1;
}

// Explicit one-off remote verification pass; no scheduling.
