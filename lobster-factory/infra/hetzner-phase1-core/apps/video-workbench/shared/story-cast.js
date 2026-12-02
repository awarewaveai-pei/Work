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
  // `withStyle` false (W9, the cast route) leaves the two style lines out: castPreamble carries them up front instead.
  function shotLines(p, episode, shot, style, withStyle = true) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot?.sceneId),
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      cast = (assets.character || []).filter((a) => ids.includes(a.id));
    return [
      shot?.text,
      scene && "場景：" + [scene.name, scene.descr, scene.time && "時間 " + scene.time].filter(Boolean).join("，"),
      ...cast.map((a) => "角色：" + [name(a), String(a.descr ?? "").trim()].filter(Boolean).join("，")),
      SHOT_SIZES[shot?.shotSize] && "鏡頭：" + SHOT_SIZES[shot.shotSize],
      withStyle && style,
      withStyle && episode?.styleOverride,
      p?.settings?.videoPrompt,
      episode?.videoPrompt,
    ]
      .filter(Boolean)
      .join("\n");
  }
  const shotPrompt = (p, episode, shot, style) => shotLines(p, episode, shot, style, true);

  // The opening of a 「用角色圖直接生」 prompt, one line each, in this order (cards W8 + W9):
  // 1. full-bleed: W8 -- without it Veo 3.1 played the character sheet itself (off-white art, black side bars) for 3 s.
  // 2. style: W9 -- the project's style and the episode's, said once and first. With the style last and a "take only the
  //    looks" opening, Veo 3.1 turned a paper-cut project into live action. Blank styles = no line at all.
  // 3. what the pictures are for: the sheets give the characters' design AND their art style/texture (W9: never "looks
  //    only"); their plain background and layout are not the picture. Only measured faults are negated: a negated thing
  //    tends to be drawn.
  // `ratio`: an N:N value is used as is, anything else 16:9. `sent` = which kinds of picture actually go out.
  function castPreamble(ratio, sent = { cast: true, scene: false }, styles = []) {
    const r = /^\d+:\d+$/.test(String(ratio ?? "")) ? String(ratio) : "16:9",
      style = (Array.isArray(styles) ? styles : [styles]).map((t) => String(t ?? "").trim().replace(/[\s.。;；,，]+$/u, "")).filter(Boolean).join("; ");
    return [
      `Every frame, from the first to the last, is a full-bleed ${r} shot of the scene described below${sent.cast ? " with the characters in it" : ""}, with no black bars, no split screen and no text.`,
      style && `Art style: ${style}. Every frame of the whole video is drawn in this art style.`,
      sent.cast &&
        "The character reference images are design sheets: keep each character's design (face, hairstyle, outfit, the objects they carry) and the sheets' art style and texture; the sheets' plain backgrounds and layouts are not part of the picture and are replaced entirely by the scene.",
      sent.scene && "The scene reference image shows this shot's location; keep its environment.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  // The opening of a 「從這張畫面開始」 prompt: the style first and once, held for the whole video. 2026-11-30 formal run
  // (paper-cut project, Seedance 2.0 Mini): with the style last, shots 1 and 2 drifted from the paper-cut first frame
  // into 3D animation by the second second; shots 3 and 4 held. Same reason as W9 on the cast route.
  function framePreamble(styles = []) {
    const style = (Array.isArray(styles) ? styles : [styles]).map((t) => String(t ?? "").trim().replace(/[\s.。;；,，]+$/u, "")).filter(Boolean).join("; ");
    return [
      style && `Art style: ${style}.`,
      "The video starts from the given picture as its first frame; every frame, from the first to the last, keeps that picture's art style, colours and texture: no change into 3D, realism or another style.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  // The prompt a shot's video sends. Route "cast" = castPreamble (told which of the sent `refs` are the bound cast's and
  // which the scene's, and given the style) then the shot lines without style; route "frame" (the picture is the first
  // frame) = framePreamble then the shot lines without style. The picture prompt (shotPrompt) is not changed by either.
  function motionPrompt(p, episode, shot, style, route, refs = []) {
    if (route !== "cast") return [framePreamble([style, episode?.styleOverride]), shotLines(p, episode, shot, style, false)].filter(Boolean).join("\n");
    const urls = new Set((Array.isArray(refs) ? refs : []).map((r) => r?.url)), assets = p?.assets || {},
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      has = (list) => list.some((a) => (a.refs || []).some((u) => urls.has(u)));
    const sent = { cast: has((assets.character || []).filter((a) => ids.includes(a.id))), scene: has((assets.scene || []).filter((a) => a.id === shot?.sceneId)) };
    return [castPreamble(p?.ratio, sent, [style, episode?.styleOverride]), shotLines(p, episode, shot, style, false)].filter(Boolean).join("\n");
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

  // Card W2: the seconds a video model makes for a shot -- the smallest length the model allows that is at least the
  // shot's own 時長, else its longest; with more than one picture only multiImageDurations (backend generation-policy.cjs
  // checkVideoImages). A shot without a 時長 gets the model's default, as before W2. The button's seconds and price use this.
  function motionSeconds(m, wanted, count = 1) {
    const allowed = (count > 1 && Array.isArray(m?.multiImageDurations) && m.multiImageDurations.length ? m.multiImageDurations : m?.durations || [])
      .map(Number).filter((s) => Number.isFinite(s) && s > 0).sort((a, b) => a - b);
    const fallback = m?.defaultDurationSec || m?.durations?.[0], n = Number(wanted), target = Number.isFinite(n) && n > 0 ? n : fallback;
    if (!allowed.length) return fallback;
    return allowed.find((s) => s >= target) ?? allowed[allowed.length - 1];
  }

  // Card W2 「從這張畫面開始」: the models that start from the shot's picture (firstFrame); none without a picture.
  // `models` = the ones this host can run at this ratio.
  const frameMotion = (shot, models) =>
    shot?.image ? (Array.isArray(models) ? models : []).filter((m) => m?.firstFrame).map((m) => ({ model: m, seconds: motionSeconds(m, shot.seconds, 1) })) : [];

  // Card W2 「用角色圖直接生」: models taking more than one picture, sent the bound cast's and scene's pictures (at most the
  // model's maxImages). A first-frame model reads one picture as its first frame, so it needs two here. Nothing bound
  // with a picture = no rows and the reason.
  function castMotion(p, shot, models) {
    const assets = p?.assets || {}, ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [], pic = (a) => (a?.refs || []).length > 0;
    const bound = (assets.scene || []).some((a) => a.id === shot?.sceneId && pic(a)) || (assets.character || []).some((a) => ids.includes(a.id) && pic(a));
    if (!bound) return { rows: [], reason: "這個鏡頭還沒綁有參考圖的角色或場景，先在上方點選角色" };
    const rows = (Array.isArray(models) ? models : [])
      .filter((m) => Number(m?.maxImages) > 1)
      .map((m) => {
        const refs = shotReferences(p, shot, m.maxImages);
        return refs.length >= (m.firstFrame ? 2 : 1) ? { model: m, refs, seconds: motionSeconds(m, shot?.seconds, refs.length) } : null;
      })
      .filter(Boolean);
    return { rows, reason: rows.length ? "" : "這個畫面比例沒有能用角色圖的影片模型，或綁的圖不到 2 張" };
  }

  // Card W2: each shot's newest picture job and video job (the job's link.target "shot:<id>", the same jobs the top page
  // settles onto the shot): { [shotId]: { image, video } }, each { busy } while it runs or { error } when it failed. A job
  // with the vendor's own progress (vendorDetail, 筆電) also carries { status, detail } for its 排隊第 n／生成中 m 分 line.
  const RUNNING_DONE = ["succeeded", "cancelled"], FAILED = ["failed", "blocked"];
  // Only what the line shows (queue place, whole minutes): the 30 s heartbeat seconds never redraw the card.
  const shown = (d) => ({ ...(Number.isInteger(d?.position) ? { position: d.position } : {}), ...(Number.isFinite(d?.elapsedSec) ? { elapsedSec: Math.floor(d.elapsedSec / 60) * 60 } : {}) });
  function shotJobs(jobs, shotIds) {
    const want = new Set(shotIds || []), newest = {};
    for (const j of Array.isArray(jobs) ? jobs : []) {
      const id = String(j?.input?.link?.target || "").replace(/^shot:/, ""), type = j?.type ?? j?.input?.type;
      if (!want.has(id) || (type !== "image" && type !== "video")) continue;
      const key = id + "|" + type, was = newest[key];
      if (!was || String(j.createdAt || "") >= String(was.createdAt || "")) newest[key] = j;
    }
    const out = {};
    for (const [key, j] of Object.entries(newest)) {
      const [id, type] = key.split("|"),
        state = FAILED.includes(j.status) ? { error: String(j.error?.message || j.error || "生成失敗") } : RUNNING_DONE.includes(j.status) ? null : { busy: true, ...(j.vendorDetail ? { status: j.status, detail: shown(j.vendorDetail) } : {}) };
      if (state) (out[id] ||= {})[type] = state;
    }
    return out;
  }

  // Card W5 接上一鏡: shot `index` (the 2nd on) can take the last frame of the shot before it when that shot has a video:
  // { index: <that shot's index>, video } | null. Old shots (no id, no steps) answer by the same rule.
  function prevFrame(episode, index) {
    const shots = Array.isArray(episode?.shots) ? episode.shots : [], before = index > 0 ? shots[index - 1] : null;
    return typeof before?.video === "string" && before.video ? { index: index - 1, video: before.video } : null;
  }
  // L4 尾幀: shot `index` can take the next shot's storyboard picture as its last frame (a model with lastFrame):
  // { index: <next shot's index>, image } | null when there is no next shot or it has no picture yet.
  function nextFrame(episode, index) {
    const next = (Array.isArray(episode?.shots) ? episode.shots : [])[index + 1];
    return typeof next?.image === "string" && next.image ? { index: index + 1, image: next.image } : null;
  }
  // Card W5: where the shot's current picture came from when it is a last frame taken by 接上一鏡 (the step setShot wrote,
  // tool "last-frame", from = [{ slot: "shot:<id>" }]): { index } of that shot now, -1 = that shot was deleted; else null.
  function frameSource(episode, shot) {
    if (!shot?.id || !shot.image) return null;
    const step = (Array.isArray(episode?.steps) ? episode.steps : []).findLast((s) => s?.target === "shot:" + shot.id && s.output?.url === shot.image);
    if (step?.tool !== "last-frame") return null;
    const slot = String(step.from?.[0]?.slot || "").replace(/^shot:/, "");
    return { index: (episode.shots || []).findIndex((s) => s?.id && s.id === slot) };
  }

  const api = { SHOT_SIZES, MAX_REFS, namedIn, bindShots, shotPrompt, castPreamble, motionPrompt, shotReferences, ownCharacters, fromCharacter, motionSeconds, frameMotion, castMotion, shotJobs, prevFrame, nextFrame, frameSource };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StoryCast = api;
})(typeof self === "undefined" ? globalThis : self);
