import { NextResponse } from "next/server";
import Transitions from "@/public/editor-shared/transitions.js";
import { workbenchAuthorized } from "@/lib/content/video/workbench-internal";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { runForOrg } from "@/lib/entitlements/grant";
import { parseAutoBudget, type AutoBudget } from "@/lib/content/video/auto-run-budget";
import type { RightsSource } from "@/lib/content/video/asset-origin";
import { ensureWorkbenchProject, updateProjectRow } from "@/lib/content/video/projects";
import { renderAssetHostError, submitDraftRender } from "@/lib/content/video/draft-render";
import { finalizeVideoJob } from "@/lib/content/video/finalize";
import { readJob } from "@/lib/content/video/job-store";
import { videoObjectKey } from "@/lib/content/blocks/video-pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Plan U5 快速輸出: the workbench renders one episode ratio on our render service (the staff draft render's code,
 * lib/content/video/draft-render.ts) as a workbench job. Bearer = VW_INTERNAL_TOKEN; unset = every call 401.
 * POST {organizationId, sourceRef, title, ratio, scenes:[{narration, assetId}], tts?:{provider, voice}, intro?:{title,
 * seconds}, autonomy?, userId?} -> 202 {jobId, projectId}. Scenes name registered assets of THIS org only: the url and
 * the rights the render uses are read here, never taken from the caller; another org's id answers 404.
 * GET ?organizationId=&jobId= -> {status: running|error|done}; done = the finished video's main-system row
 * (assetId, checksumSha256, url, ratio, rightsSources). The render's input assets are library assets: nothing is deleted.
 * Plan U5.4: intro?/outro? = {kind:"title", title, seconds} | {kind:"template", assetId} (a rendered template video of
 * THIS org, checked like the scenes), transition? any transitions.js name (old ones too; sent as Transitions.wire), transitionSeconds? 0.2-2 -> joined into the
 * one video by the service. An intro without kind = the old title card (intro_title), unchanged.
 * Plan U5.3: embedSiteId? (with autonomy auto_after_render only) = after the schedule's social drafts, a new WordPress
 * draft on this org's site with the video embedded (project-advance-deps drafts). autonomy never takes full_auto: a
 * button a person presses goes at most to drafts (plan §12, §13 C3). A run a person stopped (brief_json.autoStop = its
 * runId, PATCH /api/video/projects) is refused 409 before any render and never re-arms the row.
 * Card W19: music? = null | {assetId} (an audio asset of THIS org -- the workbench registers its built-in library track,
 * checked like the scenes) laid under the shots; nativeSound? "keep" | "off" (missing = "off" = the old sound) keeps a
 * video shot's own sound under the narration. Both go to video-service as sound (render-client, capability audio_mix).
 * shotLength? "voice" | "longer" (missing = "voice" = as before): "longer" = a shot lasts the longer of its voice and its
 * video clip (operator 2026-12-03; video-service capability shot_length).
 * Card D2: cuts? = [{transition, transitionSeconds}], one per cut between scenes (scenes - 1): each cut's own join; absent =
 * every cut is `transition` (as before). Sent with the bookends (video-service capability cut_joins).
 * Card E3: scenes[].voiceAssetId? = the line already spoken in its character's voice (an audio asset of THIS org, made and
 * charged once by the workbench's speech job): its url goes to video-service as the scene's voice, so that scene has no
 * TTS here. Another org's id or a non-audio asset refuses the whole request (400). No voiceAssetId = the old request.
 * Card D3: beatSync? true (with music only; missing = false = as before) = each cut between shots on a beat of the music
 * (video-service capability beat_sync).
 * Card B4: colorMatch? {reference: scene index} = every other shot colour-matched to that shot before the cut; missing =
 * no grading (as before). Sent as colorMatch (video-service capability color_match).
 * Card D4: speechCuts? = one number per cut between scenes (scenes - 1), seconds the next scene's narration starts off
 * the picture cut (< 0 = before it, J-cut; > 0 = after it, L-cut; |x| <= 1); missing = as before (capability speech_cuts).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9._:-]{1,200}$/;
