// Card W1: the projects page's cast across shots (shared/story-cast.js) -- binding by name, the one shot prompt, old
// projects unchanged, and 「從我的角色帶入」 never listing the demo characters.
"use strict";
const assert = require("node:assert/strict");
const C = require("../shared/story-cast.js");

const cast = [
  { id: "c1", name: "阿明", descr: "短髮，藍色外套" },
  { id: "c2", name: "阿明媽媽", descr: "盤髮，圍裙" },
  { id: "c3", name: "小美", descr: "" },
  { id: "c4", name: "小美", descr: "同名的第二位" },
];
const scenes = [{ id: "s1", name: "豆花店", descr: "木桌", time: "黃昏" }, { id: "s2", name: "海邊" }];

// binding: a name in the words binds, no name no bind, same name once, kept ids stay, a chosen scene is not replaced
{
  const [a, b, c, d] = C.bindShots(
    [
      { id: "1", text: "阿明媽媽在豆花店對小美微笑" },
      { id: "2", text: "空無一人的街道" },
      { id: "3", text: "小美和阿明在海邊，小美回頭", characterIds: ["c1"] },
      { id: "4", text: "阿明走進豆花店", sceneId: "s2" },
    ],
    { character: cast, scene: scenes },
  );
  assert.deepEqual(a.characterIds, ["c2", "c3"], "阿明媽媽 binds alone (never also 阿明); the first 小美 only");
  assert.equal(a.sceneId, "s1");
  assert.deepEqual(b, { id: "2", text: "空無一人的街道" }, "nothing named = the shot unchanged");
  assert.deepEqual(c.characterIds, ["c1", "c3"], "a kept id is not added twice");
  assert.equal(c.sceneId, "s2");
  assert.equal(d.sceneId, "s2", "a chosen scene stays");
  assert.deepEqual(d.characterIds, ["c1"]);
}

// prompt: with / without cast, with / without scene
{
  const p = { assets: { character: cast, scene: scenes }, settings: { videoPrompt: "不要文字" } };
  const e = { styleOverride: "冬季", videoPrompt: "慢動作" };
  assert.equal(
    C.shotPrompt(p, e, { text: "阿明揮手", sceneId: "s1", characterIds: ["c1", "c3"], shotSize: "近景" }, "日系動畫"),
    ["阿明揮手", "場景：豆花店，木桌", "時間與光線：黃昏（整段保持同一個時間和光線）", "角色：阿明，短髮，藍色外套", "角色：小美", "鏡頭：" + C.SHOT_SIZES["近景"], "日系動畫", "冬季", "不要文字", "慢動作"].join("\n"),
  );
  assert.equal(C.shotPrompt(p, e, { text: "阿明揮手" }, "日系動畫"), ["阿明揮手", "日系動畫", "冬季", "不要文字", "慢動作"].join("\n"));
  assert.equal(C.shotPrompt(p, {}, { text: "海浪", characterIds: ["c2"] }, ""), "海浪\n角色：阿明媽媽，盤髮，圍裙\n不要文字", "no scene line when none chosen");
}

// old projects: characters without a source id, shots without characterIds -> no throw; the picture prompt is the
// pre-W1 one (scripts/projects-0.js generateShot before W1, copied here) and binding adds nothing it did not name
{
  const old = JSON.parse(JSON.stringify({
    assets: { character: [{ id: "a1", key: "k", name: "老王", role: "店主", refs: ["/media/a.png"] }], scene: [{ id: "a2", name: "巷口", descr: "雨夜" }], prop: [] },
    settings: { model: "x", videoPrompt: "" },
    episodes: [{ id: "e", shots: [{ id: "s", text: "清晨的街", seconds: 5, sceneId: "a2", shotSize: "遠景" }, { text: "", seconds: 5 }, { id: "z" }] }],
  }));
  const e = old.episodes[0];
  const before = (shot) => {
    const scene = (old.assets.scene || []).find((a) => a.id === shot.sceneId);
    return [shot.text, scene && "場景：" + [scene.name, scene.descr, scene.time && "時間 " + scene.time].filter(Boolean).join("，"), C.SHOT_SIZES[shot.shotSize] && "鏡頭：" + C.SHOT_SIZES[shot.shotSize], "風格", e.styleOverride, old.settings?.videoPrompt, e.videoPrompt].filter(Boolean).join("\n");
  };
  for (const s of e.shots) assert.equal(C.shotPrompt(old, e, s, "風格"), before(s));
  assert.deepEqual(C.bindShots(e.shots, old.assets), e.shots);
  assert.equal(C.shotPrompt({}, undefined, {}, ""), "");
  assert.deepEqual(C.bindShots(undefined, undefined), []);
}

// references sent (Codex review finding 2): a scene with 4 pictures never crowds the bound cast out; nothing chosen = every
// project picture as before
{
  const p = { assets: { scene: [{ id: "s", refs: ["/s1", "/s2", "/s3", "/s4"] }], character: [{ id: "a", refs: ["/a1", "/a2"] }, { id: "b", refs: ["/b1"] }], prop: [{ id: "x", refs: ["/x1"] }] } };
  assert.deepEqual(C.shotReferences(p, { sceneId: "s", characterIds: ["a", "b"] }).map((r) => r.url), ["/a1", "/b1", "/s1", "/a2"]);
  // round 2: four bound characters all send one picture, the scene gives way (its words are in the prompt)
  const four = { assets: { scene: [{ id: "s", refs: ["/s1"] }], character: ["a", "b", "c", "d"].map((id) => ({ id, refs: ["/" + id] })) } };
  assert.deepEqual(C.shotReferences(four, { sceneId: "s", characterIds: ["a", "b", "c", "d"] }).map((r) => r.url), ["/a", "/b", "/c", "/d"]);
  assert.deepEqual(C.shotReferences(p, { sceneId: "s" }).map((r) => r.url), ["/s1", "/s2", "/s3", "/s4"]);
  assert.deepEqual(C.shotReferences(p, {}).map((r) => r.url), ["/s1", "/s2", "/s3", "/s4"]);
  assert.deepEqual(C.shotReferences({ assets: { character: [{ id: "a", refs: ["/a1"] }], scene: [], prop: [{ id: "x", refs: ["/x1"] }] } }, {}).map((r) => r.url), ["/a1", "/x1"]);
}

// 「從我的角色帶入」: no demo character, no nameless one; a pick brings name, setting, pictures (8 at most), source id
{
  const list = [
    { id: "catalog-tanaka", name: "田中 健一", image: "data:image/svg+xml,x" },
    { id: "u1", name: "小美", description: " 雙馬尾 ", image: "/media/m.png", references: ["/media/m.png", ...Array.from({ length: 9 }, (_, i) => "/media/r" + i + ".png")] },
    { id: "u2", name: "  " },
  ];
  assert.deepEqual(C.ownCharacters(list).map((c) => c.id), ["u1"]);
  const draft = C.fromCharacter({ id: "a9", role: "主角", refs: ["/old.png"], name: "x", descr: "y" }, list[1]);
  assert.equal(draft.id, "a9");
  assert.equal(draft.role, "主角");
  assert.equal(draft.name, "小美");
  assert.equal(draft.descr, "雙馬尾");
  assert.equal(draft.sourceCharacterId, "u1");
  assert.equal(draft.refs.length, 8);
  assert.equal(draft.refs[0], "/media/m.png", "main picture first, not repeated");
  assert.deepEqual(C.fromCharacter({}, { id: "u3", name: "n", image: "javascript:x", references: ["/ok.png"] }, (u) => u.startsWith("/")).refs, ["/ok.png"]);
}
console.log("PASS w1-story-cast");
