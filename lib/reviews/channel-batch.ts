import { channelLookups } from "./youtube-channel.ts";

export const MAX_CHANNEL_BATCH = 100;
export type ChannelRow = {
  input: string;
  status:
    | "pending"
    | "added"
    | "existing"
    | "duplicate"
    | "invalid"
    | "rejected"
    | "retry";
  message?: string;
};
export function prepareChannelBatch(text: string): ChannelRow[] {
  const values = text
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (values.length > MAX_CHANNEL_BATCH)
    throw Error("Add at most 100 channel addresses at a time.");
  const seen = new Set<string>();
  return values.map((input) => {
    const lookup = channelLookups(input)[0];
    if (!lookup)
      return {
        input,
        status: "invalid",
        message: "Not a supported YouTube channel address.",
      };
    const key =
      lookup.filter +
      ":" +
      (lookup.filter === "id" ? lookup.value : lookup.value.toLowerCase());
    if (seen.has(key))
      return { input, status: "duplicate", message: "Already in this batch." };
    seen.add(key);
    return { input, status: "pending" };
  });
}

export function remainingChannels(rows: ChannelRow[]) {
  return rows.filter((r) => r.status === "pending" || r.status === "retry")
    .length;
}

// One request at a time, using the existing protected, idempotent endpoint.
// Stop on uncertain responses, auth failures or provider errors instead of
// blindly spending quota. A resumed request is safe even if a response was lost.
export async function runChannelBatch(
  starting: ChannelRow[],
  send: (input: string) => Promise<{ status: number; body: unknown }>,
  stopped: () => boolean,
  onChange: (rows: ChannelRow[]) => void,
) {
  const rows = starting.map((r) => ({ ...r }));
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (stopped()) break;
    if (row.status !== "pending" && row.status !== "retry") continue;
    try {
      const { status, body } = await send(row.input);
      const b =
        body && typeof body === "object"
          ? (body as Record<string, unknown>)
          : {};
      if (
        status >= 200 &&
        status < 300 &&
        b.success === true &&
        typeof b.existing === "boolean" &&
        typeof b.name === "string"
      ) {
        rows[i] = {
          ...row,
          status: b.existing ? "existing" : "added",
          message: b.name,
        };
      } else if ([400, 404, 409].includes(status)) {
        rows[i] = {
          ...row,
          status: "rejected",
          message:
            typeof b.error === "string"
              ? b.error
              : "Channel could not be added.",
        };
      } else {
        rows[i] = {
          ...row,
          status: "retry",
          message:
            typeof b.error === "string"
              ? b.error
              : "The result could not be confirmed. Safe to resume.",
        };
        onChange([...rows]);
        return { paused: true, rows };
      }
    } catch {
      rows[i] = {
        ...row,
        status: "retry",
        message:
          "Connection interrupted. Safe to resume; existing channels will not be overwritten.",
      };
      onChange([...rows]);
      return { paused: true, rows };
    }
    onChange([...rows]);
  }
  return { paused: remainingChannels(rows) > 0, rows };
}
