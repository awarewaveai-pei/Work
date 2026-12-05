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
  // Card P0-C1 運鏡: one chip per camera move and the sentence its video prompt gets (English: the video models follow
  // English camera terms; placed right after the style lines, the W9 "style first" position rule). Not measured per model
  // yet (ROADMAP C1 paid check pending): plain film-grammar wording every model documents.
  const CAMERA = {
    固定: "Camera: locked-off static shot, the camera does not move.",
    推: "Camera: slow dolly in (push in) toward the subject.",
    拉: "Camera: slow dolly out (pull back) away from the subject.",
    左右搖: "Camera: smooth horizontal pan.",
    上下搖: "Camera: smooth vertical tilt.",
    跟拍: "Camera: tracking shot following the subject as it moves.",
    環繞: "Camera: slow orbit around the subject.",
    升: "Camera: crane up, rising slowly.",
    降: "Camera: crane down, descending slowly.",
    手持: "Camera: handheld, slight natural shake.",
    緩慢推近: "Camera: very slow, subtle push in for the whole shot.",
  };
  // R42-B 運鏡要做得到. POST_CAMERA = moves a flat crop + scale can make on the finished clip (backend/post-camera.cjs
  // MOVES has the geometry; tests/r42-camera.cjs keeps the two lists equal): free and always works, so a model not
  // measured doing one gets 固定 in its prompt and the move is made in post. DEPTH_CAMERA = moves that need parallax (a
  // crop cannot fake them): only a model measured doing them (cameraMoves "ok") makes them for sure.
  const POST_CAMERA = ["推", "拉", "左右搖", "上下搖", "緩慢推近"];
  const DEPTH_CAMERA = ["環繞", "升", "降", "跟拍"];
  // A model row's measured result for a move (generation-policy.cjs CAMERA_MOVES): "ok" | "no" | "unverified"; became =
  // what the model made instead (e.g. 推), when measured.
  function cameraSupport(model, move) {
    const v = model?.cameraMoves?.[move];
    return v === "ok" ? { support: "ok" } : typeof v === "string" && v ? { support: "no", became: v } : { support: "unverified" };
  }
  // How shot camera `move` is made with `model` (`models` = the rows the person may switch to): null = no move;
  // { via: "model" | "post", support, became?, suggest: [rows measured "ok" for it] }.
  function cameraPlan(model, move, models = []) {
    if (!Object.hasOwn(CAMERA, String(move ?? ""))) return null;
    const own = cameraSupport(model, move);
    if (own.support === "ok") return { via: "model", ...own, suggest: [] };
    if (POST_CAMERA.includes(move)) return { via: "post", ...own, suggest: [] };
    const suggest = DEPTH_CAMERA.includes(move) ? (Array.isArray(models) ? models : []).filter((m) => m && m.id !== model?.id && m.available !== false && cameraSupport(m, move).support === "ok") : [];
    return { via: "model", ...own, suggest };
  }

  // Card P0-A1: how a shot joins the one before it. 接上一鏡 = it starts on that shot's last frame (match on action);
  // 新場景 = its own picture. Absent = 新場景 (old shots, the first shot).
  const CONTINUITY = ["接上一鏡", "新場景"];
  const joinsPrev = (episode, index) => index > 0 && episode?.shots?.[index]?.continuity === "接上一鏡";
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
  // Card P0-A2: AI 分鏡's own 景別／運鏡／接法 for shot i, each kept only when it is one of the chips (else left empty
  // for the person). The first shot never joins a shot before it.
  function directorPicks(s, i) {
    const size = String(s?.shotSize ?? "").trim(), camera = String(s?.camera ?? "").trim(), cont = String(s?.continuity ?? "").trim();
    return {
      ...(Object.hasOwn(SHOT_SIZES, size) ? { shotSize: size } : {}),
      ...(Object.hasOwn(CAMERA, camera) ? { camera } : {}),
      ...(i > 0 && CONTINUITY.includes(cont) ? { continuity: cont } : {}),
    };
  }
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
  // `named` (R42): the ids of cast members a video sees in its pictures -- their line is the name only (「角色：小夜」):
  // the picture is the one source of how they look, and a description saying otherwise (black hair vs a red paper-cut
  // picture) made Seedance redraw the person (2026-12-03, DISPATCH R42). Others keep their description.
  // Card G5: 「時間與光線」 -- the same line in every shot of a scene (its time chip + its light), so cuts keep one light;
  // a shot's own `light` (e.g. a flashback by day) replaces it for that shot. "" = nothing set = no line (old projects).
  function timeLight(p, shot) {
    const own = String(shot?.light ?? "").trim();
    if (own) return own;
    const scene = (p?.assets?.scene || []).find((a) => a.id === shot?.sceneId);
    return scene ? [scene.time, scene.light].map((t) => String(t ?? "").trim()).filter(Boolean).join("，") : "";
  }
  function shotLines(p, episode, shot, style, withStyle = true, named = new Set()) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot?.sceneId),
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      cast = (assets.character || []).filter((a) => ids.includes(a.id)),
      light = timeLight(p, shot);
    return [
      shot?.text,
      scene && "場景：" + [scene.name, scene.descr].filter(Boolean).join("，"),
      light && "時間與光線：" + light + "（整段保持同一個時間和光線）",
      ...cast.map((a) => "角色：" + [name(a), !named.has(a.id) && String(a.descr ?? "").trim()].filter(Boolean).join("，")),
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
  // R42: every video route starts from pictures, so a cast member in them is named only (shotLines `named`): route
  // "frame" = every bound member (the first frame shows them); route "cast" = the members whose pictures were sent.
  // `camera` = the camera chip whose sentence goes in (cameraPlan: a move done in post sends 固定 instead).
  function motionPrompt(p, episode, shot, style, route, refs = [], camera = shot?.camera) {
    const line = CAMERA[camera] || "", assets = p?.assets || {},
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      bound = (assets.character || []).filter((a) => ids.includes(a.id));
    if (route !== "cast") return [framePreamble([style, episode?.styleOverride]), line, shotLines(p, episode, shot, style, false, new Set(bound.map((a) => a.id)))].filter(Boolean).join("\n");
    const urls = new Set((Array.isArray(refs) ? refs : []).map((r) => r?.url)),
      seen = (a) => (a.refs || []).some((u) => urls.has(u));
    const sent = { cast: bound.some(seen), scene: (assets.scene || []).filter((a) => a.id === shot?.sceneId).some(seen) };
    return [castPreamble(p?.ratio, sent, [style, episode?.styleOverride]), line, shotLines(p, episode, shot, style, false, new Set(bound.filter(seen).map((a) => a.id)))].filter(Boolean).join("\n");
  }

  // Card P0-G1: the job input of a shot's picture -- the one shape the projects page (生成畫面, 一鍵成片 on the page) and
  // the server's 一鍵成片 runner (backend/auto-run.cjs) send. sceneModel = the main system's scene model row or null.
  function shotImageJob(p, episode, shot, style, sceneModel = null, submission = {}) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot.sceneId),
      cast = (assets.character || []).filter((a) => (shot.characterIds || []).includes(a.id)),
      ids = { projectId: p.id, episodeId: episode.id, shotId: shot.id };
    return {
      type: "image",
      operation: "project-shot",
      ...submission,
      prompt: shotPrompt(p, episode, shot, style),
      ratio: p.ratio,
      references: { images: sceneModel ? sceneReferences(p, shot, sceneModel) : shotReferences(p, shot) },
      ...(sceneModel ? { settings: { imageModel: sceneModel.id, ratio: p.ratio } } : {}),
      ...ids,
      link: { ...ids, tool: "generator", step: "shot", target: "shot:" + shot.id },
      ...(scene ? { sceneId: scene.id } : {}),
      ...(cast.length ? { characterIds: cast.map((a) => a.id) } : {}),
      ...(SHOT_SIZES[shot.shotSize] ? { shotSize: shot.shotSize } : {}),
    };
  }

  // Card P0-B2: photo-like style vs drawn style, from the project's style row (`row` = next-admin VIDEO_STYLE_CATALOG
  // row of the project's style, or null) and its style text. Measured 2026-11-29/30 (next-admin MeasuredRuns): drawn
  // styles (paper-cut) = Seedance 2.0 Mini best and Gemini softens them; real people = Gemini Omni best and Seedance
  // refuses a real face (E005). "photo" | "drawn".
  const PHOTO_STYLES = new Set(["video-cinematic", "video-documentary", "video-commercial", "art-f4b418f7", "legacy-0", "legacy-2", "legacy-3", "legacy-5", "legacy-6"]);
  const PHOTO_WORDS = /photo|photoreal|realistic|cinematic|documentary|live[- ]action|寫實|真人|實拍|照片|攝影|電影感|紀錄/i;
  function styleKind(row, text) {
    if (row && row.id !== "legacy-8") return PHOTO_STYLES.has(row.id) ? "photo" : "drawn";
    return PHOTO_WORDS.test(String(text ?? "")) ? "photo" : "drawn";
  }
  // The video model order a style recommends (first available wins; providers' own order after these).
  const MOTION_ORDER = { drawn: ["seedance-2-0-mini", "kling-v4-flash", "gemini-omni-1.2-flash"], photo: ["gemini-omni-1.2-flash", "kling-v4-flash", "seedance-2-0-mini"] };
  const byOrder = (models, order) => order.map((id) => models.find((m) => m?.id === id)).filter(Boolean);
  // The one recommended model of a route ("frame" = first-frame models only; "cast" = several pictures) or null.
  function recommendedMotion(kind, models, route) {
    // A model that needs a last frame (L4 筆電) is never picked for the person: it waits on 「用下一鏡的分鏡圖當尾幀」.
    const list = (Array.isArray(models) ? models : []).filter((m) => m && m.available !== false && !m.lastFrameRequired && (route === "frame" ? m.firstFrame : Number(m.maxImages) > 1));
    return byOrder(list, MOTION_ORDER[kind] || MOTION_ORDER.drawn)[0] || list[0] || null;
  }
  // Card P0-A1/B2 一鍵成片 「動起來」: how shot `index` is made to move, with no click. { model, route, refs, seconds } | null.
  // A shot that joins the one before (接上一鏡) starts on its picture (= that shot's last frame): a first-frame model.
  // Else a drawn style starts from its own picture too (Seedance keeps the picture's style); a photo style sends the bound
  // cast's pictures to Gemini when there are any (best for real people), else starts from the picture.
  // `refused` = model ids the vendor already refused for this shot (E005): never picked again.
  function autoMotion(p, episode, index, models, kind, refused = []) {
    const shot = episode?.shots?.[index], usable = (Array.isArray(models) ? models : []).filter((m) => !refused.includes(m?.id) && !m?.lastFrameRequired);
    if (!shot?.image) return null;
    const frame = () => {
      const m = recommendedMotion(kind, usable, "frame");
      return m ? { model: m, route: "frame", refs: [{ url: shot.image }], seconds: frameSeconds(m, shot) } : null;
    };
    if (joinsPrev(episode, index) || kind !== "photo") return frame();
    const rows = castMotion(p, shot, usable).rows,
      asCast = (r) => r && { model: r.model, route: "cast", refs: r.refs, seconds: r.seconds };
    return asCast(rows.find((r) => r.model.id === MOTION_ORDER.photo[0])) || frame() || asCast(rows[0]) || null;
  }
  // Card H2: a failed clip whose job carries errorCode (a known, unbilled vendor error) is sent once more on the model
  // the same style rule picks next. null = no other model can make this shot.
  function resendRow(p, episode, index, failed, models, kind) {
    const refused = [failed?.input?.settings?.model], shot = episode?.shots?.[index];
    let row = autoMotion(p, episode, index, models, kind, refused);
    if (!row && shot && !shot.image) { // made from the cast's pictures only
      const rows = castMotion(p, shot, (models || []).filter((m) => !refused.includes(m?.id))).rows,
        model = recommendedMotion(kind, rows.map((r) => r.model), "cast"), r = rows.find((x) => x.model === model);
      row = r ? { model: r.model, route: "cast", refs: r.refs, seconds: r.seconds } : null;
    }
    if (!row) return null;
    const usd = Math.round(Number(row.model.usdPerSec || 0) * row.seconds * 1e6) / 1e6;
    return { ...row, resend: { from: refused[0], label: row.model.label || row.model.id, usd, estimate: !!row.model.estimate } };
  }
  // The job input of a shot's video (projects page 讓這鏡動起來 and the server runner). `row` = { model, route, refs, seconds }.
  // R42: personCheck = the host compares the clip's person with the pictures sent (backend/person-check.cjs) and lands
  // the answer on the shot; postCamera = the camera move made in post (cameraPlan "post"), its prompt says 固定.
  // Card I1: row.draftRun (a row's draft, only from the page's 草稿 button) = the cheap run: its resolution and seconds,
  // link.target "draft:<id>" so settle keeps it as a step of the episode and never lands it on the shot (shotDrafts reads
  // it); no person check (the draft never reaches a cut). The one-click runner never sets draftRun.
  // The pictures a run of `row` sends for this shot: { images, lastFrame? } (motionJob's references). The one list a draft
  // records (draftFrom) and shotDrafts compares against, so a draft is offered only while a full run would send the same.
  const motionPictures = (shot, row) => row.route === "cast"
    ? { images: row.refs || [] }
    : { images: [{ url: shot.image }], ...(row.model.lastFrame && shot.endFrame?.url ? { lastFrame: [{ url: shot.endFrame.url }] } : {}) };
  // slot "shot:<id>" = the first frame (frame route), "end" = the last frame, "ref" = a cast picture.
  const draftFrom = (shot, row) => {
    const { images, lastFrame } = motionPictures(shot, row);
    return [...images.map((r) => ({ slot: row.route === "cast" ? "ref" : "shot:" + shot.id, key: r.url })), ...(lastFrame || []).map((r) => ({ slot: "end", key: r.url }))];
  };
  function motionJob(p, episode, shot, style, row, submission = {}) {
    const cast = row.route === "cast", plan = cameraPlan(row.model, shot.camera), post = plan?.via === "post",
      draft = row.draftRun || null, seconds = draft ? draft.seconds : row.seconds;
    return {
      type: "video",
      ...submission,
      ...(row.resend ? { resend: row.resend } : {}),
      ...(row.regen ? { regen: row.regen } : {}), // card B3: the one automatic re-make of a clip the check called low
      personCheck: !draft,
      ...(post ? { postCamera: shot.camera } : {}),
      prompt: motionPrompt(p, episode, shot, style, cast ? "cast" : "frame", row.refs, post ? "固定" : shot.camera),
      model: row.model.id,
      duration: seconds,
      ratio: p.ratio,
      settings: { model: row.model.id, ratio: p.ratio, duration: seconds, ...(draft ? { quality: draft.resolution, draft: true } : {}) },
      references: motionPictures(shot, row),
      link: { projectId: p.id, episodeId: episode.id, shotId: shot.id, tool: "generator", step: draft ? "draft" : "shot", target: (draft ? "draft:" : "shot:") + shot.id,
        // A draft records every picture it was sent (draftFrom); a full clip only its first frame, as before.
        ...(draft ? { from: draftFrom(shot, row) } : cast ? {} : { from: [{ slot: "shot:" + shot.id, key: shot.image }] }) },
    };
  }
  // Card I1: the draft a model row offers for a full run of `seconds` (count pictures, last = with a last frame):
  // { resolution, seconds, usd } | null. The model's draft (generation-policy.cjs draftOf) is its lower resolution at the
  // same length, else its shortest allowed length at 720p -- none when that is not shorter (nothing cheaper to see).
  function motionDraft(m, seconds, count = 1, last = false) {
    const d = m?.draft;
    if (!d || !Number.isFinite(Number(d.usdPerSec))) return null;
    const s = d.seconds == null ? seconds : motionSeconds(m, d.seconds, count, last);
    if (d.resolution === "720p" && !(s < seconds)) return null;
    return { resolution: d.resolution, seconds: s, usd: Math.round(Number(d.usdPerSec) * s * 1e6) / 1e6, estimate: !!m.estimate };
  }
  // Card I1: a shot's drafts (settled draft:<id> jobs), newest first: { url, model, seconds, resolution, route }. Only a
  // draft whose pictures (first frame, last frame, cast pictures) are exactly what the full run of its model would send
  // now (rows = { frame, cast }: frameMotion / castMotion rows) -- any other shows motion of other pictures.
  function shotDrafts(episode, shot, rows = {}) {
    if (!shot?.id) return [];
    const key = (list) => JSON.stringify((list || []).map((f) => [f.slot, f.key]));
    return (Array.isArray(episode?.steps) ? episode.steps : [])
      .filter((s) => s?.target === "draft:" + shot.id && s.output?.url)
      .map((s) => ({ step: s, route: String(s.from?.[0]?.slot || "").startsWith("shot:") ? "frame" : "cast" }))
      .filter(({ step, route }) => {
        const row = (rows[route] || []).find((r) => r.model.id === step.settings?.model);
        return !!row && key(step.from) === key(draftFrom(shot, { ...row, route }));
      })
      .map(({ step: s, route }) => ({ url: s.output.url, model: s.settings?.model, seconds: Number(s.settings?.duration), resolution: s.settings?.quality, route }))
      .reverse();
  }

  // The reference pictures a shot's own picture uses, at most `max` (the workbench image model's limit): the bound
  // cast, then the chosen scene, taken in turns (each one's first picture, then each one's second ...): up to 4 bound
  // characters each always send one (the scene is also in the prompt); every project reference when nothing is chosen.
  // Card P0-B1: which sheet follows a character's main picture for this shot -- 近景 the 表情表 (face and expression),
  // 遠景／中景 the 三視圖 (whole figure); any other size keeps the character's own order. Main picture always first.
  function bySize(a, size) {
    const refs = Array.isArray(a?.refs) ? a.refs : [],
      first = size === "近景" ? a?.sheets?.expressions : size === "遠景" || size === "中景" ? a?.sheets?.turnaround : null;
    if (!first || refs.indexOf(first) < 1) return refs;
    return [refs[0], first, ...refs.slice(1).filter((u) => u !== first)];
  }
  function shotReferences(p, shot, max = 4) {
    const assets = p?.assets || {},
      scene = (assets.scene || []).find((a) => a.id === shot?.sceneId),
      ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [],
      cast = (assets.character || []).filter((a) => ids.includes(a.id)),
      chosen = scene || cast.length ? [...cast, scene].filter(Boolean) : null,
      refsOf = (a) => bySize(a, shot?.shotSize),
      urls = chosen
        ? Array.from({ length: Math.max(0, ...chosen.map((a) => refsOf(a).length)) }, (_, i) => chosen.map((a) => refsOf(a)[i])).flat().filter(Boolean)
        : Object.values(assets).flat().flatMap((a) => a?.refs || []);
    return urls.slice(0, max).map((url) => ({ url }));
  }

  // Card G4: the references a main-system scene model is sent (row = capabilities sceneImage model: refs = how many it takes,
  // cast = one person's picture only, never a scene's). [] for a text-only model or a cast model on a shot without a cast picture.
  function sceneReferences(p, shot, row) {
    const n = Math.max(0, Number(row?.refs) || 0);
    if (!n) return [];
    if (!row.cast) return shotReferences(p, shot, n);
    const ids = Array.isArray(shot?.characterIds) ? shot.characterIds : [];
    return (p?.assets?.character || []).some((a) => ids.includes(a.id) && a.refs?.length) ? shotReferences(p, { ...shot, sceneId: null }, 1) : [];
  }

  // 「從我的角色帶入」: the person's own characters (the demo catalog's ids start with catalog-), named ones only.
  const ownCharacters = (list) => (Array.isArray(list) ? list : []).filter((c) => c && typeof c.id === "string" && !c.id.startsWith("catalog-") && name(c));

  // A character page character into a project character draft: name, its setting as descr, main picture, then its
  // sheets (card W20: 三視圖 turnaround, 表情表 expressions -- right after the main picture so the 8 cut never drops
  // them), then references as refs (no repeats, at most 8, only what `safe` accepts), and the source id. The draft's id
  // and role stay. `sheets` ({ turnaround?, expressions? }, each url also in refs) only when the character has one; a
  // draft's old sheets never outlive a character without them.
  const SHEET_KINDS = ["turnaround", "expressions"];
  function fromCharacter(draft, c, safe = (u) => typeof u === "string" && u.trim() !== "") {
    const own = SHEET_KINDS.map((k) => [k, c?.sheets?.[k]]).filter(([, u]) => typeof u === "string" && safe(u));
    const refs = [...new Set([c?.image, ...own.map(([, u]) => u), ...(Array.isArray(c?.references) ? c.references : [])].filter((u) => safe(u)))].slice(0, MAX_REFS);
    const sheets = Object.fromEntries(own.filter(([, u]) => refs.includes(u)));
    const { sheets: _old, ...rest } = draft || {};
    return { ...rest, name: name(c), descr: String(c?.description ?? "").trim(), refs, ...(Object.keys(sheets).length ? { sheets } : {}), sourceCharacterId: c?.id };
  }

  // Card W2: the seconds a video model makes for a shot -- the smallest length the model allows that is at least the
  // shot's own 時長, else its longest; with more than one picture only multiImageDurations (backend generation-policy.cjs
  // checkVideoImages). A shot without a 時長 gets the model's default, as before W2. The button's seconds and price use this.
  // last = the run carries a last frame (C2): its lengths are the model's lastFrameDurations when it has them.
  function motionSeconds(m, wanted, count = 1, last = false) {
    const own = last && Array.isArray(m?.lastFrameDurations) && m.lastFrameDurations.length ? m.lastFrameDurations : count > 1 && Array.isArray(m?.multiImageDurations) && m.multiImageDurations.length ? m.multiImageDurations : null;
    const allowed = (own || m?.durations || [])
      .map(Number).filter((s) => Number.isFinite(s) && s > 0).sort((a, b) => a - b);
    const fallback = m?.defaultDurationSec || m?.durations?.[0], n = Number(wanted), target = Number.isFinite(n) && n > 0 ? n : fallback;
    if (!allowed.length) return fallback;
    return allowed.find((s) => s >= target) ?? allowed[allowed.length - 1];
  }

  // Card W2 「從這張畫面開始」: the models that start from the shot's picture (firstFrame); none without a picture.
  // `models` = the ones this host can run at this ratio.
  // C2: a shot with a last frame (shot.endFrame) sends it to a model that takes one (motionJob), so its seconds fit that.
  // Card I1: each row also carries its draft (motionDraft), the 草稿 button beside it.
  const frameSeconds = (m, shot) => motionSeconds(m, shot?.seconds, 1, !!(m?.lastFrame && shot?.endFrame?.url));
  const frameMotion = (shot, models) =>
    shot?.image ? (Array.isArray(models) ? models : []).filter((m) => m?.firstFrame).map((m) => ({ model: m, seconds: frameSeconds(m, shot), draft: motionDraft(m, frameSeconds(m, shot), 1, !!(m?.lastFrame && shot?.endFrame?.url)) })) : [];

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
        const seconds = motionSeconds(m, shot?.seconds, refs.length);
        return refs.length >= (m.firstFrame ? 2 : 1) ? { model: m, refs, seconds, draft: motionDraft(m, seconds, refs.length) } : null;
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
      // Card I1: a draft job (draft:<id>) is its own kind beside the shot's image and video; card E3: so is its line's
      // character voice (voice:<id>).
      const [, place, id] = /^(shot|draft|voice):(.*)$/.exec(String(j?.input?.link?.target || "")) || [], type = place === "shot" ? j?.type ?? j?.input?.type : place;
      if (!want.has(id) || !["image", "video", "draft", "voice"].includes(type)) continue;
      const key = id + "|" + type, was = newest[key];
      if (!was || String(j.createdAt || "") >= String(was.createdAt || "")) newest[key] = j;
    }
    const out = {};
    for (const [key, j] of Object.entries(newest)) {
      const [id, type] = key.split("|"),
        state = FAILED.includes(j.status) ? { error: String(j.error?.message || j.error || "生成失敗") } : RUNNING_DONE.includes(j.status) ? null : { busy: true, ...(j.vendorDetail ? { status: j.status, detail: shown(j.vendorDetail) } : {}) };
      const resend = j.input?.resend, regen = j.input?.regen;
      if (state || resend || regen) (out[id] ||= {})[type] = { ...state, ...(resend ? { resend } : {}), ...(regen ? { regen } : {}) };
    }
    return out;
  }

  // Card W5 接上一鏡: shot `index` (the 2nd on) can take the last frame of the shot before it when that shot has a video:
  // { index: <that shot's index>, video } | null. Old shots (no id, no steps) answer by the same rule.
  function prevFrame(episode, index) {
    const shots = Array.isArray(episode?.shots) ? episode.shots : [], before = index > 0 ? shots[index - 1] : null;
    return typeof before?.video === "string" && before.video ? { index: index - 1, video: before.video } : null;
  }
  // L4 / C2 尾幀: shot `index` can take the next shot's storyboard picture as its last frame (a model with lastFrame):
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

  // Card E3: a character's own voice. character.voice = { model: speech row id, voice: its voice id, emotion: a 語氣 sentence,
  // kept "" for a row that does not speak one (Edge, ElevenLabs: speech.cjs styled) }. A shot's line is spoken by
  // shot.speaker only when that character is bound to the shot (characterIds) and has a voice; anyone else = the narrator.
  function speakerOf(p, shot) {
    const id = shot?.speaker;
    if (!id || !(Array.isArray(shot?.characterIds) ? shot.characterIds : []).includes(id)) return null;
    const c = (p?.assets?.character || []).find((a) => a?.id === id);
    return c?.voice?.model && c.voice.voice ? c : null;
  }
  const spokenText = (shot) => String(shot?.line ?? "").trim();
  // What a voiced line was made from; a different key now (other voice, emotion or words) = that clip is not this line's.
  const voiceKey = (c, line) => [c.id, c.voice.model, c.voice.voice, c.voice.emotion || "", line].join("|");
  // The paid job that speaks a shot's line in its speaker's voice (api.cjs audio job; priced and charged there, once),
  // or null (no speaker, no line). rows = capabilities speech.models: a row that is not live and available sends nothing;
  // the emotion goes only to a row that speaks one (styled).
  function lineVoiceJob(p, episode, shot, rows) {
    const c = speakerOf(p, shot), line = spokenText(shot);
    if (!c || !line || !shot.id) return null;
    const row = (Array.isArray(rows) ? rows : []).find((r) => r?.id === c.voice.model);
    if (!row?.available) return null;
    const emotion = row.styled ? String(c.voice.emotion || "").trim() : "";
    return {
      type: "audio", operation: "voice", prompt: line, speechModel: row.id, voice: c.voice.voice, ...(emotion ? { instructions: emotion } : {}),
      settings: { voiceKey: voiceKey(c, line) },
      link: { projectId: p.id, episodeId: episode.id, tool: "voice", step: "sound", target: "voice:" + shot.id, from: [{ slot: "line:" + shot.id, key: line }] },
    };
  }
  // The url of the clip that speaks this shot's line now (its newest settled voice step with today's key), else null.
  function spokenLine(p, episode, shot) {
    const c = speakerOf(p, shot), line = spokenText(shot);
    if (!c || !line) return null;
    const key = voiceKey(c, line);
    return (Array.isArray(episode?.steps) ? episode.steps : []).findLast((s) => s?.target === "voice:" + shot.id && s.settings?.voiceKey === key && s.output?.url)?.output.url ?? null;
  }
  // Card E3b: what voicing a line is expected to cost (US$) from its row's button price (capabilities speech.models[].price =
  // provider-cost.cjs speechPrice): per 1000 characters, or per audio minute with the line read at 3 characters a second
  // (slow speech, so the estimate errs high). null = the row has no price (the server refuses such a job too).
  const LINE_CHARS_PER_MIN = 180;
  function lineVoiceUsd(row, line) {
    const price = row?.price, n = String(line ?? "").trim().length, usd = Number(price?.usd);
    if (!price || !Number.isFinite(usd) || usd < 0) return null;
    return usd * (price.unit === "千字" ? n / 1000 : Math.max(n, 1) / LINE_CHARS_PER_MIN);
  }
  // Card E3b: the episode's lines a character speaks that are not spoken in that voice yet, in shot order:
  // [{ shot, index, job: lineVoiceJob | null (row not live / not available), usd: lineVoiceUsd | null }].
  function unvoicedLines(p, episode, rows) {
    return (Array.isArray(episode?.shots) ? episode.shots : []).flatMap((shot, index) => {
      if (!speakerOf(p, shot) || !spokenText(shot) || spokenLine(p, episode, shot)) return [];
      const job = lineVoiceJob(p, episode, shot, rows);
      return [{ shot, index, job, usd: job ? lineVoiceUsd(rows.find((r) => r?.id === job.speechModel), job.prompt) : null }];
    });
  }

  // Card G5: the chips of 時間 and 光線 (buttons, never a dropdown); free text is allowed beside them.
  const TIMES = Object.freeze(["清晨", "上午", "正午", "黃昏", "夜晚", "深夜", "室內"]);
  const LIGHTS = Object.freeze(["自然光", "窗外自然光", "陰天柔光", "檯燈暖光", "霓虹燈光", "燭光"]);
  const api = { TIMES, LIGHTS, timeLight, SHOT_SIZES, MAX_REFS, CAMERA, POST_CAMERA, DEPTH_CAMERA, cameraSupport, cameraPlan, CONTINUITY, joinsPrev, directorPicks, shotImageJob, styleKind, recommendedMotion, autoMotion, resendRow, motionJob, motionDraft, shotDrafts, namedIn, bindShots, shotPrompt, castPreamble, motionPrompt, shotReferences, sceneReferences, ownCharacters, fromCharacter, motionSeconds, frameMotion, castMotion, shotJobs, prevFrame, nextFrame, frameSource, speakerOf, voiceKey, lineVoiceJob, spokenLine, lineVoiceUsd, unvoicedLines };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StoryCast = api;
})(typeof self === "undefined" ? globalThis : self);
