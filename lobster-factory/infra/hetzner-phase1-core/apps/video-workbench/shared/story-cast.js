// Card W1 (story consistency): one project's cast across its shots. Pure, no DOM; browser global `StoryCast`, require()
// in Node (tests/w1-story-cast.cjs). The projects page (scripts/projects-0.js) uses it for: a character brought in from
// 「資產→角色」, shots bound to the cast and scenes their words name, and the one prompt a shot's picture and its video use.
(function (root) {
  // Shot size chips and the phrase each adds to the shot prompt.
  const SHOT_SIZES = {
    遠景: "遠景（wide shot）：完整呈現場景環境與人物位置",
    中景: "中景（medium shot）：人物腰部以上與部分環境",
    近景: "近景（close-up）：聚焦人物臉部與表情",
    俯角: "俯角（high angle）：鏡頭由上往下拍",
    仰角: "仰角（low angle）：鏡頭由下往上拍",
  };
  const MAX_REFS = 8;
  const name = (a) => String(a?.name ?? "").trim();

  // The ids of `items` whose name appears in `text`. Longest name first, and a matched occurrence is blanked out, so
  // 「阿明媽媽」 never also binds 「阿明」; two items with the same name bind the first one only.
  function namedIn(text, items) {
    let rest = String(text ?? "");
    const seen = new Set(), out = [];
    const rows = (Array.isArray(items) ? items : []).filter((a) => a?.id && name(a)).map((a, i) => ({ a, i })).sort((x, y) => name(y.a).length - name(x.a).length || x.i - y.i);
    for (const { a } of rows) {
      const n = name(a);
      if (seen.has(n) || !rest.includes(n)) continue;
      seen.add(n);
      out.push({ id: a.id, at: rest.indexOf(n) });
      rest = rest.split(n).join("\u0001".repeat(n.length));
    }
    return out.sort((x, y) => x.at - y.at).map((x) => x.id);
  }

  // Shots -> new shot objects bound by their words (program match, no AI): every cast member named joins characterIds
  // (kept ones stay, none twice); a shot without a scene gets the first scene named. Nothing named = the shot unchanged.
  function bindShots(shots, assets) {
    const cast = assets?.character || [], scenes = assets?.scene || [];
    return (Array.isArray(shots) ? shots : []).map((s) => {
      if (!s || typeof s !== "object") return s;
      const text = String(s.text ?? ""), ids = namedIn(text, cast), had = Array.isArray(s.characterIds) ? s.characterIds : [],
        joined = [...new Set([...had, ...ids])], scene = s.sceneId ? null : namedIn(text, scenes)[0];
      return { ...s, ...(joined.length > had.length ? { characterIds: joined } : {}), ...(scene ? { sceneId: scene } : {}) };
    });
  }

  // The one prompt of a shot (its picture and its video): words, scene line, one 「角色：名稱，外觀描述」 line per bound
  // cast member, shot size, style, the episode's style, project and episode video settings. `style` = the project's
  // style text (the page's styleText). A shot with no cast bound gives the lines the picture prompt had before W1.
  function shotPrompt(p, episode, shot, style) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot?.sceneId),
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      cast = (assets.character || []).filter((a) => ids.includes(a.id));
    return [
      shot?.text,
      scene && "場景：" + [scene.name, scene.descr, scene.time && "時間 " + scene.time].filter(Boolean).join("，"),
      ...cast.map((a) => "角色：" + [name(a), String(a.descr ?? "").trim()].filter(Boolean).join("，")),
      SHOT_SIZES[shot?.shotSize] && "鏡頭：" + SHOT_SIZES[shot.shotSize],
      style,
      episode?.styleOverride,
      p?.settings?.videoPrompt,
      episode?.videoPrompt,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // The reference pictures a shot's own picture uses, at most `max` (the workbench image model's limit): the bound
  // cast, then the chosen scene, taken in turns (each one's first picture, then each one's second ...): up to 4 bound
  // characters each always send one (the scene is also in the prompt); every project reference when nothing is chosen.
  function shotReferences(p, shot, max = 4) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot?.sceneId),
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      cast = (assets.character || []).filter((a) => ids.includes(a.id)),
      chosen = scene || cast.length ? [...cast, scene].filter(Boolean) : null,
      urls = chosen
        ? Array.from({ length: Math.max(0, ...chosen.map((a) => (a.refs || []).length)) }, (_, i) => chosen.map((a) => (a.refs || [])[i])).flat().filter(Boolean)
        : Object.values(assets).flat().flatMap((a) => a?.refs || []);
    return urls.slice(0, max).map((url) => ({ url }));
  }

  // 「從我的角色帶入」: the person's own characters (the demo catalog's ids start with catalog-), named ones only.
  const ownCharacters = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.id === "string" && !c.id.startsWith("catalog-") && name(c));

  // A character page character into a project character draft: name, its setting as descr, main picture then
  // references as refs (no repeats, at most 8, only what `safe` accepts), and the source id. The draft's id and role stay.
  function fromCharacter(draft, c, safe = (u) => typeof u === "string" && u.trim() !== "") {
    const refs = [...new Set([c?.image, ...(Array.isArray(c?.references) ? c.references : [])].filter((u) => safe(u)))].slice(0, MAX_REFS);
    return { ...draft, name: name(c), descr: String(c?.description ?? "").trim(), refs, sourceCharacterId: c?.id };
  }

  const api = { SHOT_SIZES, MAX_REFS, namedIn, bindShots, shotPrompt, shotReferences, ownCharacters, fromCharacter };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StoryCast = api;
})(typeof self === "undefined" ? globalThis : self);
