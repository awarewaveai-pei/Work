// Card W20 (ROADMAP B1): a character's 三視圖 (front / side / back, full body) and 表情表 (six bust expressions, 2 rows of 3), both
// drawn from the main picture. Pure, no DOM; browser global `CharacterSheets`, require() in Node (tests/w20-character-sheets.cjs).
// Stored on the character as `sheets: { turnaround?: url, expressions?: url }`; every sheet url is also in `references`
// (the paths that read references keep seeing it). Invariant: sheets ⊆ references -- `reconcile` drops a sheet whose url
// left the references. The project side carries them through StoryCast.fromCharacter.
(function (root) {
  const KINDS = ["turnaround", "expressions"];
  const LABELS = { turnaround: "三視圖", expressions: "表情表" };
  const MAX_REFS = 8;
  const EXPRESSIONS = ["平靜", "開心", "驚訝", "難過", "生氣", "害怕"];   // operator 2026-12-04: 6, not 3
  const LINES = {
    turnaround: () =>
      "角色三視圖：同一個角色的正面、側面、背面三個全身站姿，由左至右並排，三者身高比例一致。純白背景（白底），沒有任何文字、標註、場景或背景物件。",
    expressions: (list) =>
      `角色表情表：同一個角色的${list.length}種表情胸上特寫，排成兩排、每排三格，依序由左至右、由上而下：${list.join("、")}。每格大小相同，臉的長相完全一樣，只有表情不同。純白背景（白底），沒有任何文字、標註、場景或背景物件。`,
  };

  // The prompt of one sheet: what to draw, the character's own setting, its style (the page's styleText of the
  // character's style, card W3), and that the looks follow the reference (the main picture).
  function prompt(kind, { description = "", style = "", expressions = EXPRESSIONS } = {}) {
    if (!LINES[kind]) throw Error("未知的角色表類型：" + kind);
    return [
      LINES[kind](expressions),
      "臉、髮型、服裝、配件完全照參考圖的角色。",
      String(description || "").trim() && "角色設定：" + String(description).trim(),
      String(style || "").trim() && "風格：" + String(style).trim(),
    ]
      .filter(Boolean)
      .join("\n");
  }

  // The generation inputs of the sheets `kinds` (default both): one image job each, 16:9 (three figures side by side),
  // the only reference = the main picture (refs[0]). No main picture = an error the page shows.
  function jobs({ draft = {}, refs = [], style = "", kinds = KINDS } = {}) {
    const main = Array.isArray(refs) ? refs[0] : null;
    if (!main) throw Error("請先上傳或生成角色主圖，三視圖與表情表以主圖為基準");
    return kinds.map((kind) => ({
      kind,
      input: {
        type: "image",
        operation: "character-angles",
        ratio: "16:9",
        character: { ...draft, references: [main] },
        prompt: prompt(kind, { description: draft.description, style }),
      },
    }));
  }

  // Only the known kinds with a non-empty string url, and only those still in `refs`.
  function reconcile(sheets, refs) {
    const have = new Set(Array.isArray(refs) ? refs : []), out = {};
    for (const k of KINDS) if (typeof sheets?.[k] === "string" && sheets[k] && have.has(sheets[k])) out[k] = sheets[k];
    return out;
  }

  // Set sheet `kind` to `url`: the old sheet of that kind leaves refs, the new url joins at the end (never twice).
  // { sheets, refs } (new objects) or { error } when refs is already full.
  function apply(sheets, refs, kind, url) {
    if (!KINDS.includes(kind)) throw Error("未知的角色表類型：" + kind);
    const old = sheets?.[kind], next = (Array.isArray(refs) ? refs : []).filter((u) => u !== old || u === url);
    if (!next.includes(url)) {
      if (next.length >= MAX_REFS) return { error: `參考圖已滿 ${MAX_REFS} 張，請先刪除一張再套用${LABELS[kind]}` };
      next.push(url);
    }
    return { sheets: reconcile({ ...sheets, [kind]: url }, next), refs: next };
  }

  // Delete sheet `kind`: out of sheets and out of refs.
  function remove(sheets, refs, kind) {
    const old = sheets?.[kind], next = (Array.isArray(refs) ? refs : []).filter((u) => u !== old);
    const rest = { ...sheets };
    delete rest[kind];
    return { sheets: reconcile(rest, next), refs: next };
  }

  const api = { KINDS, LABELS, EXPRESSIONS, prompt, jobs, reconcile, apply, remove };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CharacterSheets = api;
})(typeof self === "undefined" ? globalThis : self);
