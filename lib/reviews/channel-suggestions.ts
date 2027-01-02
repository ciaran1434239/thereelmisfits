import { MAX_CHANNEL_BATCH, prepareChannelBatch } from "./channel-batch.ts";
import { channelLookups } from "./youtube-channel.ts";

type Suggestion = readonly [name: string, id: string, focus: string];
type SuggestionGroup = {
  title: string;
  description: string;
  channels: readonly Suggestion[];
};

// Editorial shortlist, not an endorsement or a pre-approved review source.
// Channel identities and publicly listed review examples were checked against
// public YouTube listings; the provider still resolves identity at enrollment.
// No review is approved by virtue of appearing here.
export const channelSuggestionGroups: readonly SuggestionGroup[] = [
  {
    title: "Film and TV reviewers",
    description: "Start here for general releases, indie films and festival coverage.",
    channels: [
      ["Film Stocked", "UCODOKcX4c0q6FBCxQCLIj-g", "New film and TV reviews"],
      ["Reel James", "UC5YNyxGZfPMiKPcviMlOkeA", "New releases"],
      ["Just My Opinion Reviews", "UCDAkAbi2tibM15i-zN_tU2g", "Mainstream and streaming"],
      ["Matt's Movie Reviews", "UCq_LLiCjmHyAuk0SnKfjWlw", "New and classic cinema"],
      ["Shaurya Chawla", "UCnHKPjNJ5ZhU0flwK4tTeBA", "Film and TV, including smaller releases"],
      ["Anthony A. Perez", "UC88id-aASP9T5VR4x4_5JEw", "New releases"],
      ["Movie Toast News and Reviews", "UCn-jvlCAinLzUG7W0UbnxMA", "Film and TV, including indie titles"],
      ["Lost In the Reel", "UCM1_9CU1Rb4KhoZYKU9EC0w", "Film and television reviews"],
      ["Cinema Reels UK", "UC-5lYAzR3jmkLWJrbc4MILQ", "UK film coverage"],
      ["The Oscar Expert", "UC5Y1oyhPTlUq-DV82ElYzCw", "Festival and awards-season films"],
      ["Zach Pope", "UCijvgktEbDs79vIrUEOqm7A", "New movies and TV"],
      ["FilmSpeak", "UCAlhR6RxXQux2LWok1cIL6w", "New films and analysis"],
      ["The Misfit Pond", "UC5r3E05XVbbMU8t4cbdTvcQ", "Independent film criticism"],
      ["Asian Movie Enthusiast", "UCwK2F5fAOuJo70o-xrofHFQ", "East Asian cinema"],
      ["Sucharita Tyagi", "UCUKMwyc8Rz8Blh8E2y8caXg", "Indian and international film; mixed languages"],
      ["Tried&Refused Productions", "UCgbzclo4Mfy_D68w_Bm_xHg", "Indian cinema; mixed languages"],
    ],
  },
  {
    title: "Horror and genre specialists",
    description: "Dedicated genre coverage, including smaller and overlooked releases.",
    channels: [
      ["spookyastronauts", "UCc98I_anDmaYOQzU6tcfklw", "Horror and independent film"],
      ["PossessedbyHorror", "UC-exz3M1efabysAyd90ekNQ", "Horror"],
      ["The Horror Guru", "UCg7HSihKy8HoWsc0BOpiIXw", "New and cult horror"],
      ["Drumdums", "UCbkYZiLXXvyTEQpxBFf4Oaw", "Horror and action"],
      ["Planet CHH", "UCGbyhCuHKeT9FwKaOte3khQ", "Horror and genre films"],
      ["The Horror Show Channel", "UCpWnVkh7OffpObDuqzb9gCA", "Horror reviews and interviews"],
      ["Nightmare Maven", "UC5GOmbUO4St1A6vtTmr0ysw", "Horror review and analysis"],
      ["The Horror Geek", "UCZjRXDXJBoELQ2LRjaFLkxg", "Cult horror"],
    ],
  },
  {
    title: "Mixed-format critics",
    description: "Optional: these also publish podcasts, news, essays, interviews or gaming. Only qualifying firsthand reviews should count.",
    channels: [
      ["The Movie Couple", "UCaMqwFfNvaTUAZs0ElFuiPg", "Movies, TV and reactions"],
      ["YMS", "UCSc16oMxxlcJSb9SXkjwMjA", "Film criticism, essays and commentary"],
      ["AngryJoeShow", "UCsgv2QHkT2ljEixyulzOnUQ", "Movies and gaming"],
      ["Mr Sunday Movies", "UCkDSAQ_5-yx5hmuvUcsJL7A", "Superheroes and pop culture"],
      ["Kristian Harloff", "UC7BZTnHihGgs7XZmXEBirjA", "Movies and entertainment discussions"],
      ["John Rocha", "UCspNgxDOWnr9TD6X5NniRTQ", "Movie reviews and industry news"],
      ["Jody's Corner", "UC4UkKUNzwgBjyEsAlvqDqCg", "Movies and pop culture"],
      ["Mama's Geeky", "UCqFHXgQ5NVwVxUOcx5GUFfg", "Film and TV, interviews"],
      ["Big Gold Belt Media", "UC0nZBYWzlM6CAMI0QX4DcmQ", "Reviews, interviews and festivals"],
      ["Geekly Goods", "UClrR_Wi38yRBucYJYe8tb1g", "Movies and TV, reactions"],
      ["Stoned Gremlin Productions", "UCIO689mgXeuzH4M5NS7wZwg", "Midnight Screenings and film comedy"],
      ["TheFilmJunkee", "UCOV_7GPTARoxvgoZmvrS2Hw", "Film reviews and discussions"],
      ["The Filmcast", "UCJl5n38N5-QQjPHJ7t4uHMw", "Film review podcast"],
      ["Quiet On Set", "UCEt2dFDLjMZuYgI4mOuUNuA", "Film review podcast"],
      ["Cinema Speak", "UCcevkpbQbldIjhtRkPhwxWA", "Movie reviews and physical media"],
      ["Amanda the Jedi", "UCiHwDqiw6-2dpSJEXkaCi9Q", "Film reviews and analysis"],
      ["Ryan Hollinger", "UCphlppLaedKn0BgXAszs5dQ", "Horror analysis and film essays"],
    ],
  },
];

export const channelSuggestionUrl = (id: string) =>
  "https://www.youtube.com/channel/" + id;

export function availableChannelSuggestions(registeredIds: readonly string[]) {
  const registered = new Set(registeredIds);
  return channelSuggestionGroups.map((group) => ({
    ...group,
    channels: group.channels.filter(([, id]) => !registered.has(id)),
  }));
}

// Preserve pasted entries and avoid appending duplicate canonical IDs even if
// they were originally pasted as bare IDs or channel URLs with a videos suffix.
export function appendChannelSuggestions(text: string, ids: readonly string[]) {
  const rows = prepareChannelBatch(text);
  const seen = new Set(
    rows
      .map((row) => channelLookups(row.input)[0])
      .filter((lookup) => lookup?.filter === "id")
      .map((lookup) => lookup!.value),
  );
  const urls: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    urls.push(channelSuggestionUrl(id));
  }
  if (rows.length + urls.length > MAX_CHANNEL_BATCH) {
    throw Error("This selection would exceed 100 channels. Add the current batch first or clear the list.");
  }
  return urls.length ? [text.trim(), ...urls].filter(Boolean).join("\n") : text;
}
