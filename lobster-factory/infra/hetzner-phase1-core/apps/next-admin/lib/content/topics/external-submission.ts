// G3: the one place an article handed in from outside becomes a topic (PLAN-GPT-INTAKE). Both doors call it: the MCP
// internal route (G4, via "mcp") and the web form route (W1, via "web", which checks the person itself). In order:
// validate (nothing is written when anything fails) -> the site and its organization (an MCP submission only for an
// organization the owner's subscription may serve, a site whose 接受外部交稿 is on (S3)) -> the same request again returns the same topic (and starts one
// the daily cap held back) -> one 'manual' topic with source_ref.via = "external" carrying what make.ts
// externalSubmission reads -> started as 「核准並開始」 starts a topic (the topic's blocker incl. its features, the
// brand's daily cap), the making run after the answer. A new MCP topic also waits for the site's 每天幾篇 (S3, Taipei day).
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { loadSiteBrand } from "@/lib/content/brand-voice-store";
import { externalDailyCount, externalIntakeOn, type SiteContentDefaults } from "@/lib/content/brand-voice";
import { parseArticleMeta } from "@/lib/content/article/meta";
import { articleBodyImages, imagePlaceholders } from "@/lib/content/image/article-image";
import { subscriptionOrgAllowed } from "@/lib/content/text-road-guard";
import { isMintedDesignUrl } from "@/lib/storage/r2";
import { listAccounts } from "@/lib/social/store";
import { isWriterKey, writerKeysFor } from "@/lib/social/write-posts";
import { storedDailyLimit, storedPerTopicCap } from "@/lib/schedules/store";
import { externalTopicByRequest, externalTopicsSince, fromTaipei, move, proposeTopics, taipeiParts, type NewTopic, type Topic, type TopicStatus } from "./store";
import { DAILY_START_CAP, makeStarted, type TickDeps } from "./tick";
import { topicDeps, topicTargets } from "./make";

/** First phase: an article and its social posts; a video is G7's. */
export const EXTERNAL_FORMATS = ["article", "social"] as const;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,100}$/;
/** The longest body taken, the image probe's create_test_post html limit. */
export const MAX_MARKDOWN_CHARS = 400_000;
/** The body pictures an article carries (article-image.ts articleBodyImages: short 3, default 4). */
const BODY_COUNTS = [articleBodyImages("short"), articleBodyImages()];

export interface ExternalInput {
  siteId: string; requestId: string; markdown: string; bodyImages: string[]; coverBase: string; squareBase?: string | null;
  social: Record<string, string>; formats: readonly string[];
}
export interface Submitter { actor: string; via: "mcp" | "web" }

/** created = this call made the topic (false = the same request came before). missingSocial = connected channels without
 *  a text: not refused, the topic's social check names them (make.ts makeSocial). note = why it was not started now. */
export type AcceptResult =
  | { ok: true; topicId: string; status: TopicStatus; created: boolean; missingSocial: string[]; note?: string }
  | { ok: false; code: "invalid" | "site_not_found" | "forbidden" | "duplicate_keyword" | "blocked"; error: string };

/** What acceptExternalSubmission reads and writes; the default is the database and the topic pipeline (tests pass their own). */
export interface AcceptPorts {
  /** The active site's organization and stored settings (null = no such active site or no organization). */
  site(siteId: string): Promise<{ organizationId: string; defaults: SiteContentDefaults } | null>;
  /** External topics made for the site since `since` (ISO). */
  externalSince(siteId: string, since: string): Promise<number>;
  subscriptionAllowed(orgId: string): Promise<boolean>;
  /** The writer keys of the organization's connected channels a topic of these formats writes for. */
  connectedKeys(orgId: string, formats: readonly string[]): Promise<string[]>;
  byRequest(siteId: string, requestId: string): Promise<Topic | null>;
  /** Inserted, or null when the organization already has the keyword that month (the unique key). */
  insert(row: NewTopic): Promise<Topic | null>;
  /** The topic pipeline for this organization as `actor`, and its daily cap. */
  pipeline(orgId: string, actor: string): Promise<{ deps: TickDeps; cap: number }>;
  approve(t: Topic): Promise<Topic | null>;
  /** Runs after the answer (next/server after). */
  later(run: () => Promise<unknown>): void;
}