const VOICE = /^[A-Za-z0-9:._-]{0,64}$/;
const RATIOS = new Set(["16x9", "9x16", "4x5"]);   // finalize.ts EXPECTED_VIDEO_DIMENSIONS
const MAX_SCENES = 30;                             // video-service RENDER_MAX_SCENES default
const AUTONOMY = new Set(["guided", "auto_after_render"]);
type Body = Record<string, unknown>;
const obj = (v: unknown): Body | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Body : null);

const authorized = workbenchAuthorized;
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

type Join = { transition: string; transitionSeconds: number };
type Bookend = { kind: "title"; title: string; seconds: number } | { kind: "template"; assetId: string };
type Parsed = {
  organizationId: string; sourceRef: string; title: string; ratio: string; scenes: { narration: string; assetId: string; voiceAssetId?: string }[];
  tts: { provider: "edge" | "openai"; voice: string }; intro: { title: string; seconds: number } | null; autonomy: string | null; actor: string;
  bookends: { intro: Bookend | null; outro: Bookend | null; transition: string; transitionSeconds: number; cuts?: Join[] } | null;
  embedSiteId: string | null;
  autoBudget: AutoBudget | null;
  musicAssetId: string | null;
  nativeSound: "keep" | "off";
  shotLength: "voice" | "longer";
  beatSync: boolean;
  colorReference: number | null;
  speechCuts: number[] | null;
};
function bookend(v: unknown): Bookend | string {
  const o = obj(v);
  if (o?.kind === "template") return typeof o.assetId === "string" && UUID.test(o.assetId) ? { kind: "template", assetId: o.assetId } : "a template bookend needs an assetId";
  const t = typeof o?.title === "string" ? o.title.trim() : "", sec = Number(o?.seconds);
  if (o?.kind !== "title" || !t || t.length > 80 || !Number.isFinite(sec) || sec <= 0 || sec > 15) return "a title bookend needs a title (1-80) and 0-15 seconds";
  return { kind: "title", title: t, seconds: sec };
}
// card R2: any transition name (old ones too) -> what video-service joins with (the transitions module)
function join(transition: unknown, seconds: unknown): Join | string {
  const t: string | null = Transitions.wire(transition ?? "none"), ts = seconds === undefined ? 0.5 : Number(seconds);
  if (t === null) return "invalid transition";
  if (t !== "none" && !(ts >= 0.2 && ts <= 2)) return "transitionSeconds must be 0.2-2";
  return { transition: t, transitionSeconds: ts };
}
function parse(b: Body | null): Parsed | string {
  if (!b) return "invalid_json";
  const organizationId = typeof b.organizationId === "string" ? b.organizationId : "";
  const sourceRef = typeof b.sourceRef === "string" ? b.sourceRef : "";
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const ratio = typeof b.ratio === "string" ? b.ratio : "";
  if (!UUID.test(organizationId) || !REF.test(sourceRef)) return "organizationId and sourceRef required";
  if (!title || title.length > 180) return "title must be 1-180 characters";
  if (!RATIOS.has(ratio)) return "ratio must be 16x9, 9x16 or 4x5";
  const raw = Array.isArray(b.scenes) ? b.scenes : [];
  if (!raw.length || raw.length > MAX_SCENES) return `scenes must be 1-${MAX_SCENES}`;
  const scenes: Parsed["scenes"] = [];
  for (const s of raw) {
    const o = obj(s), narration = typeof o?.narration === "string" ? o.narration.trim() : "", assetId = typeof o?.assetId === "string" ? o.assetId : "";
    // The engine times a scene by its voice (video-service pipeline.py _audio_duration): a scene without words has no length.
    if (!narration || narration.length > 2000 || !UUID.test(assetId)) return "every scene needs narration (1-2000 characters) and an assetId";
    const voice = o?.voiceAssetId;
    if (voice !== undefined && !(typeof voice === "string" && UUID.test(voice))) return "a scene voice needs an assetId";
    scenes.push({ narration, assetId, ...(typeof voice === "string" ? { voiceAssetId: voice } : {}) });
  }
  const t = b.tts === undefined ? {} : obj(b.tts);
  const provider = t?.provider ?? "edge", voice = t?.voice ?? "";
  if (!t || (provider !== "edge" && provider !== "openai") || typeof voice !== "string" || !VOICE.test(voice)) return "invalid tts";
  let intro: Parsed["intro"] = null, bookends: Parsed["bookends"] = null;
  // A transition alone (no 片頭／片尾) still joins the shots (video-service _xfade_scenes; operator 2026-11-30).
  const transitionOnly = b.intro === undefined && b.outro === undefined && typeof b.transition === "string" && Transitions.wire(b.transition) !== "none";
  if (obj(b.intro)?.kind !== undefined || b.outro !== undefined || transitionOnly || b.cuts !== undefined) {
    const i = b.intro === undefined ? null : bookend(b.intro), o = b.outro === undefined ? null : bookend(b.outro);
    if (typeof i === "string") return i;
    if (typeof o === "string") return o;
    const j = join(b.transition, b.transitionSeconds);
    if (typeof j === "string") return j;
    let cuts: Join[] | undefined;
    if (b.cuts !== undefined) {
      if (!Array.isArray(b.cuts) || b.cuts.length !== scenes.length - 1) return "cuts must have one join per cut between scenes";
      cuts = [];
      for (const c of b.cuts) {
        const one = join(obj(c)?.transition, obj(c)?.transitionSeconds);
        if (typeof one === "string") return one;
        cuts.push(one);
      }
    }
    bookends = { intro: i, outro: o, ...j, ...(cuts ? { cuts } : {}) };
  } else if (b.intro !== undefined) {
    const i = obj(b.intro), it = typeof i?.title === "string" ? i.title.trim() : "", sec = Number(i?.seconds);
    if (!it || it.length > 80 || !Number.isFinite(sec) || sec <= 0 || sec > 15) return "intro needs a title (1-80) and 0-15 seconds";
    intro = { title: it, seconds: sec };
  }
  const autonomy = b.autonomy === undefined ? null : String(b.autonomy);
  if (autonomy !== null && !AUTONOMY.has(autonomy)) return "invalid autonomy";
  const embedSiteId = b.embedSiteId === undefined || b.embedSiteId === null ? null : String(b.embedSiteId);
  if (embedSiteId !== null && (!UUID.test(embedSiteId) || autonomy !== "auto_after_render")) return "embedSiteId needs a site id and autonomy auto_after_render";
  if (b.userId !== undefined && (typeof b.userId !== "string" || !UUID.test(b.userId))) return "invalid userId";
  const autoBudget = b.autoBudget === undefined ? null : parseAutoBudget(b.autoBudget);
  if (b.autoBudget !== undefined && !autoBudget) return "invalid autoBudget";
  const music = b.music === undefined || b.music === null ? null : obj(b.music);
  if (music !== null && !(typeof music?.assetId === "string" && UUID.test(music.assetId))) return "music needs an assetId";
  const nativeSound = b.nativeSound === undefined ? "off" : b.nativeSound;
  if (nativeSound !== "keep" && nativeSound !== "off") return "nativeSound must be keep or off";
  const shotLength = b.shotLength === undefined ? "voice" : b.shotLength;
  if (shotLength !== "voice" && shotLength !== "longer") return "shotLength must be voice or longer";
  const beatSync = b.beatSync === undefined ? false : b.beatSync;
  if (typeof beatSync !== "boolean") return "beatSync must be true or false";
  if (beatSync && music === null) return "beatSync needs music";
  const cm = b.colorMatch === undefined || b.colorMatch === null ? null : obj(b.colorMatch);
  const colorReference = cm === null ? null : cm?.reference;
  if (b.colorMatch !== undefined && b.colorMatch !== null && !(Number.isInteger(colorReference) && (colorReference as number) >= 0 && (colorReference as number) < scenes.length))
    return "colorMatch.reference must be a scene index";
  const speechCuts = b.speechCuts === undefined || b.speechCuts === null ? null : b.speechCuts;
  if (speechCuts !== null && !(Array.isArray(speechCuts) && speechCuts.length === scenes.length - 1 &&
      speechCuts.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1)))
    return "speechCuts must have one number (-1 to 1 seconds) per cut between scenes";
  return { organizationId, sourceRef, title, ratio, scenes, tts: { provider, voice }, intro, autonomy, actor: "video:" + (b.userId ?? "workbench"), bookends, embedSiteId, autoBudget,
    musicAssetId: music ? String(music.assetId) : null, nativeSound, shotLength, beatSync,
    colorReference: colorReference === null ? null : (colorReference as number), speechCuts: speechCuts as number[] | null };
}

