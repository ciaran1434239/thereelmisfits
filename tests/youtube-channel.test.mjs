import assert from "node:assert/strict";
import test from "node:test";
import {
  channelLookups,
  resolveYouTubeChannel,
} from "../lib/reviews/youtube-channel.ts";
const id = "UC" + "a".repeat(22);
const channel = {
  id,
  snippet: {
    title: "Example Critic",
    customUrl: "@ExampleCritic",
    thumbnails: { high: { url: "https://yt3.ggpht.com/avatar" } },
  },
  contentDetails: { relatedPlaylists: { uploads: "UU" + id.slice(2) } },
};
test("channel identifier parsing accepts handles, canonical URLs, legacy username paths and ids", () => {
  for (const v of [
    "@ExampleCritic",
    "https://www.youtube.com/@ExampleCritic/videos?x=1",
    "youtube.com/@ExampleCritic",
  ])
    assert.deepEqual(channelLookups(v), [
      { filter: "forHandle", value: "@ExampleCritic" },
    ]);
  for (const v of [id, "https://www.youtube.com/channel/" + id + "/videos"])
    assert.deepEqual(channelLookups(v), [{ filter: "id", value: id }]);
  assert.deepEqual(channelLookups("https://youtube.com/user/oldUser"), [
    { filter: "forUsername", value: "oldUser" },
  ]);
});
test("reject video URLs, untrusted hosts, credentials and malformed channel addresses", () => {
  for (const v of [
    "https://youtu.be/abcd",
    "https://youtube.com/watch?v=abc",
    "https://youtube.com.evil.test/@creator",
    "https://user@youtube.com/@creator",
    "https://youtube.com/@creator/other",
    "https://youtube.com/channel/UCinvalid",
    "https://youtube.com/@bad%2Fhandle",
    "@a",
    "https://youtube.com/c/unknown",
  ])
    assert.deepEqual(channelLookups(v), [], v);
});
test("resolve confirmed channel through fixed API and canonicalise handle", async () => {
  const result = await resolveYouTubeChannel(id, "fixture", async (url) => {
    const u = new URL(url);
    assert.equal(u.hostname, "www.googleapis.com");
    assert.equal(u.searchParams.get("id"), id);
    assert.equal(u.searchParams.get("part"), "snippet,contentDetails");
    return Response.json({ items: [channel] });
  });
  assert.equal(result.handle, "examplecritic");
  assert.equal(result.uploads_playlist_id, "UU" + id.slice(2));
});
test("only legacy fallback after successful empty response; never retry quota failures", async () => {
  let filters = [];
  await resolveYouTubeChannel("ExampleCritic", "fixture", async (url) => {
    const u = new URL(url);
    filters.push(u.searchParams.has("forHandle") ? "handle" : "username");
    return Response.json({ items: filters.length === 1 ? [] : [channel] });
  });
  assert.deepEqual(filters, ["handle", "username"]);
  let calls = 0;
  await assert.rejects(
    resolveYouTubeChannel("ExampleCritic", "fixture", async () => {
      calls++;
      return new Response(null, { status: 403 });
    }),
    { status: 503 },
  );
  assert.equal(calls, 1);
});
test("reject provider ambiguity, wrong id and inconsistent uploads; hide unsafe avatar", async () => {
  for (const items of [
    [channel, channel],
    [{ ...channel, id: "UC" + "z".repeat(22) }],
    [
      {
        ...channel,
        contentDetails: {
          relatedPlaylists: { uploads: "UU" + "z".repeat(22) },
        },
      },
    ],
  ])
    await assert.rejects(
      resolveYouTubeChannel(id, "fixture", async () =>
        Response.json({ items }),
      ),
      { status: 503 },
    );
  const result = await resolveYouTubeChannel(id, "fixture", async () =>
    Response.json({
      items: [
        {
          ...channel,
          snippet: {
            ...channel.snippet,
            thumbnails: { high: { url: "http://unsafe.test/x" } },
          },
        },
      ],
    }),
  );
  assert.equal(result.avatar_url, null);
});