function dbPorts(sb: SupabaseClient): AcceptPorts {
  return {
    site: async (siteId) => {
      const s = await loadSiteBrand(sb, siteId);
      return s?.organizationId ? { organizationId: s.organizationId, defaults: s.defaults } : null;
    },
    externalSince: (siteId, since) => externalTopicsSince(sb, siteId, since),
    subscriptionAllowed: (orgId) => subscriptionOrgAllowed(orgId),
    connectedKeys: async (orgId, formats) => writerKeysFor((await listAccounts(orgId, { hydrateProfile: false }))
      .filter((a) => a.status === "connected" && topicTargets(formats, a.platform)).map((a) => a.platform)),
    byRequest: (siteId, requestId) => externalTopicByRequest(sb, siteId, requestId),
    insert: async (row) => (await proposeTopics(sb, [row]))[0] ?? null,
    pipeline: async (orgId, actor) => ({
      // the brand's per-topic cap and daily limit set on /ops/schedules, as the start button reads them
      deps: topicDeps(sb, orgId, actor, { capTwd: await storedPerTopicCap(orgId, "content_pipeline") }),
      cap: (await storedDailyLimit(orgId, "content_pipeline")) ?? DAILY_START_CAP,
    }),
    approve: (t) => move(sb, t, "approved", { last_error: null }),
    later: (run) => after(run),
  };
}

/** Why the input cannot be taken (null = it can), checked before anything is read or written. */
export function externalInputProblem(i: ExternalInput): string | null {
  if (typeof i.siteId !== "string" || !i.siteId) return "沒有指定網站（siteId）";
  if (typeof i.requestId !== "string" || !REQUEST_ID_RE.test(i.requestId)) return "requestId 要 8–100 字，只能用英數、底線、連字號";
  if (!Array.isArray(i.formats) || i.formats.length !== EXTERNAL_FORMATS.length || !EXTERNAL_FORMATS.every((f) => i.formats.includes(f)))
    return `格式只能是 ${EXTERNAL_FORMATS.join(" + ")}（目前不收影片）`;
  if (typeof i.markdown !== "string" || !i.markdown.trim()) return "沒有正文（markdown）";
  if (i.markdown.length > MAX_MARKDOWN_CHARS) return `正文超過 ${MAX_MARKDOWN_CHARS.toLocaleString("en-US")} 字`;
  const meta = parseArticleMeta(i.markdown);
  if (!meta) return "正文的 meta 區塊缺 SEO_TITLE 或 META_DESC";
  if (!meta.cover?.title || !meta.cover.subtitle) return "meta 區塊缺 COVER_TITLE 或 COVER_SUBTITLE";
  if (meta.seoTitle.length > 300) return "SEO_TITLE 超過 300 字";
  if ((meta.focusKeyword || meta.seoTitle).length > 200) return "FOCUS_KEYWORD 超過 200 字";
  const placeholders = [...i.markdown.matchAll(imagePlaceholders())].length;
  if (!Array.isArray(i.bodyImages) || placeholders !== i.bodyImages.length) return `正文有 ${placeholders} 個圖片佔位符，內文圖卻交了 ${Array.isArray(i.bodyImages) ? i.bodyImages.length : 0} 張，數量要一樣`;
  if (!BODY_COUNTS.includes(placeholders)) return `內文圖要 ${BODY_COUNTS.join(" 或 ")} 張，這篇是 ${placeholders} 張`;
  const urls = [...i.bodyImages, i.coverBase, ...(i.squareBase ? [i.squareBase] : [])];
  const bad = urls.filter((u) => !isMintedDesignUrl(u));
  if (bad.length) return `圖片要先存進自家 R2（designs/ 或 web/ 底下的 年-月/UUID.png|jpg|jpeg|webp）才能交：${bad.map(String).join("、")}`;
  if (!i.social || typeof i.social !== "object" || Array.isArray(i.social)) return "社群文字（social）要是「頻道 → 文字」";
  const unknown = Object.keys(i.social).filter((k) => !isWriterKey(k));
  if (unknown.length) return `社群文字有不認得的頻道：${unknown.join("、")}`;
  const notText = Object.entries(i.social).filter(([, v]) => typeof v !== "string" || !v.trim()).map(([k]) => k);
  if (notText.length) return `社群文字是空的：${notText.join("、")}`;
  return null;
}

