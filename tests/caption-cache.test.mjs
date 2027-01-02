import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, readdir, stat, symlink, chmod, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCachedRecoveryTranscript, CAPTION_CACHE_TTL_MS, CAPTION_CACHE_MAX_ENTRIES } from "../lib/reviews/caption-cache.ts";

const video = "abcdefghijk";
const channel = "UC-example";
const transcript = "A sufficiently long synthetic caption for testing a successful source retrieval.";
const success = (provider = "rapidapi") => ({
  ok: true, transcript, attempts: 1,
  format: provider === "rapidapi" ? "webvtt" : "supadata_segments",
  captionChecks: [{ provider, attempts: 1, outcome: "ok" }],
});
const failure = {
  ok: false, reason: "caption_timeout", attempts: 2,
  captionChecks: [{ provider: "rapidapi", attempts: 2, outcome: "caption_timeout" }],
};
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "misfits-cache-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "cache");
  const path = join(directory, video + ".json");
  let time = 1798500000000, calls = 0, response = success();
  const options = {
    directory, now: () => time,
    retrieve: async () => { calls++; return response; },
  };
  return {
    root, directory, path, options,
    run: (id = video, creator = channel) => fetchCachedRecoveryTranscript(id, creator, "secret-key", "secret-fallback", options),
    advance: ms => { time += ms; },
    set: value => { response = value; },
    calls: () => calls,
  };
}
test("a successful caption persists across fresh calls without another provider request", async t => {
  const f = await setup(t);
  const a = await f.run();
  assert.equal(a.captionCache.status, "saved");
  assert.equal((await stat(f.directory)).mode & 0o777, 0o700);
  assert.equal((await stat(f.path)).mode & 0o777, 0o600);
  const raw = await readFile(f.path, "utf8");
  assert.ok(!raw.includes("secret-key") && !raw.includes("secret-fallback"));
  f.advance(60_000);
  f.set(failure);
  const b = await f.run();
  assert.equal(b.ok, true);
  assert.equal(b.transcript, transcript);
  assert.equal(b.attempts, 0);
  assert.deepEqual(b.captionChecks, []);
  assert.deepEqual(b.captionCache, { ...a.captionCache, status: "hit" });
  assert.equal(f.calls(), 1);
});
test("expiry does not serve a stale transcript when a new retrieval fails", async t => {
  const f = await setup(t);
  await f.run();
  f.advance(CAPTION_CACHE_TTL_MS);
  f.set(failure);
  const b = await f.run();
  assert.equal(b.ok, false);
  assert.equal(b.reason, "caption_timeout");
  assert.equal(f.calls(), 2);
  f.set(success());
  assert.equal((await f.run()).captionCache.status, "saved");
  assert.equal(f.calls(), 3);
});
test("failed retrieval is not cached; later success can be saved", async t => {
  const f = await setup(t);
  f.set(failure);
  assert.equal((await f.run()).captionCache.status, "not_saved");
  assert.deepEqual(await readdir(f.directory), []);
  f.set(success("supadata"));
  assert.equal((await f.run()).captionCache.provider, "supadata");
  const cached = await f.run();
  assert.equal(cached.format, "supadata_segments");
  assert.equal(cached.captionCache.status, "hit");
  assert.equal(f.calls(), 2);
});
test("wrong channel, tampering, or time rollback never reuses a stored caption", async t => {
  const f = await setup(t);
  await f.run();
  assert.equal((await f.run(video, "different-channel")).captionCache.status, "saved");
  const raw = await readFile(f.path, "utf8");
  await writeFile(f.path, raw.replace("synthetic", "altered"));
  assert.equal((await f.run(video, "different-channel")).captionCache.status, "saved");
  f.advance(-1000);
  assert.equal((await f.run(video, "different-channel")).captionCache.status, "saved");
  assert.equal(f.calls(), 4);
});
test("cache avoids permissive directories and symlink reads; retrieval still works", async t => {
  const f = await setup(t);
  await mkdir(f.directory, { mode: 0o755 });
  assert.equal((await f.run()).captionCache.status, "unavailable");
  assert.deepEqual(await readdir(f.directory), []);
  await chmod(f.directory, 0o700);
  const target = join(f.root, "other-file");
  await writeFile(target, "untouched", { mode: 0o600 });
  await symlink(target, f.path);
  assert.equal((await f.run()).captionCache.status, "saved");
  assert.equal(await readFile(target, "utf8"), "untouched");
  assert.equal(f.calls(), 2);
});
test("malformed, invalid and oversized source entries are not saved", async t => {
  const f = await setup(t);
  f.set({ ...success(), transcript: "too short" });
  assert.equal((await f.run()).captionCache.status, "not_saved");
  f.set({ ...success(), transcript: "a".repeat(100001) });
  assert.equal((await f.run()).captionCache.status, "not_saved");
  f.set({ ...success(), format: "supadata_segments" });
  assert.equal((await f.run()).captionCache.status, "not_saved");
  assert.deepEqual(await readdir(f.directory), []);
});

test("approval cache read is provider-free, fails closed for missing, expired or changed channel", async t => {
  const {readCachedCaption}=await import("../lib/reviews/caption-cache.ts");
  const f=await setup(t);
  assert.equal(await readCachedCaption(video,channel,f.options),null);
  assert.equal(f.calls(),0);
  await f.run();
  assert.equal(await readCachedCaption(video,channel,f.options),transcript);
  assert.equal(await readCachedCaption(video,"different",f.options),null);
  f.advance(CAPTION_CACHE_TTL_MS);
  assert.equal(await readCachedCaption(video,channel,f.options),null);
  assert.equal(f.calls(),1);
});

test("cache cleanup removes expired entries, bounds new writes and preserves unrelated files",async t=>{
 const f=await setup(t);
 await f.run();
 const stale=join(f.directory,"stale000001.json");
 await writeFile(stale,"old",{mode:0o600});
 const old=new Date(Date.now()-CAPTION_CACHE_TTL_MS-1000);
 await utimes(stale,old,old);
 await writeFile(join(f.directory,"keep.txt"),"unrelated");
 for(let i=0;i<CAPTION_CACHE_MAX_ENTRIES;i++) await writeFile(join(f.directory,"test"+String(i).padStart(7,"0")+".json"),"old",{mode:0o600});
 const result=await f.run("new00000001");
 assert.equal(result.captionCache.status,"saved");
 const files=await readdir(f.directory);
 assert.ok(!files.includes("stale000001.json"));
 assert.ok(files.includes("new00000001.json"));
 assert.ok(files.includes("keep.txt"));
 assert.equal(files.filter(x=>/^[\w-]{11}\.json$/.test(x)).length,CAPTION_CACHE_MAX_ENTRIES);
});
