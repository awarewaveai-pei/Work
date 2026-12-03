// Card G5 時間與光線 (shared/story-cast.js timeLight): a scene's time + light go into every shot of that scene, in the
// picture prompt and in both video routes, so cuts keep one light; a shot's own `light` replaces it for that shot only;
// a project with neither (every project before G5) sends the prompt it sent before. Pure node: deploy gate.
"use strict";
const assert = require("node:assert/strict");
const C = require("../shared/story-cast.js");

const scene = { id: "sc", name: "書房", descr: "木書桌", refs: ["/media/layout.png"] };
const p = {
  ratio: "16:9",
  assets: { scene: [{ ...scene, time: "深夜", light: "檯燈暖光" }], character: [{ id: "c", name: "小夜", refs: ["/media/c.png"] }], prop: [] },
  settings: {},
};
const e = { id: "e", shots: [] };
const s1 = { id: "s1", text: "她翻開塔羅牌", sceneId: "sc", characterIds: ["c"] },
  s2 = { id: "s2", text: "她抬頭", sceneId: "sc" },
  flashback = { id: "s3", text: "小時候的她", sceneId: "sc", light: "白天、窗外自然光" },
  none = { id: "s4", text: "街景" };
const LINE = "時間與光線：深夜，檯燈暖光（整段保持同一個時間和光線）";

// 1 every shot of the scene carries the same line: picture prompt, the job built from it, and both video routes
for (const s of [s1, s2]) {
  assert.ok(C.shotPrompt(p, e, s, "剪紙").split("\n").includes(LINE), s.id);
  assert.ok(C.shotImageJob(p, e, s, "剪紙").prompt.includes(LINE), s.id + " job");
  assert.ok(C.motionPrompt(p, e, s, "剪紙", "frame").includes(LINE), s.id + " frame video");
  assert.ok(C.motionPrompt(p, e, s, "剪紙", "cast", [{ url: "/media/c.png" }]).includes(LINE), s.id + " cast video");
}
assert.ok(C.shotPrompt(p, e, s1, "").includes("場景：書房，木書桌"), "the scene line stays");
console.log("PASS 1 場景的時間與光線帶進每一鏡：生圖提示、送出的任務、兩種影片提示");

// 2 a shot's own light replaces the scene's for that shot only; one without a scene says nothing unless it has its own
assert.equal(C.timeLight(p, flashback), "白天、窗外自然光");
assert.ok(C.shotPrompt(p, e, flashback, "").includes("時間與光線：白天、窗外自然光") && !C.shotPrompt(p, e, flashback, "").includes("深夜"));
assert.equal(C.timeLight(p, s2), "深夜，檯燈暖光");
assert.equal(C.timeLight(p, none), "");
assert.equal(C.timeLight(p, { ...none, light: "  " }), "", "blank = 照場景");
assert.equal(C.timeLight(p, { ...none, light: "正午" }), "正午");
console.log("PASS 2 鏡頭自己的時間與光線只換掉這一鏡；空白＝照場景");

// 3 old data: a scene with neither time nor light (every project before G5) -> no line, the prompt it sent before;
// a scene with only the old time chip keeps it (now on its own line); the room-layout picture is a scene reference
const old = JSON.parse(JSON.stringify({ ...p, assets: { ...p.assets, scene: [scene] } }));
for (const s of [s1, s2]) {
  const before = [s.text, "場景：書房，木書桌", s.characterIds ? "角色：小夜" : "", "剪紙"].filter(Boolean).join("\n");
  assert.equal(C.shotPrompt(old, e, s, "剪紙"), before, s.id + " old project");
}
const onlyTime = JSON.parse(JSON.stringify({ ...p, assets: { ...p.assets, scene: [{ ...scene, time: "夜晚" }] } }));
assert.equal(C.timeLight(onlyTime, s2), "夜晚");
assert.ok(C.shotReferences(old, s2).some((r) => r.url === "/media/layout.png"), "室內配置圖 goes out as the scene's reference");
assert.ok(C.TIMES.length && C.LIGHTS.length && C.TIMES.includes("夜晚"), "chips");
console.log("PASS 3 舊專案沒填＝提示不變；只有舊的時間按鈕的照樣帶；室內配置圖當場景參考圖送出");