export async function POST(req: Request): Promise<Response> {
  if (!authorized(req)) return fail(401, "unauthorized");
  const p = parse(obj(await req.json().catch(() => null)));
  if (typeof p === "string") return fail(400, p);
  const db = getSupabaseWriteClient(); if (!db) return fail(503, "db_unavailable");

  // Invariant: a scene's picture and a template bookend are registered assets of this org; url and rights come from the row.
  const ends = [p.bookends?.intro, p.bookends?.outro].flatMap((e) => (e?.kind === "template" ? [e.assetId] : []));
  const music = p.musicAssetId ? [p.musicAssetId] : [];
  const voices = p.scenes.flatMap((s) => (s.voiceAssetId ? [s.voiceAssetId] : []));
  const ids = [...new Set([...p.scenes.map((s) => s.assetId), ...ends, ...music, ...voices])];
  const found = await db.from("media_assets").select("id, object_url, mime_type, metadata").eq("organization_id", p.organizationId).in("id", ids);
  if (found.error) return fail(502, "asset_lookup_failed");
  const byId = new Map((found.data ?? []).map((r) => [String(r.id), r]));
  // Card E3: a voice is refused as a whole request (not skipped, never another org's file): this org's audio only.
  if (voices.some((id) => !String(byId.get(id)?.mime_type ?? "").startsWith("audio/"))) return fail(400, "a scene voice must be an audio asset of this organization");
  if (ids.some((id) => !byId.has(id))) return fail(404, "asset not found");
  if (p.scenes.some((s) => !/^(image|video)\//.test(String(byId.get(s.assetId)!.mime_type ?? "")))) return fail(400, "a scene asset must be an image or a video");
  if (ends.some((id) => !String(byId.get(id)!.mime_type ?? "").startsWith("video/"))) return fail(400, "a template bookend must be a video");
  if (music.some((id) => !String(byId.get(id)!.mime_type ?? "").startsWith("audio/"))) return fail(400, "music must be an audio asset");
  const urls = p.scenes.map((s) => String(byId.get(s.assetId)!.object_url ?? ""));
  const urlOf = (id: string) => String(byId.get(id)!.object_url ?? "");
  const hostError = await renderAssetHostError([...urls, ...ends.map(urlOf), ...music.map(urlOf), ...voices.map(urlOf)]);
  if (hostError) return fail(400, hostError);
  // The video's rights = its pictures' recorded entries (as the workbench's own renders inherit them, main-system.cjs).
  const seen = new Set<string>(), rightsSources: RightsSource[] = []; // a template bookend's and the music's rights are the video's too
  for (const id of ids) {
    const row = byId.get(id)!, stored = (obj(row.metadata)?.rightsSources ?? []) as unknown[];
    for (const e of stored.length ? stored : [{ kind: "unknown", url: String(row.object_url) }]) {
      const key = JSON.stringify(e);
      if (!seen.has(key) && rightsSources.length < 200) { seen.add(key); rightsSources.push(e as RightsSource); }
    }
  }

  if (p.embedSiteId) {
    const site = await db.from("wp_sites").select("id").eq("id", p.embedSiteId).eq("organization_id", p.organizationId).maybeSingle();
    if (site.error) return fail(502, "site_lookup_failed");
    if (!site.data) return fail(404, "site not found");
  }
  const seg = (e: Bookend | null) => (!e ? undefined : e.kind === "title" ? { title: e.title, duration: e.seconds } : { assetUrl: urlOf(e.assetId) });

  const project = await ensureWorkbenchProject(db, p.organizationId, p.sourceRef, p.title, { production_mode: "quick_video" });
  if (project.ok === false) return fail(500, "project_failed");
  const projectId = String(project.item.id);
  // A person stopped this run (PATCH /api/video/projects autoRun stop): its renders not yet sent are not sent, nor billed.
  const stoppedRun = (row: Record<string, unknown>) => !!p.autoBudget && obj(row.brief_json)?.autoStop === p.autoBudget.runId;
  if (stoppedRun(project.item)) return fail(409, "這趟一鍵執行已停止");
  const submit = () => submitDraftRender({
    organizationId: p.organizationId,
    scenes: p.scenes.map((s, i) => ({ id: i + 1, narration: s.narration, ...(s.voiceAssetId ? { voiceUrl: urlOf(s.voiceAssetId) } : {}) })),
    formatAssets: { [p.ratio]: urls }, formats: [p.ratio],
    title: p.title,
    ttsProvider: p.tts.provider, ttsVoice: p.tts.voice || undefined,
    ...(p.intro ? { introTitle: p.intro.title, introDuration: p.intro.seconds } : {}),
    ...(p.bookends ? { bookends: { intro: seg(p.bookends.intro), outro: seg(p.bookends.outro), transition: p.bookends.transition, transitionSeconds: p.bookends.transitionSeconds, ...(p.bookends.cuts ? { cuts: p.bookends.cuts } : {}) } } : {}),
    ...(p.musicAssetId || p.nativeSound === "keep" || p.shotLength === "longer" ? { sound: { ...(p.musicAssetId ? { musicUrl: urlOf(p.musicAssetId) } : {}), nativeSound: p.nativeSound, ...(p.shotLength === "longer" ? { shotLength: "longer" as const } : {}), ...(p.beatSync ? { beatSync: true } : {}) } } : {}),
    ...(p.colorReference !== null ? { colorMatch: { reference: p.colorReference } } : {}),
    ...(p.speechCuts ? { speechCuts: p.speechCuts } : {}),
    r2Keys: [],
    rightsSources,
    projectId,
    ...(p.autoBudget ? { autoRunId: p.autoBudget.runId } : {}),
  });
  // Paid narration bills this org (as the staff route's withFeature does); other voices ask nothing.
  const sub = p.tts.provider === "openai" ? await runForOrg(p.organizationId, p.actor, submit) : await submit();
  if (sub.ok === false) return fail(sub.status, sub.error);
  // The project remembers how far it runs on its own (old VideoStudio: written once the render was accepted), and whether
  // the schedule also embeds the video in a new WordPress draft (brief_json.autoEmbed, read by project-advance-deps).
  // Merged on a fresh read: a stop that landed while this render was submitted keeps the row unarmed.
  const saved = await updateProjectRow(db, p.organizationId, projectId, (row) => {
    if (!p.autonomy) return { lifecycle_stage: "produce" };
    const oldBrief = (obj(row.brief_json) ?? {}) as Record<string, unknown>;
    const sameRun = p.autoBudget && obj(oldBrief.autoBudget)?.runId === p.autoBudget.runId;
    const { autoEmbed: _old, ...rest } = oldBrief;
    void _old;
    if (p.autoBudget && !sameRun) { delete rest.autoDrafts; delete rest.autoEmbedded; delete rest.autoRerender; }
    // Same run: the row's limit wins (a resume may have raised it while this render was submitted); spent only grows.
    const kept = sameRun ? obj(oldBrief.autoBudget) : null;
    if (p.autoBudget) rest.autoBudget = { ...p.autoBudget, startedAt: kept ? kept.startedAt : new Date().toISOString(),
      budgetTwd: kept && Number.isFinite(Number(kept.budgetTwd)) ? Number(kept.budgetTwd) : p.autoBudget.budgetTwd,
      spentTwd: kept ? Math.max(p.autoBudget.spentTwd, Number(kept.spentTwd) || 0) : p.autoBudget.spentTwd };
    const brief = p.embedSiteId ? { ...rest, autoEmbed: { siteId: p.embedSiteId } } : rest;
    return { lifecycle_stage: "produce", brief_json: brief, ...(stoppedRun(row) ? {} : { autonomy: p.autonomy, last_error: null }) };
  });
  if (saved.ok === false) console.warn("[vw-quick-render] project stage update failed:", saved.error);
  return NextResponse.json({ ok: true, jobId: sub.jobId, projectId }, { status: 202 });
}

export async function GET(req: Request): Promise<Response> {
  if (!authorized(req)) return fail(401, "unauthorized");
  const q = new URL(req.url).searchParams, organizationId = q.get("organizationId") ?? "", jobId = q.get("jobId") ?? "";
  if (!UUID.test(organizationId) || !UUID.test(jobId)) return fail(400, "organizationId and jobId required");
  let job;
  try { job = await readJob(jobId); } catch { return fail(502, "job_lookup_failed"); }
  if (!job || job.organizationId !== organizationId) return fail(404, "not found");
  const r = await finalizeVideoJob(job);
  if (r.status === "error") return NextResponse.json({ ok: true, status: "error", error: r.error ?? "render failed" });
  if (r.status !== "done") return NextResponse.json({ ok: true, status: "running" });
  const ratio = job.recordParams?.formats?.[0] ?? "", url = r.video?.outputs?.[ratio];
  const db = getSupabaseWriteClient(); if (!db) return fail(503, "db_unavailable");
  const row = url ? await db.from("media_assets").select("id, checksum_sha256, object_url, metadata")
    .eq("organization_id", organizationId).eq("storage_backend", "r2").eq("object_key", videoObjectKey(url)).eq("version", 1).maybeSingle() : null;
  if (row?.error) return fail(502, "asset_lookup_failed");
  // Recording is best-effort in finalize; the reconcile sweep records a missed row within minutes. Until then: running.
  if (!row?.data) return NextResponse.json({ ok: true, status: "running" });
  return NextResponse.json({
    ok: true, status: "done", ratio, assetId: String(row.data.id), checksumSha256: row.data.checksum_sha256 ?? null,
    url: String(row.data.object_url), rightsSources: obj(row.data.metadata)?.rightsSources ?? [],
    ...(typeof obj(row.data.metadata)?.mainUrl === "string" ? { mainUrl: obj(row.data.metadata)?.mainUrl } : {}),
    // the caption-less copy (video-pipeline V4.8): the workbench cuts the free covers from it
    ...(typeof obj(row.data.metadata)?.cleanUrl === "string" ? { cleanUrl: obj(row.data.metadata)?.cleanUrl } : {}),
    captionCues: obj(row.data.metadata)?.captionCues ?? [], mainCaptionCues: obj(row.data.metadata)?.mainCaptionCues ?? [],
    title: obj(row.data.metadata)?.title ?? "", script: obj(row.data.metadata)?.script ?? "",
  });
}
