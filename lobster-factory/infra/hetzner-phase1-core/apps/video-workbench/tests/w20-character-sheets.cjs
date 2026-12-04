// Card W20: 三視圖＋表情 -- the two sheet jobs the character page sends, the sheets <-> references rule, and the project
// character (StoryCast.fromCharacter) carrying them. Pure node, deploy gate.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const S = require("../shared/character-sheets.js"), C = require("../shared/story-cast.js");

// The page sends exactly these inputs (one create loop, scripts/characters-0.js), and loads the module first.
const page = fs.readFileSync(path.join(__dirname, "../scripts/characters-0.js"), "utf8");
assert.match(page, /CharacterSheets\.jobs\(\{ draft, refs, style: styleText\(style\), kinds \}\)/);
assert.match(fs.readFileSync(path.join(__dirname, "../pages/characters.html"), "utf8"), /shared\/character-sheets\.js/);

// 2 jobs, 16:9 image, the main picture the only reference, white background, front/side/back and expressions, the style.
const draft = { id: "c1", name: "阿紙", description: "剪紙風小女孩", references: ["/m.png", "/r1.png"] };
const jobs = S.jobs({ draft, refs: ["/m.png", "/r1.png", "/r2.png"], style: "剪紙，紅色宣紙質感" });
assert.deepEqual(jobs.map((j) => j.kind), ["turnaround", "expressions"]);
for (const { input } of jobs) {
  assert.equal(input.type, "image");
  assert.equal(input.ratio, "16:9");
  assert.deepEqual(input.character.references, ["/m.png"]);
  assert.match(input.prompt, /純白背景（白底）/);
  assert.match(input.prompt, /沒有任何文字/);
  assert.match(input.prompt, /風格：剪紙，紅色宣紙質感/);
  assert.match(input.prompt, /角色設定：剪紙風小女孩/);
}
assert.match(jobs[0].input.prompt, /正面、側面、背面三個全身/);
assert.match(jobs[1].input.prompt, /6種表情胸上特寫，排成兩排、每排三格.*平靜、開心、驚訝、難過、生氣、害怕/);
assert.deepEqual(S.jobs({ draft, refs: ["/m.png"], kinds: ["expressions"] }).map((j) => j.kind), ["expressions"], "重生這張 = one job");
assert.throws(() => S.jobs({ draft, refs: [] }), /主圖/);

// apply: the old sheet of that kind leaves the references, the new one joins; full references refuse; delete removes both.
let r = S.apply(undefined, ["/m.png"], "turnaround", "/t1.png");
assert.deepEqual(r, { sheets: { turnaround: "/t1.png" }, refs: ["/m.png", "/t1.png"] });
r = S.apply(r.sheets, r.refs, "turnaround", "/t2.png");
assert.deepEqual(r, { sheets: { turnaround: "/t2.png" }, refs: ["/m.png", "/t2.png"] }, "regenerated = replaced, not added");
assert.match(S.apply({}, Array.from({ length: 8 }, (_, i) => "/" + i), "expressions", "/e.png").error, /已滿 8 張/);
assert.deepEqual(S.remove(r.sheets, r.refs, "turnaround"), { sheets: {}, refs: ["/m.png"] });
assert.deepEqual(S.reconcile({ turnaround: "/gone.png", expressions: "/e.png", x: "/e.png" }, ["/e.png"]), { expressions: "/e.png" });

// fromCharacter: sheets come right after the main picture (never cut by the 8 limit) and as `sheets`; old characters unchanged.
const many = ["/m.png", ...Array.from({ length: 9 }, (_, i) => "/r" + i + ".png")];
const withSheets = C.fromCharacter({ id: "a1", sheets: { turnaround: "/stale.png" } }, { id: "u1", name: "阿紙", image: "/m.png", references: [...many, "/t.png", "/e.png"], sheets: { turnaround: "/t.png", expressions: "/e.png" } });
assert.deepEqual(withSheets.refs.slice(0, 3), ["/m.png", "/t.png", "/e.png"]);
assert.equal(withSheets.refs.length, C.MAX_REFS);
assert.deepEqual(withSheets.sheets, { turnaround: "/t.png", expressions: "/e.png" });
const old = { id: "u2", name: "舊", image: "/m.png", references: many };
const before = C.fromCharacter({ id: "a2", role: "主角", sheets: { turnaround: "/stale.png" } }, old);
assert.equal("sheets" in before, false, "no sheets on the character = none on the project character (a stale one dropped)");
assert.deepEqual(before.refs, many.slice(0, 8));
assert.deepEqual(C.fromCharacter({}, { id: "u3", name: "n", image: "/m.png", sheets: { turnaround: "javascript:x" } }, (u) => u.startsWith("/")).sheets, undefined, "unsafe sheet url dropped");
console.log("PASS w20-character-sheets");
