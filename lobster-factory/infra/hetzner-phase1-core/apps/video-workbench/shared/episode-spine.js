// Card PJ.1 (docs/pj-project-spine-spec-20261106.md §1.4): one video = one episode of the projects page; the episode
// points at its edit file. Card PJ.2: a finished job linked to an episode becomes one of its steps (settle).
// Pure functions, no DOM. Browser global `EpisodeSpine`; require() in Node.
// Invariant (spec §0): the spine fields of an episode are changed only by the top page's runtime; a child page's
// whole-list write keeps the top page's copy of them (keepSpine), so a stale copy can never overwrite them.
(function (root) {
  // Card R2: the one transitions module (next-admin public/editor-shared/transitions.js; the page loads it first).
  // Card P0-A1/B2: the motion step of 一鍵成片 picks its model and joins shots with shared/story-cast.js (the page loads it first).
  const SC = () => (typeof module === "object" && module.exports ? require("./story-cast.js") : root.StoryCast); // lazy: load order free
  const Transitions = typeof module === "object" && module.exports ? require(require("node:path").join(require("../backend/appearance.cjs").resolveSource(require("node:path").join(__dirname, ".."), process.env), "public/editor-shared/transitions.js")) : root.Transitions;
  // Plan U5.3: intro / outro / autoRun are spine fields too (written only by the top page: spine-set-bookends,
  // spine-set-auto-run), so a child's stale whole-list write can never undo a choice or a run's progress.
  // Card W17: join = the episode's one transition (between shots and to its 片頭／片尾), set with the bookends.
  // Card B4: colorMatch = the episode's 全片色調統一 (step ⑤), set with the bookends too.
  const SPINE = ["edit", "steps", "outputs", "intro", "outro", "join", "colorMatch", "autoRun"],
    SHOT_SPINE = ["image", "video"];
  const NEW_COLOR_MATCH = Object.freeze({ ref: null }); // card B4: a new episode's colour matching (colorReference)
  const newId = () => globalThis.crypto.randomUUID();
  // The editor's rows keep their id inside native (shared/project-envelope.js wrap); a Craft engine's row carries
  // its own id outside (scripts/tools-engine-host.js engineSaveProject), and its native is the engine's own document.
  const own = (row) =>
    row?.formatVersion === 1 && row.engine === "workbench-editor";
  const editId = (row) => (own(row) ? row.native?.id : row?.id) ?? null;
  const editTitle = (row) =>
    (own(row) ? row.native?.title : (row?.title ?? row?.native?.title)) ||
    "剪輯專案";
  const editRatio = (row) =>
    row?.native?.ratio ?? row?.output?.ratio ?? row?.ratio ?? "16:9";
  const episodes = (projects) =>
    projects.flatMap((p) =>
      (p.episodes || []).map((episode) => ({ project: p, episode })),
    );

  // A project the spine makes, with one episode: adopt (an edit file) and card U3's spine-create (a script sent from 腳本).
  // The projects page's own 建立新專案 asks type and style first and builds its own. `extra` = more project fields
  // (U3: storyBibleSeries, the Story Bible series the script used).
  function newProject({ id, title, ratio = "16:9", assets = [], episode = {}, ...extra }) {
    return {
      id, title, type: "single", ratio, style: 8, customStyle: "", createdAt: Date.now(), cover: "", assets,
      settings: { model: "", lockModel: true, videoPrompt: "" }, // "" = the default video model (shared/models.js get)
      ...extra,
      episodes: [{ name: title, outline: "", shots: [], steps: [], outputs: [], colorMatch: { ...NEW_COLOR_MATCH }, ...episode }],
    };
  }
  // Card U3: a shot from a script scene, with a new id. Its picture is never taken from the caller: settle and setShot
  // alone put one on a shot (this file's invariant).
  function newShot(s) {
    const n = Math.round(Number(s?.seconds));
    return { id: newId(), text: String(s?.text ?? ""), seconds: Number.isFinite(n) ? Math.min(120, Math.max(1, n)) : 5, line: String(s?.line ?? "") };
  }
  // Card U3: a script's Story Bible cast as project characters. key = the Bible character id a shot's `character` names
  // (card U9: kept, so a later 寫回 or 存成核准版本 pairs with the same character); refs only https or same-origin paths.
  const refUrl = (u) => typeof u === "string" && /^(https:\/\/|\/(?!\/))/.test(u);
  function castOf(characters) {
    return (Array.isArray(characters) ? characters.slice(0, 50) : [])
      .filter((c) => typeof c?.name === "string" && c.name.trim())
      .map((c) => ({ id: newId(), ...(typeof c.key === "string" && c.key ? { key: c.key } : {}), name: c.name.trim(), role: String(c.role ?? ""), descr: "", refs: (Array.isArray(c.refs) ? c.refs : []).filter(refUrl).slice(0, 8) }));
  }
  // shots -> episode shots with new ids; a shot naming a cast key (shot.character) is bound to that character.
  const castShots = (shots, characters) => {
    const byKey = new Map((characters || []).filter((c) => c?.key).map((c) => [c.key, c.id]));
    return shots.slice(0, 200).map((s) => ({ ...newShot(s), ...(byKey.has(s?.character) ? { characterIds: [byKey.get(s.character)] } : {}) }));
  };
  // Card U3 「寫回這一集」: the episode's shots become the script's. Old pictures go with their shots; the steps that made
  // them stay (history). Same in-place contract as setShot; false = no such episode. Card U9: the script's cast joins the
  // project (a character already there by its key stays as the project has it) and each shot is bound to the one its
  // scene names; storyBibleSeries is set when the project has none.
  function setShots(projects, { projectId, episodeId, shots, characters, storyBibleSeries }) {
    const project = (projects || []).find((p) => p.id === projectId),
      episode = project?.episodes?.find((e) => e.id === episodeId);
    if (!episode || !Array.isArray(shots)) return false;
    // Two shapes hold a project's items: the top page's store (shared/models.js project: one array, each with `kind` and
    // `references`) and the projects page's ({ character: [...], ... }, refs). A new character is added in the shape found.
    const flat = Array.isArray(project.assets),
      assets = flat ? project.assets : project.assets && typeof project.assets === "object" ? project.assets : (project.assets = { character: [], scene: [], prop: [] }),
      have = flat ? assets.filter((a) => a?.kind === "character") : Array.isArray(assets.character) ? assets.character : (assets.character = []);
    for (const c of castOf(characters))
      if (!c.key || !have.some((h) => h?.key === c.key)) {
        have.push(c);
        if (flat) assets.push({ ...c, kind: "character", references: c.refs });
      }
    episode.shots = castShots(shots, have);
    if (typeof storyBibleSeries === "string" && storyBibleSeries && !project.storyBibleSeries) project.storyBibleSeries = storyBibleSeries;
    return true;
  }

  // Every edit file not yet linked to an episode becomes a project with one episode pointing at it (spec §2 PJ.1
  // "adopt 的輸入輸出形狀"). The rows are only read: the content stays where it is, byte for byte (spec §3.1).
  // Card PJ.5 (spec §3.4): an edit file is adopted once, the first time it is seen unlinked. `known` = the ids ever
  // linked; a file whose episode or project was deleted is in it and stays a plain library file. The returned
  // `known` adds what is linked now and what this run adopted.
  function adopt(projects, editorRows, engineRows, known = []) {
    const now = episodes(projects)
        .map(({ episode }) => episode.edit?.projectId)
        .filter(Boolean),
      seen = new Set(Array.isArray(known) ? known : []),
      linked = new Set([...seen, ...now]);
    // Card PJ.2 (spec §3.2): a step lands on a shot by its id; old shots without one get one here.
    let named = 0;
    const out = projects.map((p) =>
      (p.episodes || []).some((e) => (e.shots || []).some((s) => s && !s.id))
        ? {
            ...p,
            episodes: (p.episodes || []).map((e) => ({
              ...e,
              shots: (e.shots || []).map((s) => (s && !s.id ? (named++, { ...s, id: newId() }) : s)),
            })),
          }
        : p,
    );
    let added = 0,
      skipped = 0;
    const take = (row, engine) => {
      const id = editId(row);
      if (!id) return void skipped++;
      if (linked.has(id)) return;
      linked.add(id);
      out.push(newProject({ id: "project-ed-" + id, title: editTitle(row), ratio: editRatio(row), episode: { id: "ep-ed-" + id, edit: { engine, projectId: id } } }));
      added++;
    };
    for (const row of Array.isArray(editorRows) ? editorRows : [])
      take(row, "workbench-editor");
    // tools.engine.projects also holds EffectCraft compositions; only FilmCraft rows are edit files.
    for (const row of Array.isArray(engineRows) ? engineRows : [])
      if (row?.engine === "filmcraft") take(row, "filmcraft");
    return { projects: out, added, skipped, named, known: [...seen, ...[...linked].filter((id) => !seen.has(id))] };
  }

  // The spine fields of every episode in `next` come from the same episode in `prev`; episodes and projects that
  // `next` dropped stay dropped. An episode new in `next` keeps what it brought.
  function keepSpine(prev, next) {
    const before = new Map(
      episodes(prev).map(({ project, episode }) => [
        project.id + "\u0000" + episode.id,
        episode,
      ]),
    );
    return next.map((p) => ({
      ...p,
      episodes: (p.episodes || []).map((e) => {
        const old = before.get(p.id + "\u0000" + e.id);
        if (!old) return e;
        const copy = { ...e };
        for (const k of SPINE) {
          if (k in old) copy[k] = old[k];
          else delete copy[k];
        }
        // Card PJ.2: a shot's picture is set only by settle, so it too comes from prev (matched by shot id).
        const was = new Map((old.shots || []).filter((s) => s?.id).map((s) => [s.id, s]));
        if (Array.isArray(copy.shots))
          copy.shots = copy.shots.map((s) => {
            const prevShot = s?.id && was.get(s.id);
            if (!prevShot) return s;
            const shot = { ...s };
            for (const k of SHOT_SPINE) {
              if (k in prevShot) shot[k] = prevShot[k];
              else delete shot[k];
            }
            return shot;
          });
        return copy;
      }),
    }));
  }

  const findByEdit = (projects, editProjectId) =>
    (editProjectId &&
      episodes(projects).find(
        ({ episode }) => episode.edit?.projectId === editProjectId,
      )) ||
    null;

  // Spec §6 答 2: which step of an episode each tool's output is (tool ids = TOOLS in scripts/tools-0.js).
  const TOOL_STEP = Object.freeze({
    edit: "edit", "edit-pro": "edit",
    compose: "motion", rig: "motion", "3d": "motion",
    subtitle: "subtitle",
    voice: "sound", music: "sound", sfx: "sound", separate: "sound",
    upscale: "finish", enhance: "finish", watermark: "finish", cta: "finish", privacy: "finish", bookends: "finish",
    region: "retouch", depth: "retouch",
    short: "derive", follow: "derive", breakout: "derive",
  });
  // Same rule as localUrls in backend/main-system.cjs (its LOCAL_URL): every local file url anywhere in a value.
  const LOCAL_URL = /^\/(generated\/[a-f0-9-]+\.[a-z0-9]+|media\/[a-f0-9]{64}\/original\.[a-z0-9]+)$/;
  function localUrls(value, out = new Set()) {
    if (typeof value === "string") {
      if (LOCAL_URL.test(value)) out.add(value);
    } else if (Array.isArray(value)) for (const v of value) localUrls(v, out);
    else if (value && typeof value === "object") for (const v of Object.values(value)) localUrls(v, out);
    return out;
  }

  // What a shot shows = its newest picture. A new still replaces the moving version made from the old one (that version
  // stays in the episode's steps); a new video plays over the still it was made from -- only while that still is the
  // shot's picture (madeFrom = the shot's key the job was sent with): a video of a replaced still stays a step only.
  function land(shot, output, madeFrom) {
    if (!shot) return;
    if (output.kind === "video" && madeFrom != null && shot.image !== madeFrom) return;
    if (output.kind === "image") {
      shot.image = output.url;
      delete shot.video;
      delete shot.videoCheck;
    }
    if (output.kind === "video") {
      shot.video = output.url;
      // R42-A: the host's person check of this clip (backend/person-check.cjs via api.cjs finishShot), or none.
      if (output.check) shot.videoCheck = output.check;
      else delete shot.videoCheck;
    }
  }
  // Card U4: a picture put on a shot without a job (換圖 from the library, 圖庫素材) -- one step without a job (spec §1.2
  // Step.id), landed like a job's. Same in-place contract as settle; false = no such shot.
  // Card W5: `from` = what the picture was taken from ([{ slot: "shot:<id>", key: <its video url> }], 接上一鏡), else none.
  function setShot(projects, { projectId, episodeId, shotId, url, assetId = null, kind, tool, from }) {
    const episode = (projects || []).find((p) => p.id === projectId)?.episodes?.find((e) => e.id === episodeId),
      shot = (episode?.shots || []).find((s) => s?.id === shotId);
    if (!shot || typeof url !== "string" || !url || !["image", "video"].includes(kind)) return false;
    const output = { url, assetId: assetId ?? null, kind },
      sent = (Array.isArray(from) ? from : []).filter((f) => typeof f?.slot === "string" && typeof f?.key === "string").slice(0, 4).map((f) => ({ slot: f.slot, key: f.key }));
    episode.steps = [
      ...(episode.steps || []),
      { id: newId(), step: "shot", tool: tool ?? null, jobId: null, from: sent, sources: [...localUrls(url)], settings: {}, target: "shot:" + shotId, output, at: new Date().toISOString() },
    ];
    land(shot, output);
    return true;
  }

  // A succeeded job whose input.link names an existing episode becomes one Step of it and lands on its target
  // (spec §2 PJ.2 settle rules 1-6). Changes `projects` in place; true = changed. The same job twice changes nothing,
  // so the job panel and the top page's reconcile may both call it.
  function settle(projects, job) {
    const link = job?.input?.link;
    if (job?.status !== "succeeded" || !job.result?.url || !link) return false;
    const episode = (projects || []).find((p) => p.id === link.projectId)?.episodes?.find((e) => e.id === link.episodeId);
    if (!episode) return false;
    if ((episode.steps || []).some((s) => s.jobId === job.id)) return false;
    const { project: _whole, ...settings } = job.input.settings || {};
    // kind = VideoWorkbench.jobAsset's kind (shared/runtime.js jobAsset), so the step and the asset agree.
    const check = job.result.personCheck && typeof job.result.personCheck === "object" ? job.result.personCheck : null,
      output = { url: job.result.url, assetId: "job-" + job.id, kind: job.result.kind || job.type, ...(check ? { check: { ...check } } : {}) },
      target = link.target ?? null,
      from = Array.isArray(link.from) ? link.from : [],
      at = new Date().toISOString();
    episode.steps = [
      ...(episode.steps || []),
      { id: job.id, step: link.step ?? TOOL_STEP[link.tool] ?? null, tool: link.tool ?? null, jobId: job.id, from, sources: [...localUrls(job.input)], settings, target, output, at },
    ];
    if (typeof target === "string" && target.startsWith("shot:")) land((episode.shots || []).find((s) => s?.id === target.slice(5)), output, from.find((f) => f.slot === target)?.key);
    else if (target === "output")
      // derivedFrom = the cut it was made from (its "export" source, spec §1.3 example); an export from the edit has none.
      episode.outputs = [
        ...(episode.outputs || []),
        { url: output.url, assetId: output.assetId, jobId: job.id, editRevision: job.input.settings?.projectRevision ?? null, derivedFrom: from.find((f) => f.slot === "export")?.key ?? null, at },
      ];
    return true;
  }

  // Plan U5 快速輸出 (step 9): what the render service gets from an episode -- per shot its clip or picture and its
  // line -- and one job per chosen ratio (plan D5). The cut remembers the shot pictures it was made from (lineage).
  // choice = { ratios: ["16:9" | "9:16" | "4:5"], tts?, until?: "video" | "drafts", embedSiteId?, bookends?: { [ratio]:
  // { intro, outro, transition, transitionSeconds } } } (backend/quick-render.cjs request). A bookend part is
  // { kind: "title", title, seconds } or { kind: "template", url } (the finished remotion-template video of that ratio).
  const QUICK_RATIOS = ["16:9", "9:16", "4:5"];
  // Card E3: with the project, a line already spoken in its speaker's voice (StoryCast.spokenLine) carries voiceUrl; the
  // render service plays it in place of the narrator. No speaker = the scene exactly as before.
  const quickScenes = (episode, project) => (episode?.shots || []).map((s) => {
    const voiceUrl = project ? SC().spokenLine(project, episode, s) : null;
    return { narration: String(s?.line ?? "").trim(), url: s?.video || s?.image || "", ...(voiceUrl ? { voiceUrl } : {}) };
  });
  const NATIVE_SOUND = ["keep", "off"]; // card W19: a shot clip's own sound kept under the voice, or dropped
  // Card B4 全片色調統一: episode.colorMatch = { ref: a shot id, or null = the first shot with a video clip (none: the first
  // shot) } -> every other shot is colour-matched to that one before the cut. Absent = off: every episode saved before B4
  // renders as it did; a new episode starts on (NEW_COLOR_MATCH). A ref whose shot is gone or has no picture = the default.
  // The render gets the shot's index (video-service color_match.reference); null = no grading.
  function colorReference(episode) {
    if (!episode?.colorMatch) return null;
    const shots = episode.shots || [], has = (s) => !!(s?.video || s?.image),
      chosen = episode.colorMatch.ref ? shots.findIndex((s) => s?.id === episode.colorMatch.ref && has(s)) : -1;
    if (chosen >= 0) return chosen;
    const moving = shots.findIndex((s) => s?.video);
    return moving >= 0 ? moving : 0;
  }
  function quickRenderJobs(project, episode, choice) {
    const scenes = quickScenes(episode, project),
      from = (episode.shots || []).filter((s) => s?.id && (s.video || s.image)).map((s) => ({ slot: "shot:" + s.id, key: s.video || s.image }));
    return QUICK_RATIOS.filter((ratio) => (choice.ratios || []).includes(ratio)).map((ratio) => {
      const b = choice.bookends?.[ratio],
        ends = b ? ["intro", "outro"].filter((k) => b[k]?.kind === "template").map((k) => ({ slot: k, key: b[k].url })) : [];
      return {
        type: "video",
        operation: "quick-render",
        prompt: "快速輸出 " + ratio,
        settings: {
          ratio, title: project.title, scenes, ...(choice.tts ? { tts: choice.tts } : {}), ...(b ? { bookends: b } : {}), // (W17: a transition alone is sent too; autoRunNext leaves out 無 alone)
          until: choice.until === "drafts" ? "drafts" : "video", ...(choice.until === "drafts" && choice.embedSiteId ? { embedSiteId: choice.embedSiteId } : {}),
          // Card W19: a library music bed and the shot clips' own sound (backend/quick-render.cjs checks both).
          ...(choice.music?.libraryId ? { music: { libraryId: choice.music.libraryId } } : {}), ...(NATIVE_SOUND.includes(choice.nativeSound) ? { nativeSound: choice.nativeSound } : {}),
          // Card D3: cuts on the music's beats -- the episode's own setting (its run, normalizeAutoRun), so every sender
          // carries it; only with music (no beat without one).
          ...(choice.music?.libraryId && episode.autoRun?.beatSync === true ? { beatSync: true } : {}),
          // Card B4: the episode's own setting (step ⑤), so every sender (快速輸出, 一鍵成片 on the host) carries it.
          ...(colorReference(episode) !== null ? { colorMatch: { reference: colorReference(episode) } } : {}),
          // Card D4: the shots' own J/L choices (shot.speech), on every path.
          ...(renderSpeechCuts(episode) ? { speechCuts: renderSpeechCuts(episode) } : {}),
        },
        link: { projectId: project.id, episodeId: episode.id, tool: "quick-render", step: "export", target: "output", from: [...from, ...ends] },
      };
    });
  }

  // ── Plan U5.3 / U5.4: the episode's intro and outro (§9: one setting, read by 快速輸出, 一鍵成片 and the editor) ──
  // EpisodeBookend = { kind: "none"|"title"|"template", templateId?, fields?, references?, seconds, transition: a
  // Transitions name (old crossfade / fade-black / none read as 溶解 / 黑場 / 無), transitionSeconds }. Absent = kind
  // "none". templates = capabilities.remotionTemplates.
  const TEMPLATE_RATIOS = ["16:9", "9:16", "4:5", "1:1"]; // backend/remotion.cjs formats; a template may list fewer (t.ratios)
  const bookendOn = (b) => b?.kind === "title" || b?.kind === "template";
  // A valid bookend or null (= refused). templates may be omitted (top page without capabilities): then the id is only
  // checked for shape, and the template's own checks run when its job is sent.
  function normalizeBookend(v, templates) {
    if (v == null || v.kind === "none") return null;
    const transition = (v.transition === undefined ? null : Transitions.name(v.transition)) ?? Transitions.AUTO.id,
      ts = v.transitionSeconds === undefined ? 0.5 : Number(v.transitionSeconds),
      base = { transition, transitionSeconds: ts };
    if (!(ts >= 0.2 && ts <= 2)) return null;
    const strings = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([k, x]) => /^[A-Za-z0-9]{1,40}$/.test(k) && typeof x === "string").map(([k, x]) => [k, x.slice(0, 200)]));
    if (v.kind === "title") {
      const title = String(v.fields?.title ?? "").trim(), seconds = Number(v.seconds ?? 3);
      if (!title || title.length > 80 || !(seconds > 0 && seconds <= 15)) return null;
      return { kind: "title", fields: { title }, seconds, ...base };
    }
    if (v.kind !== "template" || typeof v.templateId !== "string") return null;
    const t = Array.isArray(templates) ? templates.find((x) => x.id === v.templateId) : { seconds: { min: 1, def: 5, max: 30 } };
    if (!t) return null;
    const seconds = v.seconds === undefined ? t.seconds.def : Number(v.seconds);
    if (!Number.isInteger(seconds) || seconds < t.seconds.min || seconds > t.seconds.max) return null;
    const refs = Object.fromEntries(Object.entries(v.references && typeof v.references === "object" ? v.references : {})
      .filter(([k, r]) => /^[A-Za-z0-9]{1,40}$/.test(k) && typeof r?.url === "string" && r.url)
      .map(([k, r]) => [k, { url: r.url, ...(typeof r.id === "string" ? { id: r.id } : {}) }]));
    return { kind: "template", templateId: v.templateId, fields: strings(v.fields), references: refs, seconds, ...base };
  }
  // Card U5.3: the episode's bookends, set by the top page only. Same in-place contract as setShot; false = no such
  // episode or an invalid bookend. intro/outro undefined = left as it is; null or kind "none" = removed.
  // Card W17: the episode has ONE transition (episode.join = { transition, transitionSeconds }), read by
  // episodeTransition; a bookend's own transition is a copy kept equal to it. `transition` given = that one; else a
  // bookend written here brings its own (the editor's 片頭 pane and 編輯片頭 send one); else it stays.
  // transitionSeconds (one of TRANSITION_SECONDS) goes with `transition`; absent = 0.5, as before it could be chosen.
  // Card B4: colorMatch undefined = left as it is; null / false = off; { ref: a shot id of this episode | null } = on.
  function setBookends(projects, { projectId, episodeId, intro, outro, transition, transitionSeconds, colorMatch }, templates) {
    const episode = (projects || []).find((p) => p.id === projectId)?.episodes?.find((e) => e.id === episodeId);
    if (!episode) return false;
    const ref = colorMatch?.ref ?? null;
    if (colorMatch && (typeof colorMatch !== "object" || (ref !== null && !(episode.shots || []).some((s) => s?.id === ref)))) return false;
    const next = {};
    for (const [k, v] of [["intro", intro], ["outro", outro]]) {
      if (v === undefined) continue;
      const b = normalizeBookend(v, templates);
      if (v && v.kind !== "none" && !b) return false;
      next[k] = b;
    }
    let join = null;
    if (transition !== undefined) {
      const name = Transitions.name(transition);
      if (name == null) return false;
      const ts = transitionSeconds === undefined ? 0.5 : Number(transitionSeconds);
      if (!(ts >= 0.2 && ts <= 2)) return false;
      join = { transition: name, transitionSeconds: ts };
    } else {
      const b = next.intro || next.outro;
      if (b) join = { transition: b.transition, transitionSeconds: b.transitionSeconds };
    }
    // W18: video-service refuses a transition as long as a 片頭／片尾 (pipeline.py _join_bookends), so it is never saved.
    const after = { intro: "intro" in next ? next.intro : episode.intro, outro: "outro" in next ? next.outro : episode.outro },
      j = join || episode.join || episodeTransition(episode);
    if (joinProblem(after, j.transition, j.transitionSeconds)) return false;
    for (const [k, b] of Object.entries(next)) b ? (episode[k] = b) : delete episode[k];
    if (colorMatch !== undefined) colorMatch ? (episode.colorMatch = { ref }) : delete episode.colorMatch;
    if (join) {
      episode.join = join;
      for (const k of ["intro", "outro"]) if (episode[k]) Object.assign(episode[k], join);
    }
    return true;
  }
  // W18: why a transition of `seconds` cannot join these 片頭／片尾 (it must be shorter than each), else null.
  function joinProblem({ intro, outro } = {}, transition, seconds) {
    if (Transitions.name(transition) === "無") return null;
    const short = [["片頭", intro], ["片尾", outro]].find(([, b]) => bookendOn(b) && Number(b.seconds) <= Number(seconds));
    return short ? `轉場 ${seconds} 秒要比${short[0]}（${short[1].seconds} 秒）短，請選短一點的轉場或加長${short[0]}` : null;
  }
  // Card W17: the episode's transition. Old episodes (no join) keep what they had: their bookend's, else 無 (hard cuts;
  // before W17 a transition chosen with no 片頭／片尾 was never kept, so nothing else was ever sent for them).
  function episodeTransition(episode) {
    const from = episode?.join || episode?.intro || episode?.outro;
    const transition = from ? Transitions.name(from.transition) ?? Transitions.AUTO.id : "無";
    return { transition, transitionSeconds: Number(from?.transitionSeconds) || 0.5 };
  }
  // What a new 片頭／片尾 starts with: the episode's transition once one is set (a 片頭 made from 編輯片頭 or the editor
  // never overwrites the one chosen in step ⑤ -- Codex W17), else the default.
  const bookendTransition = (episode) => (episode?.join || episode?.intro || episode?.outro ? episodeTransition(episode).transition : Transitions.AUTO.id);
  // The transition lengths offered (backend/quick-render.cjs takes 0.2-2 s); a new setting starts at 1 s, an episode that
  // has one keeps its own (old ones: 0.5).
  const TRANSITION_SECONDS = [0.5, 1, 1.5, 2];
  const bookendTransitionSeconds = (episode) => (episode?.join || episode?.intro || episode?.outro ? episodeTransition(episode).transitionSeconds : 1);
  // Card D2: each cut between shots has its own join: shot.cut (a shot after the first) = a Transitions name joining it to
  // the shot before (Transitions.CUTS offered), at the episode's transition length. An episode where no shot has one was
  // saved before D2: every cut is its episode transition, as it rendered then (cutOf). keepCuts writes those down before
  // the first cut is chosen, so no other cut changes; from then on a cut with no value is a plain cut (無).
  const ownCuts = (episode) => (episode?.shots || []).some((s, i) => i > 0 && s?.cut !== undefined);
  const cutOf = (episode, i) => (ownCuts(episode) ? episode.shots[i]?.cut ?? "無" : episodeTransition(episode).transition);
  function keepCuts(episode) {
    if (ownCuts(episode)) return;
    const was = (episode?.shots || []).map((s, i) => cutOf(episode, i));
    (episode?.shots || []).forEach((s, i) => i > 0 && s && (s.cut = was[i]));
  }
  // AI 分鏡's join for its shot i (one of Transitions.CUTS, else 無): every shot it makes after the first has one, so
  // its episodes start with their own cuts, a plain cut by default.
  const DIRECTOR_CUTS = Transitions.CUTS.map(([id, when]) => id + "＝" + when).join("、"); // what its prompt says
  const directorCut = (s, i) => (i > 0 ? { cut: Transitions.CUTS.some(([id]) => id === s?.cut) ? s.cut : "無" } : {});
  // false = no such cut or a join not offered.
  function setCut(episode, index, cut) {
    const shot = episode?.shots?.[index];
    if (!(index > 0) || !shot || !Transitions.offered(cut)) return false;
    keepCuts(episode);
    shot.cut = Transitions.name(cut);
    return true;
  }
  // Card D4 J-cut／L-cut: shot.speech (a shot after the first) = how its narration meets the picture cut into it -- "J" =
  // SPEECH_CUT_S before the cut, "L" = that long after it (the shot before's sound running on); absent = 同步 (every
  // episode saved before D4). video-service shortens one that does not fit the words (pipeline.speech_offsets).
  const SPEECH_CUT_S = 0.3;
  const SPEECH_CUTS = [["同步", "和畫面同時換"], ["J", "下一鏡的旁白比畫面早 " + SPEECH_CUT_S + " 秒進來"], ["L", "上一鏡的聲音延到畫面換了 " + SPEECH_CUT_S + " 秒後才換旁白"]];
  const speechOf = (episode, i) => (i > 0 && ["J", "L"].includes(episode?.shots?.[i]?.speech) ? episode.shots[i].speech : "同步");
  function setSpeech(episode, index, v) {
    const shot = episode?.shots?.[index];
    if (!(index > 0) || !shot || !SPEECH_CUTS.some(([id]) => id === v)) return false;
    if (v === "同步") delete shot.speech;
    else shot.speech = v;
    return true;
  }
  // What the render gets: one signed offset per cut (< 0 = J), or null when every cut is 同步 (nothing sent, as before).
  const renderSpeechCuts = (episode) => {
    const shots = episode?.shots || [], cuts = shots.slice(1).map((s, i) => ({ J: -SPEECH_CUT_S, L: SPEECH_CUT_S })[speechOf(episode, i + 1)] ?? 0);
    return cuts.some((x) => x !== 0) ? cuts : null;
  };
  // AI 分鏡's choice for its shot i (its prompt lists SPEECH_CUTS); anything else = 同步.
  const DIRECTOR_SPEECH = SPEECH_CUTS.map(([id, when]) => id + "＝" + when).join("、");
  const directorSpeech = (s, i) => (i > 0 && ["J", "L"].includes(s?.speech) ? { speech: s.speech } : {});
  // What the render gets: one { transition, transitionSeconds } per cut, or null for an episode saved before D2 (its
  // shots are joined by its episode transition, as before).
  const renderCuts = (episode) => (ownCuts(episode) ? episode.shots.slice(1).map((s, i) => ({ transition: cutOf(episode, i + 1), transitionSeconds: bookendTransitionSeconds(episode) })) : null);
  // What a template bookend renders for one ratio: the remotion-template job input (scripts/editor-panes/text.js
  // title-generate shape). Fields left empty are filled from the episode: the first text field = the project title,
  // later ones = the shots' lines; image fields = the shots' pictures in order. { input } or { problem }.
  function bookendJob(project, episode, which, ratio, templates) {
    const b = episode?.[which];
    if (b?.kind !== "template") return null;
    const t = (templates || []).find((x) => x.id === b.templateId);
    if (!t) return { problem: "片頭模板「" + b.templateId + "」已不存在" };
    if (!(t.ratios || TEMPLATE_RATIOS).includes(ratio)) return { problem: (which === "intro" ? "片頭" : "片尾") + "模板「" + t.label + "」不支援 " + ratio + "，請改選標題卡" };
    const lines = (episode.shots || []).map((s) => String(s?.line ?? "").trim()).filter(Boolean),
      pictures = (episode.shots || []).filter((s) => s?.image).map((s) => s.image),
      fields = {}, references = {};
    let text = 0, image = 0;
    for (const f of t.fields) {
      if (f.type === "image" || f.type === "audio") {
        // card R3: a 橫幅字卡 (t.still) is its picked design or nothing -- a shot picture would be a card without its words
        const r = b.references?.[f.key] || (f.type === "image" && f.required && !t.still ? (pictures[image++] ? { url: pictures[image - 1] } : null) : null);
        if (r) references[f.key] = r;
        else if (f.required) return { problem: t.still ? "橫幅字卡還沒從我的設計挑一張" : (which === "intro" ? "片頭" : "片尾") + "模板「" + t.label + "」需要更多鏡頭畫面" };
        continue;
      }
      const given = String(b.fields?.[f.key] ?? "").trim(),
        auto = !f.type || f.type === "text" ? (text++ === 0 ? project.title : lines[text - 2] || project.title) : "";
      const value = (given || (f.required ? auto : "")).slice(0, f.max || 200);
      if (value) fields[f.key] = value;
    }
    return {
      input: {
        type: "video", operation: "remotion-template", prompt: t.label,
        settings: { templateId: t.id, fields, seconds: b.seconds, ratio, fps: 30 },
        references,
        link: { projectId: project.id, episodeId: episode.id, tool: "remotion", step: "motion", target: which },
      },
    };
  }
  // One bookend is rendered once (§9): the same template, fields, pictures, seconds and ratio = the same video, reused.
  const bookendKey = (input) => JSON.stringify([input?.settings?.templateId, input?.settings?.fields, Object.entries(input?.references || {}).map(([k, r]) => [k, r?.url]).sort(), input?.settings?.seconds, input?.settings?.ratio]);
  // The newest job of that key: { state: "none" | "running" | "done" | "failed", url?, error? }.
  function bookendState(jobs, input) {
    const key = bookendKey(input),
      job = (jobs || []).filter((j) => j?.input?.operation === "remotion-template" && bookendKey(j.input) === key).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).at(-1);
    if (!job) return { state: "none" };
    // done = registered on the main system too (result.assetId): 快速輸出 sends asset ids only (backend/quick-render.cjs).
    if (job.status === "succeeded" && job.result?.url && job.result.assetId) return { state: "done", url: job.result.url };
    if (["failed", "cancelled", "blocked"].includes(job.status)) return { state: "failed", error: job.error?.message || job.error || "片頭模板渲染失敗", jobId: job.id };
    return { state: "running" };
  }

  // ── Plan U5.3 一鍵成片 / §12: one runner, one stop point ──
  // EpisodeAutoRun = { until: "script"|"video"|"drafts", budgetTwd, fill: "ai"|"stock-video"|"stock-photo", ratios,
  // tts, embedSiteId, prices: { perPictureTwd, perRatioTwd } (the server's quote at start), status: "running"|"stopped"|
  // "done", stop: { step, reason, jobId, detail } | null, spentTwd, startedAt, jobIds }. A writer sends the first seven; the rest are the
  // runtime's. jobIds = the jobs this run sent (not a time window: a job's createdAt is the server's clock).
  const UNTIL = ["script", "video", "drafts"], FILL = ["ai", "stock-video", "stock-photo"];
  const AUTO_RUN_STEP = { fill: "補畫面", motion: "動起來", voice: "配台詞", intro: "片頭", outro: "片尾", render: "輸出", drafts: "草稿" };
  // The one stop sentence for a step that failed: what stopped and what to do. Raw output (job.error such as an ffmpeg
  // tail, the server's last_error, a TypeError, a 5xx) is never the sentence: it stays with the job (檢視任務, jobId)
  // and in detail. An Error written for people (our own throw, a 4xx such as 點數不足) is the sentence's middle part.
  function autoRunFailure(step, { ratio, shot } = {}, error, jobId) {
    const label = AUTO_RUN_STEP[step] || "這一步", end = step === "intro" || step === "outro",
      what = shot ? "第 " + shot + " 個鏡頭的" + (step === "motion" ? "影片" : step === "voice" ? "台詞配音" : "畫面") : (ratio ? ratio + " 的" : "") + label,
      retry = end ? "按「重試" + label + "」再做一次，或「不加" + label + "先出片」" : "按「從這裡繼續」再試一次",
      said = typeof error === "object" && error?.name === "Error" && !(error.status >= 500) && String(error.message || "").trim(); // not instanceof: an Error may come from another frame
    jobId = typeof jobId === "string" && jobId ? jobId : null;
    if (said) return { step, jobId, reason: (what + "沒有完成：" + said.slice(0, 200)).replace(/[。.]?$/, "。") + "處理好之後" + retry + "。", detail: "" };
    return {
      step, jobId,
      reason: what + "沒有完成。" + retry + "；再不行請聯絡客服，並附上" + (jobId ? "「檢視任務」裡" : "下方") + "的錯誤原文。",
      detail: String((typeof error === "object" && error ? error.message : error) ?? "").slice(0, 2000),
    };
  }
  // A saved stop as the page shows it. Stops written before they carried detail held a job's raw error in the reason in
  // exactly these three forms (old autoRunNext): they read as the sentence above, the error moved to detail. Any other
  // old reason (a caught error, the drafts error) cannot be told from a sentence and shows as it was saved.
  function readStop(stop) {
    if (!stop || typeof stop.reason !== "string") return null;
    const step = String(stop.step || "");
    if (typeof stop.detail === "string")
      return { step, reason: stop.reason.slice(0, 500), jobId: typeof stop.jobId === "string" && /^[\w-]{1,80}$/.test(stop.jobId) ? stop.jobId : null, detail: stop.detail.slice(0, 2000) };
    let m;
    if (step === "render" && (m = /^(\S+) 輸出失敗：([\s\S]*)$/.exec(stop.reason))) return autoRunFailure(step, { ratio: m[1] }, m[2]);
    if ((step === "intro" || step === "outro") && (m = /^(?:片頭|片尾)失敗：([\s\S]*)$/.exec(stop.reason))) return autoRunFailure(step, {}, m[1]);
    if (step === "fill" && (m = /^第 (\d+) 個鏡頭的畫面沒做成：([\s\S]*)$/.exec(stop.reason))) return autoRunFailure(step, { shot: Number(m[1]) }, m[2]);
    return { step, reason: stop.reason.slice(0, 500), jobId: null, detail: "" };
  }
  function normalizeAutoRun(v, now = new Date().toISOString()) {
    if (v == null) return null;
    const ratios = QUICK_RATIOS.filter((r) => (v.ratios || []).includes(r)),
      budgetTwd = Number(v.budgetTwd), spentTwd = v.spentTwd === undefined ? 0 : Number(v.spentTwd),
      price = (n) => (Number.isFinite(Number(n)) && Number(n) >= 0 ? Number(n) : null),
      prices = { perPictureTwd: price(v.prices?.perPictureTwd), perRatioTwd: price(v.prices?.perRatioTwd),
        byShotTwd: Object.fromEntries(Object.entries(v.prices?.byShotTwd || {}).filter(([, n]) => price(n) !== null).map(([id, n]) => [id, price(n)])) };
    if (!UNTIL.includes(v.until) || !FILL.includes(v.fill) || !Number.isFinite(budgetTwd) || !(budgetTwd >= 0) || !Number.isFinite(spentTwd) || !(spentTwd >= 0)) return null;
    if (v.until !== "script" && (!ratios.length || prices.perPictureTwd === null || prices.perRatioTwd === null)) return null;
    const tts = v.tts && typeof v.tts === "object" && ["edge", "openai"].includes(v.tts.provider) && typeof v.tts.voice === "string" ? { provider: v.tts.provider, voice: v.tts.voice } : null;
    const music = typeof v.music?.libraryId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v.music.libraryId) ? { libraryId: v.music.libraryId } : null;
    return {
      runId: typeof v.runId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(v.runId) ? v.runId : newId(),
      attempt: Number.isSafeInteger(v.attempt) && v.attempt >= 0 ? v.attempt : 0,
      // F7 (DISPATCH 批 8): which button started it, for the page's 進行中 line; none (older runs) = 一鍵成片.
      ...(["quick", "oneClick"].includes(v.kind) ? { kind: v.kind } : {}),
      until: v.until, budgetTwd, fill: v.fill, ratios, tts,
      // Card P0-G2/A1: true = shots without a video are made to move (model by style, joined shots in order) before the cut.
      ...(v.motion === true ? { motion: true } : {}),
      // Card W19: the render's music bed and the shots' own sound, sent with the cut (quickRenderJobs).
      ...(music ? { music } : {}), ...(NATIVE_SOUND.includes(v.nativeSound) ? { nativeSound: v.nativeSound } : {}),
      ...(music && v.beatSync === true ? { beatSync: true } : {}), // card D3: 剪輯點對齊配樂節拍 (quickRenderJobs)
      embedSiteId: v.until === "drafts" && typeof v.embedSiteId === "string" && v.embedSiteId ? v.embedSiteId : null,
      prices, status: ["running", "stopped", "done"].includes(v.status) ? v.status : "running",
      stop: readStop(v.stop),
      spentTwd, startedAt: typeof v.startedAt === "string" ? v.startedAt : now,
      baseSpentTwd: Number.isFinite(v.baseSpentTwd) && v.baseSpentTwd >= 0 ? v.baseSpentTwd : 0,
      jobIds: (Array.isArray(v.jobIds) ? v.jobIds : []).filter((x) => typeof x === "string").slice(-300),
    };
  }
  // spine-set-auto-run: autoRun null = removed. False = no such episode or an invalid run.
  function setAutoRun(projects, { projectId, episodeId, autoRun }) {
    const episode = (projects || []).find((p) => p.id === projectId)?.episodes?.find((e) => e.id === episodeId);
    if (!episode) return false;
    if (autoRun == null) return delete episode.autoRun, true;
    const run = normalizeAutoRun(autoRun);
    if (!run) return false;
    episode.autoRun = run;
    return true;
  }
  // Card I3: the run's spend as rows (step, shot, model, NT$, why) -- the ONE spend rule: backend/auto-run.cjs runSpent is
  // its total (what the budget stop reads), the page draws its rows (每集成本表), so a row can never disagree with the total.
  // Each job of this run counts what it really cost (origin.costUsd x rate), else the price quoted at start. A job that
  // failed before anything billable ran counts zero, with the reason (api.cjs charges only a run that completed: job.finishing).
  const LEDGER_FAILED = ["failed", "cancelled", "blocked"];
  // speech = capabilities speech.models (card E3b): a 配台詞 job not priced yet counts its row's quote (StoryCast.lineVoiceUsd).
  function runLedger(run, jobs, rate, models = [], episode = null, speech = []) {
    const seen = new Set(), rows = [], r2 = (n) => Math.round(n * 100) / 100,
      shotNo = (id) => { const i = (episode?.shots || []).findIndex((s) => s.id === id); return i >= 0 ? i + 1 : null; },
      why = (j) => String(j.error?.message || j.error || "").trim().slice(0, 120);
    if (run?.baseSpentTwd > 0) rows.push({ step: "earlier", shot: null, model: "", twd: r2(run.baseSpentTwd), note: "之前幾次執行已花的", jobId: null });
    for (const j of jobs || []) {
      if (!run || j?.input?.runId !== run.runId || seen.has(j.id)) continue;
      seen.add(j.id);
      // finishing = the vendor run completed (charged) before the job failed; scene-image keeps its cost at the top level.
      const actual = j.result?.origin?.costUsd ?? j.finishing?.origin?.costUsd ?? j.finishing?.costUsd,
        real = Number.isFinite(actual) && rate > 0 ? actual * rate : null,
        failed = LEDGER_FAILED.includes(j.status), unbilled = failed && real === null && !j.finishing, pending = !failed && j.status !== "succeeded",
        priced = () => (real !== null ? "實際花費" : pending ? "進行中，依報價先算" : "依報價"),
        reason = () => (why(j) ? "：" + why(j) : ""),
        row = (step, shotId, model, twd, note) => rows.push({ step, shot: shotNo(shotId), model, twd: r2(twd), note, jobId: j.id });
      if (j.input.operation === "project-shot") {
        const model = j.result?.origin?.model || j.input.settings?.imageModel || "工作台畫面模型";
        if (unbilled) row("fill", j.input.shotId, model, 0, "失敗，未計費" + reason());
        else row("fill", j.input.shotId, model, real ?? run.prices?.byShotTwd?.[j.input.shotId] ?? run.prices?.perPictureTwd ?? 0, failed ? "失敗，但供應商已執行，照實計" : priced());
      } else if (j.input.operation === "quick-render") {
        const model = "輸出 " + (j.input.settings?.ratio || "") + "（配音＋渲染）";
        if (j.retryOf) row("render", null, model, 0, "沿用前一次已完成的輸出，不再計費");
        // Refused before the main system took it (no remote job id): no render ran, nothing was billed.
        else if (failed && !j.quickRenderJobId && !j.quickRenderDone) row("render", null, model, 0, "主系統沒有受理，未計費" + reason());
        else row("render", null, model, run.prices?.perRatioTwd ?? 0, failed ? "失敗，主系統已開始輸出，依報價計" : priced());
      } else if (j.type === "video" && String(j.input.link?.target || "").startsWith("shot:")) {
        const m = models.find((x) => x.id === j.input.settings?.model), model = m?.label || j.input.settings?.model || "影片模型";
        if (unbilled) row("motion", j.input.link.target.slice(5), model, 0, "失敗，供應商沒有執行，未計費" + reason());
        else row("motion", j.input.link.target.slice(5), model, real ?? (m ? Number(m.usdPerSec || 0) * Number(j.input.settings?.duration || 0) * rate : 0),
          (j.input.regen ? "自動重生一次；" : "") + (failed ? "失敗，但供應商已執行，照實計" : priced()));
      } else if (j.input.operation === "voice" && String(j.input.link?.target || "").startsWith("voice:")) {
        // Card E3b 配台詞: api.cjs writes a voice job's price on job.costUsd once it is made (no origin); a failed one is not charged.
        const sr = (speech || []).find((x) => x?.id === j.input.speechModel), model = sr?.label || j.input.speechModel || "配音模型",
          paid = Number.isFinite(j.costUsd) && rate > 0 ? j.costUsd * rate : null, shotId = j.input.link.target.slice(6);
        if (failed && paid === null) row("voice", shotId, model, 0, "失敗，未計費" + reason());
        else row("voice", shotId, model, paid ?? (SC().lineVoiceUsd(sr, j.input.prompt) ?? 0) * rate, paid !== null ? "實際花費" : pending ? "進行中，依報價先算" : "依報價");
      }
    }
    return { rows, totalTwd: r2(rows.reduce((n, x) => n + x.twd, 0)) };
  }
  // The last frame a joined shot's picture must be: its newest step's from key = the video of the shot before.
  const tookFrame = (episode, shot, video) => (episode.steps || []).findLast((s) => s?.target === "shot:" + shot.id && s.output?.url === shot.image)?.from?.[0]?.key === video;
  // Card B3: a clip the person check (backend/person-check.cjs) calls low -- the person changed, or a picture in the
  // picture -- and why, in the words shown on the shot and in the stop.
  const checkLow = (c) => !!c && !c.error && (c.same === false || c.pip === true);
  const checkWhy = (c) => c?.changes || (c?.pip ? "畫面裡有畫中畫" : "人物和角色圖不一致");
  function motionNext(project, episode, mine, run, ctx) {
    const shots = episode.shots || [], todo = [], remaking = new Set();
    let waiting = false;
    const costTwd = (model, seconds) => Math.round(Number(model.usdPerSec || 0) * seconds * Number(ctx.twdRate || 0) * 100) / 100;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i],
        tries = mine.filter((j) => j.type === "video" && j.input?.link?.target === "shot:" + s.id && j.input?.operation === undefined),
        last = tries.at(-1);
      if (s.video) {
        // Card B3: a clip this run made that the check calls low is made once more the same way (its model, route,
        // references; no model here takes a seed, so the vendor's own draw is the new one), marked input.regen like H2's
        // resend. Low again -> the run stops for a person; 從這裡繼續 (a new attempt) keeps that clip. Never a third clip.
        const made = tries.findLast((j) => j.status === "succeeded" && j.result?.url === s.video);
        if (!made || !checkLow(s.videoCheck)) continue; // passed, or not this run's clip: as it is
        const why = checkWhy(s.videoCheck);
        if (made.input?.regen) {
          if (made.input.runAttempt === run.attempt) return { do: "stop", step: "motion", reason: "第 " + (i + 1) + " 個鏡頭自動重生 1 次後仍不一致：" + why + "。請看過這支影片：按「從這裡繼續」保留它，或在鏡頭上手動重生。", jobId: made.id };
          continue;
        }
        remaking.add(s.id); // a shot joined to this one waits for the new clip's last frame
        if (last !== made) {
          if (!FAILED_JOB.includes(last.status)) { waiting = true; continue; }
          return { do: "stop", ...autoRunFailure("motion", { shot: i + 1 }, last.error || last.status, last.id) };
        }
        const model = (ctx.models || []).find((m) => m.id === made.input?.settings?.model), seconds = Number(made.input?.settings?.duration);
        if (!model || !(seconds > 0)) return { do: "stop", step: "motion", reason: "第 " + (i + 1) + " 個鏡頭不一致（" + why + "），原本的影片模型已不能用，沒有自動重生" };
        const usd = Math.round(Number(model.usdPerSec || 0) * seconds * 1e6) / 1e6;
        todo.push({ shotId: s.id, model: model.id, route: made.input.link?.from?.length ? "frame" : "cast", refs: made.input.references?.images || [], seconds,
          regen: { from: made.id, reason: why, label: model.label || model.id, usd, estimate: !!model.estimate }, costTwd: costTwd(model, seconds) });
        continue;
      }
      const joined = SC().joinsPrev(episode, i), prev = shots[i - 1];
      if (joined && (!prev?.video || remaking.has(prev.id))) { waiting = true; continue; } // the shot before is still being made to move
      if (joined && !tookFrame(episode, s, prev.video)) return { do: "frame", shotId: s.id, fromShotId: prev.id, video: prev.video };
      if (last && !FAILED_JOB.includes(last.status)) { waiting = true; continue; }
      // Card H2: a known unbilled vendor error (job.errorCode) gets one more try on another model; that try failing, or
      // any other failure, stops the run.
      if (last && (!last.errorCode || tries.some((j) => j.input?.resend))) return { do: "stop", ...autoRunFailure("motion", { shot: i + 1 }, last.error || last.status, last.id) };
      const row = last ? SC().resendRow(project, episode, i, last, ctx.models || [], ctx.kind) : SC().autoMotion(project, episode, i, ctx.models || [], ctx.kind);
      if (!row) return { do: "stop", step: "motion", reason: "第 " + (i + 1) + " 個鏡頭沒有可用的影片模型" + (last ? "可以改送（" + String(last.error?.message || last.error || "") + "）" : "") };
      todo.push({ shotId: s.id, model: row.model.id, route: row.route, refs: row.refs, seconds: row.seconds, ...(row.resend ? { resend: row.resend } : {}), costTwd: costTwd(row.model, row.seconds) });
    }
    if (todo.length) return { do: "motion", shots: todo, costTwd: Math.round(todo.reduce((n, t) => n + t.costTwd, 0) * 100) / 100 };
    return waiting ? { do: "wait" } : null;
  }
  const FAILED_JOB = ["failed", "cancelled", "blocked"];
  // Card E3b: the run's 配台詞 step -- every line a character speaks (StoryCast.unvoicedLines) voiced once, in that voice.
  // One job per voice key: a line spoken already (a settled step with today's key) or being spoken (this run, or the shot
  // card's button) is never sent again, so an unchanged line is never charged twice. Only this attempt's failed job stops
  // the run (a page job or an earlier attempt that failed is sent again). A line whose voice row cannot run stops the run:
  // the narrator is not slipped in for a voice the person chose.
  function voiceNext(project, episode, jobs, mine, ctx) {
    const todo = [];
    let waiting = false;
    for (const { shot, index, job, usd } of SC().unvoicedLines(project, episode, ctx.speech)) {
      if (!job || usd === null)
        return { do: "stop", step: "voice", reason: "第 " + (index + 1) + " 個鏡頭的台詞要用「" + SC().speakerOf(project, shot).name + "」的聲線念，但這個配音服務目前無法使用。到角色卡換一個聲線，或把這句改回旁白，再按「從這裡繼續」。" };
      const same = (jobs || []).filter((j) => j?.input?.link?.target === job.link.target && j.input.settings?.voiceKey === job.settings.voiceKey);
      if (same.some((j) => !FAILED_JOB.includes(j.status))) { waiting = true; continue; }
      const failed = mine.filter((j) => same.includes(j)).at(-1);
      if (failed) return { do: "stop", ...autoRunFailure("voice", { shot: index + 1 }, failed.error || failed.status, failed.id) };
      todo.push({ shotId: shot.id, job, costTwd: Math.round(usd * (ctx.twdRate || 0) * 100) / 100 });
    }
    if (todo.length) return { do: "voice", lines: todo, costTwd: Math.round(todo.reduce((n, t) => n + t.costTwd, 0) * 100) / 100 };
    return waiting ? { do: "wait" } : null;
  }
  // A character line the cut plays goes to the render as an asset id (quick-render.cjs request refuses an unregistered
  // one): true while the job that voiced it is still being registered on the main system (api.cjs P6.10: result.assetId,
  // or ledger / ledgerError when it never will be) -- the cut waits, as bookendState waits for a template's.
  function voiceRegistering(project, episode, jobs) {
    return (episode.shots || []).some((shot) => {
      const c = SC().speakerOf(project, shot), line = String(shot?.line ?? "").trim();
      if (!c || !line) return false;
      const step = (episode.steps || []).findLast((x) => x?.target === "voice:" + shot.id && x.settings?.voiceKey === SC().voiceKey(c, line) && x.output?.url),
        made = step && (jobs || []).find((j) => j?.id === step.jobId);
      return made?.status === "succeeded" && !made.result?.assetId && !made.result?.ledger && !made.ledgerError;
    });
  }
  // The runner's next move for a running episode (pure; the projects page does it, then asks again). One of:
  // null (nothing running) | { do: "wait" } | { do: "stop", step, reason } | { do: "done" } |
  // { do: "fill", shotIds, costTwd } | { do: "frame", shotId, fromShotId, video } | { do: "motion", shots, costTwd } |
  // { do: "voice", lines: [{ shotId, job, costTwd }], costTwd } | { do: "bookend", which, ratio, input } |
  // { do: "render", ratios, costTwd, bookends }.
  // Never a publish: the furthest a run goes is a quick render whose until is "video" or "drafts" (§12: a pressed
  // button ends at drafts; outward publishing is only the topic queue).
  // ctx (card P0-B2) = { models: the video models this host runs at the project's ratio, kind: StoryCast.styleKind of
  // the project, twdRate, style: the project's style text } -- only read when the run has motion on; ctx.speech (card E3b)
  // = capabilities speech.models, read by the 配台詞 step (none given = that step is skipped, as before E3b).
  function autoRunNext(project, episode, jobs, templates, ctx = {}) {
    const run = episode?.autoRun;
    if (!run || run.status !== "running") return null;
    if (run.until === "script") return { do: "done" };
    if (run.spentTwd > run.budgetTwd + 1e-9) return { do: "stop", step: "fill", reason: "實際花費已到上限 NT$" + run.budgetTwd };
    const ids = new Set(run.jobIds || []),
      mine = (jobs || []).filter((j) => ids.has(j?.id) || (run.runId && j?.input?.runId === run.runId))
        .filter((j) => !["failed", "cancelled", "blocked"].includes(j.status) || !Number.isInteger(j.input?.runAttempt) || j.input.runAttempt === run.attempt)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))),
      over = (cost, step) => (run.spentTwd + cost > run.budgetTwd + 1e-9 ? { do: "stop", step, reason: "已到上限 NT$" + run.budgetTwd + "，下一步要 NT$" + Math.round(cost * 100) / 100 } : null);
    const shots = episode.shots || [];
    if (!shots.length) return { do: "stop", step: "fill", reason: "這一集還沒有鏡頭" };
    const unlined = shots.findIndex((s) => !String(s?.line ?? "").trim());
    if (unlined >= 0) return { do: "stop", step: "render", reason: "第 " + (unlined + 1) + " 個鏡頭沒有旁白" };
    // 1. Missing pictures. A shot that has one is never made again; a job already sent for a shot is waited for.
    // With motion on, a shot joined to the one before gets that shot's last frame instead (step 1b): no picture is bought.
    const missing = shots.filter((s, i) => !s?.image && !s?.video && !(run.motion && SC().joinsPrev(episode, i))), wait = [], todo = [];
    for (const s of missing) {
      const j = mine.filter((x) => x.input?.link?.target === "shot:" + s.id).at(-1);
      if (!j) todo.push(s);
      else if (["failed", "cancelled", "blocked"].includes(j.status)) return { do: "stop", ...autoRunFailure("fill", { shot: shots.indexOf(s) + 1 }, j.error || j.status, j.id) };
      else wait.push(s);
    }
    if (todo.length) {
      if (run.fill === "ai" && todo.some((s) => !String(s.text ?? "").trim())) return { do: "stop", step: "fill", reason: "缺畫面的鏡頭要有畫面描述才能 AI 生圖" };
      const cost = run.fill === "ai" ? todo.reduce((sum, s) => sum + (run.prices.byShotTwd?.[s.id] ?? run.prices.perPictureTwd), 0) : 0;
      return over(cost, "fill") || { do: "fill", shotIds: todo.map((s) => s.id), costTwd: cost };
    }
    if (wait.length) return { do: "wait" };
    // 1b. Card P0-A1/B2 動起來: every shot without a video, in order. A joined shot (接上一鏡) waits for the shot before to
    // have its video, then takes that video's last frame as its picture (do "frame", local and free), then moves from it.
    if (run.motion) {
      const moving = motionNext(project, episode, mine, run, ctx);
      if (moving) return moving.do === "motion" ? over(moving.costTwd, "motion") || moving : moving;
    }
    // 1c. Card E3b 配台詞: before the cut, so the render plays each character line in its voice (quickScenes voiceUrl).
    // 快速輸出 (kind "quick") keeps the narrator for lines not voiced yet, as its dialog says (unvoicedNote).
    if (run.kind !== "quick" && Array.isArray(ctx.speech)) {
      const voicing = voiceNext(project, episode, jobs, mine, ctx);
      if (voicing) return voicing.do === "voice" ? over(voicing.costTwd, "voice") || voicing : voicing;
    }
    if (voiceRegistering(project, episode, jobs)) return { do: "wait" }; // 快速輸出 too: it plays lines voiced on the shot card
    // 2. Template bookends, one per ratio, each rendered once (reused when one with the same key exists).
    const bookends = {};
    for (const ratio of run.ratios) {
      const b = episodeTransition(episode), cuts = renderCuts(episode);
      if (cuts) b.cuts = cuts;
      for (const which of ["intro", "outro"]) {
        const end = episode[which];
        if (!bookendOn(end)) continue;
        if (end.kind === "title") { b[which] = { kind: "title", title: end.fields.title, seconds: end.seconds }; continue; }
        const job = bookendJob(project, episode, which, ratio, templates);
        if (job.problem) return { do: "stop", step: which, reason: job.problem };
        const st = bookendState(jobs, job.input);
        if (st.state === "none") return { do: "bookend", which, ratio, input: job.input };
        if (st.state === "running") return { do: "wait" };
        if (st.state === "failed") return { do: "stop", ...autoRunFailure(which, { ratio }, st.error, st.jobId) };
        b[which] = { kind: "template", url: st.url };
      }
      // W17: a transition alone joins the shots (backend/quick-render.cjs sends it); 無 alone = nothing, as before.
      // D2: an episode's own cuts are always sent (all 無 still overrides its episode transition between shots).
      if (b.intro || b.outro || b.transition !== "無" || b.cuts) bookends[ratio] = b;
    }
    // 3. The quick renders not sent yet in this run (a ratio already sent is never sent twice; its newest job failing
    // stops the run there).
    const sent = new Map();
    // B26 從這裡繼續: a render finished in an EARLIER attempt (a resume bumps run.attempt) from shot pictures that have since
    // been swapped is not "sent": the resume renders again, then goes on to drafts. A render of this attempt never is
    // (its idempotency key is the same, so a repeat would only return the same job).
    for (const j of mine)
      if (j.input?.operation === "quick-render" && !(j.status === "succeeded" && (j.input.runAttempt ?? 0) < (run.attempt || 0) && shotsSwapped(episode, j.input.link?.from)))
        sent.set(j.input.settings?.ratio, j);
    for (const [ratio, j] of sent)
      if (["failed", "cancelled", "blocked"].includes(j.status)) return { do: "stop", ...autoRunFailure("render", { ratio }, j.error || j.status, j.id) };
    const left = run.ratios.filter((r) => !sent.has(r));
    if (!left.length) {
      if ([...sent.values()].some((j) => j.status !== "succeeded")) return { do: "wait" };
      return { do: run.until === "drafts" ? "drafts" : "done" };
    }
    const cost = run.prices.perRatioTwd * left.length;
    return over(cost, "render") || { do: "render", ratios: left, costTwd: cost, bookends };
  }

  // Card PJ.4 (spec §4): the one staleness rule of the workbench. A key recorded when something was made against a
  // place's key now; an unknown key now (place gone, engine without revisions) is never stale.
  const isStale = (recordedKey, currentKey) => currentKey != null && recordedKey !== currentKey;
  // B26: did any shot picture a render was made from (link.from, slot "shot:<id>", key = the picture/clip url) change since?
  // outputStale does not see this: a quick-render cut has no editRevision.
  const shotsSwapped = (episode, from) =>
    (Array.isArray(from) ? from : []).some((f) => typeof f?.slot === "string" && f.slot.startsWith("shot:") && isStale(f.key, current(episode, f.slot)));
  // The newest cut was made from shot pictures that are not the shots' pictures now (the stop panel says it will be re-rendered).
  function cutOutdated(episode) {
    const cut = (episode?.outputs || []).findLast((o) => o.derivedFrom == null),
      step = cut && (episode.steps || []).find((s) => s.jobId === cut.jobId);
    return !!step && shotsSwapped(episode, step.from);
  }
  const editRow = (episode, editRows) =>
    (episode?.edit && (Array.isArray(editRows) ? editRows : []).find((r) => editId(r) === episode.edit.projectId)) || null;
  // The key a place has now (spec §2 PJ.4 table). A line is trimmed: the editor voices and subtitles the trimmed line.
  function current(episode, slot, editRows) {
    if (typeof slot !== "string") return null;
    const shot = (id) => (episode?.shots || []).find((s) => s?.id === id);
    if (slot.startsWith("shot:")) {
      const s = shot(slot.slice(5));
      return s?.video || s?.image || null;
    }
    if (slot.startsWith("line:")) {
      const s = shot(slot.slice(5));
      return s?.line == null ? null : String(s.line).trim();
    }
    if (slot === "edit") {
      // A FilmCraft row has no revision (spec §8 C4); a bare pre-M3 row is revision 0 (ProjectEnvelope.unwrap).
      const row = episode?.edit?.engine === "workbench-editor" ? editRow(episode, editRows) : null;
      return row ? "rev:" + (own(row) && Number.isInteger(row.revision) ? row.revision : 0) : null;
    }
    if (slot === "export") return (episode?.outputs || []).findLast((o) => o.derivedFrom == null)?.url ?? null;
    return null;
  }
  // What an episode clip in the edit file was made from: a shot clip its picture, a subtitle its text, a voice-over the
  // line its job was sent with. A clip the user added has no slot and is never stale.
  function staleClip(episode, clip) {
    const slot = clip?.slot;
    if (typeof slot !== "string") return false;
    const key = slot.startsWith("shot:")
      ? clip.asset?.url
      : clip.kind === "text"
        ? clip.text
        : (episode?.steps || []).find((s) => s.jobId === clip.jobId)?.from?.[0]?.key;
    return key != null && isStale(key, current(episode, slot));
  }
  const toolOf = (episode, o) => (episode?.steps || []).find((s) => s.jobId === o.jobId)?.tool ?? null;
  // A cut (no derivedFrom) is stale when its edit file changed since; only the newest cut counts -- an older one is
  // history, not work to redo. A version made from a cut (step 10, derive) is stale when the newest cut is another
  // one and the same tool has not been run on the newest cut yet.
  function outputStale(episode, o, editRows) {
    const cut = current(episode, "export");
    if (o?.derivedFrom == null)
      return !!o && o.url === cut && o.editRevision != null && isStale("rev:" + o.editRevision, current(episode, "edit", editRows));
    const tool = toolOf(episode, o);
    return isStale(o.derivedFrom, cut) && !(episode.outputs || []).some((x) => x.derivedFrom === cut && toolOf(episode, x) === tool);
  }
  // "這支成片是怎麼做的": from the step that made outputUrl, back through every key and source url it used to the
  // steps that made them; one row per step of spec §6 (two shots = one row), newest step first.
  const STEP_NO = { shot: 3, retouch: 4, motion: 5, edit: 6, sound: 7, subtitle: 8, export: 9, finish: 10 };
  function lineage(episode, outputUrl) {
    const steps = episode?.steps || [],
      made = (url) => steps.findLast((s) => s.output?.url === url),
      seen = new Map();
    for (let todo = [made(outputUrl)]; todo.length; ) {
      const s = todo.shift();
      if (!s || seen.has(s.id)) continue;
      seen.set(s.id, s);
      for (const url of [...(s.from || []).map((f) => f.key), ...(s.sources || [])]) todo.push(made(url));
    }
    const rows = new Map();
    for (const s of seen.values()) {
      const row = rows.get(s.step) || { step: s.step, n: STEP_NO[s.step] ?? null, tools: [], at: s.at, outputs: [] };
      if (!row.tools.includes(s.tool)) row.tools.push(s.tool);
      if (s.at > row.at) row.at = s.at;
      if (s.output) row.outputs.push(s.output);
      rows.set(s.step, row);
    }
    // A step outside the 11 (derive) is the last thing done to a cut, so it comes first.
    return [...rows.values()].sort((a, b) => (b.n ?? 99) - (a.n ?? 99));
  }

  // The 12 steps of spec §6 (plan U6 splits the last, 送審, into 審片 and 發布), each "todo" | "done" | "optional" | "stale". Read from what the episode has, so an episode
  // without steps/outputs (spec §3.2) shows what its shots and edit file imply.
  function stepStates(episode, editRows, review) {
    const shots = episode?.shots || [],
      steps = episode?.steps || [],
      outputs = episode?.outputs || [],
      made = (name) => steps.some((s) => s.step === name),
      row = editRow(episode, editRows),
      // The edit file's clips: an editor envelope keeps them in native, a bare pre-M3 row is the project itself; a
      // FilmCraft row's clips are the engine's own (spec §8 C4: no clip-level staleness there).
      clips = episode?.edit?.engine === "workbench-editor" && row ? ((own(row) ? row.native : row)?.clips ?? []) : [],
      staleIn = (test) => clips.some((c) => test(c) && staleClip(episode, c)),
      // A line is voiced again by a newer step for it, so only each line's newest voice-over counts.
      voices = new Map(steps.filter((s) => s.step === "sound" && String(s.target).startsWith("line:")).map((s) => [s.target, s])),
      voiceStale = [...voices.values()].some((s) => s.from?.[0] && isStale(s.from[0].key, current(episode, s.target))),
      or = (state, stale) => (stale && state === "done" ? "stale" : state),
      // 快速輸出 (backend/quick-render.cjs) voices and subtitles on the server and never goes through an edit file, so for a
      // cut made that way, with no edit file, 剪輯/聲音/字幕 are not undone work. Only "todo" turns optional; a step really made stays "done".
      // Only the newest cut counts (same as outputStale): an older quick render is history once a later cut came from elsewhere.
      newestCut = outputs.findLast((o) => o.derivedFrom == null),
      viaQuick = !row && !!newestCut && toolOf(episode, newestCut) === "quick-render",
      skip = (state) => (viaQuick && state === "todo" ? "optional" : state);
    return [
      "done",
      shots.length ? "done" : "todo",
      shots.length && shots.every((s) => s?.image || s?.video) ? "done" : "todo",
      made("retouch") ? "done" : "optional",
      "optional", // spec §8 C6: a motion piece reaches the episode through 放到剪輯, never as a job of it
      skip(or(row ? "done" : "todo", staleIn((c) => String(c.slot).startsWith("shot:")))),
      skip(or(made("sound") ? "done" : "todo", voiceStale || staleIn((c) => c.kind === "audio"))),
      skip(or(made("subtitle") || clips.some((c) => c.kind === "text" && c.slot) ? "done" : "todo", staleIn((c) => c.kind === "text"))),
      or(outputs.length ? "done" : "todo", outputs.some((o) => o.derivedFrom == null && outputStale(episode, o, editRows))),
      or(made("finish") ? "done" : "optional", outputs.some((o) => TOOL_STEP[toolOf(episode, o)] === "finish" && outputStale(episode, o, editRows))),
      // 審片 and 發布 are decided on the main system (plan U6); the page reads them (scripts/projects-0.js reviewStates)
      // and shows them in place of these. Until it has, a cut that exists is not known to be reviewed.
      outputs.length ? (arguments.length < 3 ? "todo" : review ? review.reviewed ? "done" : "todo" : "unknown") : "optional",
      outputs.length ? (arguments.length < 3 ? "todo" : review ? review.drafted ? "done" : "todo" : "unknown") : "optional",
    ];
  }
  // U6.4: every surface consumes this exact result from the shared step states. No local workflow judgments.
  function nextAction(states) {
    if (!Array.isArray(states) || states.length !== 12) return null;
    if ([1, 2, 8].some((i) => !["done", "todo", "stale"].includes(states[i]))) return null;
    if (states[1] !== "done") return { key: "script", label: "寫腳本", target: "script" };
    if (states[2] !== "done" || states[8] !== "done") return { key: "video", label: "一鍵成片", target: "video" };
    if ([states[10], states[11]].some((s) => !["done", "todo"].includes(s))) return null;
    if (states[10] !== "done") return { key: "review", label: "審片", target: "qa" };
    if (states[11] !== "done") return { key: "release", label: "發布", target: "release" };
    return { key: "done", label: "完成", target: "done" };
  }

  const api = { NEW_COLOR_MATCH, colorReference, SPEECH_CUT_S, SPEECH_CUTS, speechOf, setSpeech, renderSpeechCuts, DIRECTOR_SPEECH, directorSpeech, editId, editTitle, newProject, newShot, castOf, castShots, setShots, adopt, keepSpine, findByEdit, TOOL_STEP, settle, setShot, QUICK_RATIOS, quickScenes, quickRenderJobs,
    TEMPLATE_RATIOS, normalizeBookend, setBookends, episodeTransition, bookendTransition, TRANSITION_SECONDS, bookendTransitionSeconds, ownCuts, cutOf, keepCuts, setCut, renderCuts, DIRECTOR_CUTS, directorCut, joinProblem, bookendJob, bookendKey, bookendState, AUTO_RUN_STEP, autoRunFailure, readStop, normalizeAutoRun, runLedger, checkLow, checkWhy, setAutoRun, autoRunNext, current, isStale, shotsSwapped, cutOutdated, staleClip, outputStale, lineage, stepStates, nextAction };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.EpisodeSpine = api;
})(typeof globalThis === "object" ? globalThis : this);
