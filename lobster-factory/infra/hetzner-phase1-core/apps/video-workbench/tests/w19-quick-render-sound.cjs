// Card W19 快速輸出的聲音: settings.music = null | { libraryId } (a music track of the built-in library only) and
// settings.nativeSound = "keep" | "off" go to the main system's quick-render route.
// - neither set: the body is as before (no music, no nativeSound -> the route's "off")
// - a library music track whose file is on this host is accepted; sfx / unknown ids / a missing file / other values refused
// - run(): the library file is registered for the org once (main.ingest) and the route gets its asset id, never a url
"use strict";
const assert = require("node:assert/strict");
const quick = require("../backend/quick-render.cjs");

const pic = "/generated/00000001-0000-4000-8000-000000000000.png";
const input = (settings) => ({ settings: { ratio: "16:9", title: "第一集", scenes: [{ narration: "第一句", url: pic }], ...settings }, link: { projectId: "p1" } });
const ingested = [];
const main = (known = {}) => ({
  assetOf: (u) => ({ [pic]: "a1", ...known })[u] || null, organizationId: () => "org",
  ingest: async (x) => (ingested.push(x), { assetId: "music-asset" }),
});
const onHost = (u) => (u === "/library/mus-m001.mp3" || u === pic ? 1 : null);

// ── request(): accepted / refused ──
const old = quick.request(input({}), main(), onHost);
assert.equal("music" in old, false);
assert.equal("nativeSound" in old, false);
const sent = quick.request(input({ music: { libraryId: "m001" }, nativeSound: "keep" }), main(), onHost);
assert.deepEqual([sent.music, sent.nativeSound], [{ libraryUrl: "/library/mus-m001.mp3" }, "keep"]);
assert.equal(quick.request(input({ music: null, nativeSound: "off" }), main(), onHost).nativeSound, "off");
for (const [settings, msg] of [
  [{ music: { libraryId: "s001" } }, /內建音樂庫/], // a sound effect is not a music bed
  [{ music: { libraryId: "https://evil.test/x.mp3" } }, /內建音樂庫/],
  [{ music: { libraryId: "m002" } }, /還沒放進/], // its file is not on this host
  [{ nativeSound: "loud" }, /原生音/],
]) assert.throws(() => quick.request(input(settings), main(), onHost), msg);

// ── run(): registered once, sent as an asset id ──
(async () => {
  const bodies = [];
  const withCall = (m) => Object.assign(m, { call: async (route, o) => (bodies.push(o.body), { ok: false, status: 500, value: {} }) });
  const job = { id: "j1", input: input({ music: { libraryId: "m001" }, nativeSound: "keep" }) };
  const deps = (m) => ({ main: withCall(m), sizeOf: onHost, fileOf: (u) => (u === "/library/mus-m001.mp3" ? "/lib/mus-m001.mp3" : null) });
  await assert.rejects(quick.run(job, deps(main())));
  assert.deepEqual(bodies[0].music, { assetId: "music-asset" });
  assert.equal(bodies[0].nativeSound, "keep");
  assert.deepEqual(ingested.map((x) => [x.url, x.file, x.origin.kind, x.origin.rightsConfirmed]), [["/library/mus-m001.mp3", "/lib/mus-m001.mp3", "upload", true]]);
  // already registered for this org: reused, not registered again
  await assert.rejects(quick.run(job, deps(main({ "/library/mus-m001.mp3": "kept-asset" }))));
  assert.deepEqual(bodies[1].music, { assetId: "kept-asset" });
  assert.equal(ingested.length, 1);
  console.log("w19-quick-render-sound: ok");
})().catch((e) => { console.error(e); process.exit(1); });