export async function acceptExternalSubmission(input: ExternalInput, who: Submitter, ports?: AcceptPorts): Promise<AcceptResult> {
  const problem = externalInputProblem(input);
  if (problem) return { ok: false, code: "invalid", error: problem };
  if (!ports) {
    const sb = getSupabaseWriteClient();
    if (!sb) throw new Error("Supabase not configured");
    ports = dbPorts(sb);
  }
  const site = await ports.site(input.siteId);
  if (!site) return { ok: false, code: "site_not_found", error: "網站不存在或已停用" };
  const orgId = site.organizationId;
  // the GPT door spends the owner's subscription: only on organizations it may serve (I1), only into a site that took it
  // on (S3); the web door checks the person and ignores both
  if (who.via === "mcp" && !(await ports.subscriptionAllowed(orgId))) return { ok: false, code: "forbidden", error: "這個網站不屬於可以用訂閱交稿的組織" };
  if (who.via === "mcp" && !externalIntakeOn(site.defaults)) return { ok: false, code: "forbidden", error: "這個網站沒有開啟 GPT 交稿" };
  const missingSocial = (await ports.connectedKeys(orgId, input.formats)).filter((k) => !(k in input.social));
  const same = (t: Topic): AcceptResult => ({ ok: true, topicId: t.id, status: t.status, created: false, missingSocial });

  const earlier = await ports.byRequest(input.siteId, input.requestId);
  if (earlier) {
    if (earlier.organization_id !== orgId) return { ok: false, code: "forbidden", error: "requestId 已被別的組織用過" };
    // approved and never started (the daily cap held it): the same request tries the start again. Any other state is only read.
    if (earlier.status !== "approved" || earlier.started_on) return same(earlier);
    const { deps, cap } = await ports.pipeline(orgId, who.actor);
    const held = await deps.blocker(earlier);
    if (held) return { ok: true, topicId: earlier.id, status: earlier.status, created: false, missingSocial, note: held };
    return { ok: true, topicId: earlier.id, created: false, missingSocial, ...(await startNow(ports, deps, cap, earlier)) };
  }

  // S3: a new MCP topic only under the site's daily count (the same request again, above, is not a new one). Counted
  // over both doors' external topics of the Taipei day: the count is how many outside articles the site takes a day.
  if (who.via === "mcp") {
    const limit = externalDailyCount(site.defaults), today = taipeiParts(new Date().toISOString());
    if ((await ports.externalSince(input.siteId, fromTaipei(today.month, today.day, 0))) >= limit)
      return { ok: false, code: "blocked", error: `今天的外部交稿已達上限 ${limit} 篇` };
  }
  const meta = parseArticleMeta(input.markdown)!;
  const row: NewTopic = {
    organization_id: orgId, site_id: input.siteId, title: meta.seoTitle, keyword: meta.focusKeyword || meta.seoTitle, angle: null,
    source: "manual", month: `${taipeiParts(new Date().toISOString()).month}-01`, scheduled_for: null, formats: [...EXTERNAL_FORMATS],
    created_by: who.actor,
    // the shape make.ts externalSubmission reads (G2)
    source_ref: { via: "external", submitted_via: who.via, request_id: input.requestId, markdown: input.markdown, body_images: [...input.bodyImages],
      cover_base: input.coverBase, ...(input.squareBase ? { square_base: input.squareBase } : {}), social: { ...input.social } },
  };
  const { deps, cap } = await ports.pipeline(orgId, who.actor);
  // before anything is written: a topic that could not start (its site, a feature its making uses) is not created
  const draft: Topic = { ...row, id: "", angle: null, scheduled_for: null, source_ref: row.source_ref!, formats: [...EXTERNAL_FORMATS],
    status: "proposed", artifacts: {}, review: null, version: 0, last_error: null, started_on: null, created_at: "", updated_at: "" };
  const blocked = await deps.blocker(draft);
  if (blocked) return { ok: false, code: "blocked", error: blocked };

  const created = await ports.insert(row);
  if (!created) {
    // the unique (organization, month, keyword) refused it: the same request arriving twice at once, or another topic
    const raced = await ports.byRequest(input.siteId, input.requestId);
    if (raced) return same(raced);
    return { ok: false, code: "duplicate_keyword", error: `這個月已經有關鍵字「${row.keyword}」的題目，換一個 FOCUS_KEYWORD 再交` };
  }
  const approved = await ports.approve(created);
  if (!approved) return { ok: true, topicId: created.id, status: created.status, created: true, missingSocial, note: "題目剛被別處改動，沒有開始" };
  return { ok: true, topicId: approved.id, created: true, missingSocial, ...(await startNow(ports, deps, cap, approved)) };
}

/** Starts an approved topic under the daily cap (counted on the brand's own day); its making runs after the answer. */
async function startNow(ports: AcceptPorts, deps: TickDeps, cap: number, approved: Topic): Promise<{ status: TopicStatus; note?: string }> {
  const started = await deps.start(approved, cap);
  if (!started) {
    // null is also "another caller started it first" (the same request twice at once): read before blaming the cap
    const now = await ports.byRequest(approved.site_id!, String(approved.source_ref.request_id));
    if (now && (now.status !== "approved" || now.started_on)) return { status: now.status };
    return { status: approved.status, note: `今天已經開始 ${cap} 題（每天上限），題目已核准，等排程或明天按「開始」` };
  }
  ports.later(() => makeStarted(deps, started).then((r) => console.info(`[content/topics/external] ${started.id} ${r}`),
    (e) => console.error(`[content/topics/external] ${started.id} not recorded:`, e)));
  return { status: started.status };
}
