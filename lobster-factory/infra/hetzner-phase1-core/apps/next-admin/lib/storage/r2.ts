import { createHash, randomUUID } from "node:crypto";

/**
 * Cloudflare R2 object storage via the Cloudflare REST API.
 *
 * Follows the established convention from /root/lobster-phase1/scripts/upload-to-r2.sh:
 * plain Bearer-token PUT against api.cloudflare.com — no S3 credentials, no aws-sdk.
 * Designs live in their own bucket (R2_DESIGNS_BUCKET), never in the backup bucket.
 */

const DEFAULT_DESIGNS_BUCKET = "lobster-designs";
// Public dev URL of the designs bucket (enabled 2026-06-11). Not a secret — it is the
// public serving origin. Override with R2_DESIGNS_PUBLIC_BASE when a custom domain lands.
const DEFAULT_PUBLIC_BASE = "https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev";

export interface R2PutResult {
  ok: true;
  objectKey: string;
  publicUrl: string;
  byteSize: number;
  checksumSha256: string;
}

export interface R2PutError {
  ok: false;
  error: string;
}

/** The designs bucket name (REST helpers here and the S3 client in r2-s3.ts address the same bucket). */
export function designsBucket(): string {
  return process.env.R2_DESIGNS_BUCKET ?? DEFAULT_DESIGNS_BUCKET;
}

function getR2Config(): { apiToken: string; accountId: string; bucket: string; publicBase: string } | null {
  const apiToken = process.env.R2_API_TOKEN;
  const accountId = process.env.R2_ACCOUNT_ID;
  if (!apiToken || !accountId) return null;
  return {
    apiToken,
    accountId,
    bucket: designsBucket(),
    publicBase: (process.env.R2_DESIGNS_PUBLIC_BASE || DEFAULT_PUBLIC_BASE).replace(/\/+$/, ""),
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

/** Public serving origin of the designs bucket (no trailing slash). Not a secret. */
export function getDesignsPublicBase(): string {
  return (process.env.R2_DESIGNS_PUBLIC_BASE || DEFAULT_PUBLIC_BASE).replace(/\/+$/, "");
}

/**
 * True iff `url` is one of OUR R2 designs-bucket assets (designs/ master OR web/ derivative). Used as
 * an SSRF allowlist before any server-side fetch of the URL: a bare `startsWith(base)` is bypassable
 * (`https://<base-host>.attacker.tld/x` passes a prefix test), so we require a `/` boundary AND assert
 * the parsed origin is https with the exact bucket host. Mirrors the guard in lib/tarot/image-gen.ts.
 */
export function isDesignsAsset(url: unknown): url is string {
  return isUnderBase(url, getDesignsPublicBase());
}

/** The public bases of our buckets: designs, and video when R2_VIDEO_PUBLIC_BASE is set (no trailing slash). The one
 *  list: isPublicBucketAsset here, and the video workbench's own-storage import (plan X3, internal route
 *  /api/internal/video/workbench/storage) both read it. */
export function publicBucketBases(): string[] {
  return [getDesignsPublicBase(), (process.env.R2_VIDEO_PUBLIC_BASE ?? "").replace(/\/+$/, "")].filter(Boolean);
}

/** True iff `url` is a public object of the designs bucket or the video bucket (R2_VIDEO_PUBLIC_BASE), same guard. */
export function isPublicBucketAsset(url: unknown): url is string {
  return publicBucketBases().some((base) => isUnderBase(url, base));
}

function isUnderBase(url: unknown, base: string): url is string {
  if (typeof url !== "string" || !base) return false;
  if (!url.startsWith(base + "/")) return false;
  try {
    const u = new URL(url);
    const b = new URL(base);
    return u.protocol === "https:" && u.host === b.host;
  } catch {
    return false;
  }
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  // video/mp4：使用者上傳影片素材（/api/video/upload-asset）。現有 image 生成路徑永不傳 video mime，故為純擴充。
  "video/mp4": "mp4",
};

export function extensionForMime(mime: string): string | null {
  return MIME_EXT[mime] ?? null;
}

/** designs/YYYY-MM/<uuid>.<ext> — stable, collision-free, listable by month. */
export function buildDesignKey(mime: string, now: Date = new Date()): string | null {
  const ext = extensionForMime(mime);
  if (!ext) return null;
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  // Imported randomUUID (not global crypto) — SG host runs Node 18 where the
  // crypto global is absent in the vitest/npm-test context (sg-deploy gate).
  return `designs/${yyyy}-${mm}/${randomUUID()}.${ext}`;
}

/**
 * web/YYYY-MM/<uuid>.webp — keys for storefront DISPLAY derivatives (WebP ≤150KB), deliberately
 * under a SEPARATE prefix from designs/. The designs/ masters (full-res originals for re-editing and
 * the high-res print files sent to Printful) are NEVER overwritten — these are disposable web copies
 * the wp-bridge sideloads into WordPress. Same bucket, distinct prefix, so "My Designs" (designs/)
 * stays clean.
 */
export function buildWebImageKey(now: Date = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `web/${yyyy}-${mm}/${randomUUID()}.webp`;
}

/**
 * web/<sha256>.webp -- a CONTENT-ADDRESSED display derivative: `sha256Hex` covers the source bytes and the encode settings
 * (wp-web-image normalizeForWp), so the same picture always gets the same URL. The bridge /post request_id is a hash of the
 * body sent (wordpress-core bridgePublishRequestId); a random name per publish made every second click a new body, so a
 * new post. Same bucket and prefix as buildWebImageKey; older web/YYYY-MM/<uuid>.webp objects are left as they are.
 */
export function buildContentWebImageKey(sha256Hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256Hex)) throw new Error("buildContentWebImageKey: sha256 hex expected");
  return `web/${sha256Hex}.webp`;
}

/** Parse a base64 data URL into mime + buffer. Returns null when malformed or unsupported. */
export function parseImageDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  try {
    return { mime: m[1], buffer: Buffer.from(m[2], "base64") };
  } catch {
    return null;
  }
}

// ── Bucket-generic object transport ─────────────────────────────────────────
// One implementation of PUT/GET/DELETE/LIST for every bucket. The designs helpers below delegate
// here; site-watch (lib/site-watch/storage.ts) uses a PRIVATE bucket through the same functions.

type R2Fail = { ok: false; error: string; status?: number };

function r2Credentials(): { apiToken: string; accountId: string } | null {
  const apiToken = process.env.R2_API_TOKEN;
  const accountId = process.env.R2_ACCOUNT_ID;
  return apiToken && accountId ? { apiToken, accountId } : null;
}

function bucketBase(accountId: string, bucket: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}`;
}

/**
 * A key the R2 API reaches only inside its own bucket. Keys keep their "/" separators in the request path, so a "." or
 * ".." segment would be resolved by URL parsing into ANOTHER bucket of the account (2026-11-01: a designs-bucket url
 * ending in ../../<private-bucket>/objects/<key> read the private site-watch bucket). Every get/put/delete checks this.
 */
export function isSafeObjectKey(objectKey: string): boolean {
  if (!objectKey || objectKey.length > 1024) return false;
  for (let i = 0; i < objectKey.length; i++) {
    const c = objectKey.charCodeAt(i);
    if (c < 32 || c === 92) return false; // control characters, backslash
  }
  return objectKey.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

/** Keys keep their "/" separators; everything else is percent-encoded once. null = unsafe key (isSafeObjectKey). */
function objectUrl(accountId: string, bucket: string, objectKey: string): string | null {
  if (!isSafeObjectKey(objectKey)) return null;
  return `${bucketBase(accountId, bucket)}/objects/${encodeURIComponent(objectKey).replace(/%2F/g, "/")}`;
}

export async function r2PutObject(
  bucket: string,
  objectKey: string,
  body: Buffer,
  contentType: string,
  opts: { timeoutMs?: number } = {},
): Promise<{ ok: true } | R2Fail> {
  const cred = r2Credentials();
  if (!cred) return { ok: false, error: "r2_not_configured" };
  const url = objectUrl(cred.accountId, bucket, objectKey);
  if (!url) return { ok: false, error: "r2_bad_key" };
  let res: Response;
  try {
    res = await fetch(url, {
      method: "PUT",
      headers: { Authorization: `Bearer ${cred.apiToken}`, "Content-Type": contentType },
      body: new Uint8Array(body),
      signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
    });
  } catch {
    return { ok: false, error: "r2_network_error" };
  }
  return res.ok ? { ok: true } : { ok: false, error: `r2_put_failed_${res.status}`, status: res.status };
}

export async function r2GetObject(
  bucket: string,
  objectKey: string,
  opts: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<{ ok: true; body: Buffer; contentType: string } | R2Fail> {
  const cred = r2Credentials();
  if (!cred) return { ok: false, error: "r2_not_configured" };
  const url = objectUrl(cred.accountId, bucket, objectKey);
  if (!url) return { ok: false, error: "r2_bad_key" };
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${cred.apiToken}` },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    });
  } catch {
    return { ok: false, error: "r2_network_error" };
  }
  if (!res.ok) return { ok: false, error: res.status === 404 ? "r2_not_found" : `r2_get_failed_${res.status}`, status: res.status };
  const contentType = res.headers.get("content-type") ?? "application/octet-stream";
  if (!opts.maxBytes) return { ok: true, body: Buffer.from(await res.arrayBuffer()), contentType };
  const body = await readCappedBody(res, opts.maxBytes);
  return "error" in body ? body : { ok: true, body, contentType };
}

/**
 * Capped read of a response body: the declared length is checked before any byte is read, then the stream is counted (a
 * missing or wrong Content-Length cannot make the process hold more than maxBytes). Shared by r2GetObject and r2-s3.ts getObject.
 */
export async function readCappedBody(res: Response, maxBytes: number): Promise<Buffer | R2Fail> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, error: "r2_object_too_large" };
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, error: "r2_object_too_large" };
      }
      chunks.push(Buffer.from(value));
    }
  } catch {
    return { ok: false, error: "r2_network_error" };
  }
  return Buffer.concat(chunks, total);
}

/** 404 = already gone = success (idempotent). */
export async function r2DeleteObject(
  bucket: string,
  objectKey: string,
  opts: { timeoutMs?: number } = {},
): Promise<{ ok: true } | R2Fail> {
  const cred = r2Credentials();
  if (!cred) return { ok: false, error: "r2_not_configured" };
  const url = objectUrl(cred.accountId, bucket, objectKey);
  if (!url) return { ok: false, error: "r2_bad_key" };
  let res: Response;
  try {
    res = await fetch(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${cred.apiToken}` },
      signal: opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
    });
  } catch {
    return { ok: false, error: "r2_network_error" };
  }
  if (!res.ok && res.status !== 404) return { ok: false, error: `r2_delete_failed_${res.status}`, status: res.status };
  return { ok: true };
}

export interface R2ListedObject {
  key: string;
  /** null when the API did not report it — callers must treat that as "age unknown", never "old". */
  lastModified: Date | null;
}

/** Every object under `prefix` (follows the cursor). `prefix` is the raw key prefix, encoded once here. */
export async function r2ListObjects(
  bucket: string,
  prefix: string,
  opts: { timeoutMs?: number } = {},
): Promise<{ ok: true; objects: R2ListedObject[] } | R2Fail> {
  const cred = r2Credentials();
  if (!cred) return { ok: false, error: "r2_not_configured" };
  const objects: R2ListedObject[] = [];
  let cursor: string | undefined;
  do {
    const u = new URL(`${bucketBase(cred.accountId, bucket)}/objects`);
    u.searchParams.set("per_page", "1000");
    u.searchParams.set("prefix", prefix);
    if (cursor) u.searchParams.set("cursor", cursor);
    let res: Response;
    try {
      res = await fetch(u.toString(), {
        headers: { Authorization: `Bearer ${cred.apiToken}` },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
      });
    } catch {
      return { ok: false, error: "r2_list_network_error" };
    }
    if (!res.ok) return { ok: false, error: `r2_list_failed_${res.status}`, status: res.status };
    const j = (await res.json()) as {
      result?: Array<{ key: string; last_modified?: string }>;
      result_info?: { cursor?: string; is_truncated?: boolean };
    };
    for (const o of j.result ?? []) {
      const t = o.last_modified ? new Date(o.last_modified) : null;
      objects.push({ key: o.key, lastModified: t && !Number.isNaN(t.getTime()) ? t : null });
    }
    cursor = j.result_info?.is_truncated ? j.result_info.cursor : undefined;
  } while (cursor);
  return { ok: true, objects };
}

const DESIGN_KEY_RE =
  /^(?:(designs|web)\/\d{4}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)|web\/[0-9a-f]{64}\.webp)$/;

/** True iff `url` is a public designs-bucket object under a key buildDesignKey / buildWebImageKey / buildContentWebImageKey mint (DESIGN_KEY_RE):
 *  what getDesignObjectByUrl will read. G2: an article handed in from outside may name only such pictures. */
export function isMintedDesignUrl(url: unknown): url is string {
  return isDesignsAsset(url) && DESIGN_KEY_RE.test(url.slice(getDesignsPublicBase().length + 1).split(/[?#]/)[0]);
}

/** Read one designs-bucket object named by its PUBLIC url, through the R2 API (no outbound fetch of a caller-given
 *  url: the url only names a key after isDesignsAsset proves it is ours). */
export async function getDesignObjectByUrl(
  url: unknown,
  maxBytes: number,
): Promise<{ ok: true; body: Buffer; contentType: string } | { ok: false; error: string }> {
  if (!isDesignsAsset(url)) return { ok: false, error: "not_a_designs_asset" };
  const config = getR2Config();
  if (!config) return { ok: false, error: "r2_not_configured" };
  // Only the key shapes buildDesignKey / buildWebImageKey mint: nothing else of the bucket is addressable this way.
  const objectKey = url.slice(config.publicBase.length + 1).split(/[?#]/)[0];
  if (!DESIGN_KEY_RE.test(objectKey)) return { ok: false, error: "not_a_designs_asset" };
  const r = await r2GetObject(config.bucket, objectKey, { maxBytes });
  return "error" in r ? { ok: false, error: r.error } : r;
}

/** Delete one object from the designs bucket. Returns ok:true on success or 404 (already gone). */
export async function deleteDesignObject(
  objectKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const config = getR2Config();
  if (!config) return { ok: false, error: "r2_not_configured" };
  const r = await r2DeleteObject(config.bucket, objectKey);
  return "error" in r ? { ok: false, error: r.error } : { ok: true };
}

/** A content-addressed key: its file name is the sha256 of its bytes (`.../<64 hex>.<ext>`, e.g. the video workbench's
 *  video/workbench/<org>/<sha>.mp4). Such an object is shared by every row with those bytes and its folder holds unrelated
 *  objects, so it is only ever deleted alone (card R2DEL). */
/** video/<name>/ folders that hold many unrelated objects (never one video's folder). */
export const SHARED_VIDEO_FOLDERS: readonly string[] = ["workbench", "subtitles"];

export function isContentAddressedKey(key: string): boolean {
  return /\/[0-9a-f]{64}\.[a-z0-9]+$/i.test(key);
}

/**
 * media_assets.object_key for a video is `video/<dir>/<format>.mp4` percent-encoded (videoObjectKey uses URL.pathname, so CJK
 * becomes %E9…). Anything that hands the key to R2 or video-service needs the raw form; null = not a video key.
 */
export function decodeVideoObjectKey(objectKey: string): string | null {
  if (!/^video\/.+\/[^/]+\.mp4$/.test(objectKey)) return null;
  try { return decodeURIComponent(objectKey); } catch { return null; }
}

/**
 * Delete all objects under the video/<dir>/ prefix in R2_VIDEO_BUCKET ("lobster-videos").
 * Uses LIST-then-delete rather than a hardcoded format list so it is immune to format drift
 * between r2.ts, reconcile.ts, and the EU video-service FORMATS SSOT.
 *
 * Videos are NOT in the designs bucket — using deleteDesignObject on a video was a no-op
 * (the object isn't there → 404 treated as success), leaving the file in lobster-videos so
 * the reconcile cron re-inserted the media_assets row every ~15 min.
 *
 * Idempotent — 404s and an empty list both return ok:true.
 */
export async function deleteVideoObjects(
  objectKey: string,
): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  const apiToken = process.env.R2_API_TOKEN;
  const accountId = process.env.R2_ACCOUNT_ID;
  if (!apiToken || !accountId) return { ok: false, error: "r2_not_configured" };

  // object_key for videos is `video/<dir>/<format>.mp4`.
  // videoObjectKey() derives the key via URL.pathname which percent-encodes CJK chars
  // (e.g. 龍蝦 → %E9%BE%8D%8D). Decode before building the LIST prefix so that
  // URLSearchParams.set() encodes the raw UTF-8 once — matching Cloudflare's raw key.
  // Double-encoding (%25E9…) would cause LIST to return 0 results and silently succeed
  // while leaving the files in the bucket (orphan → reconcile re-inserts every ~15 min).
  const decoded = decodeVideoObjectKey(objectKey);
  if (!decoded) return { ok: false, error: "invalid_video_object_key" };
  // Invariant (R2DEL): a folder is deleted only when it IS one video's folder: video/<one segment>/<format>.mp4 (the
  // video-service writes exactly that). A deeper or shared folder (video/workbench/<org>/..., video/subtitles/...) is a
  // library of unrelated objects, never "this video" -- whatever its file names look like.
  if (isContentAddressedKey(decoded)) return { ok: false, error: "content_addressed_key_not_a_folder" };
  const dir = /^video\/(.+)\/[^/]+\.mp4$/.exec(decoded)![1];
  if (dir.includes("/") || SHARED_VIDEO_FOLDERS.includes(dir)) return { ok: false, error: "not_a_single_video_folder" };

  const bucket = process.env.R2_VIDEO_BUCKET ?? "lobster-videos";
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}`;
  const headers = { Authorization: `Bearer ${apiToken}` };

  // 1) List all objects under video/<dir>/, its caption-less copies videoclean/<dir>/ and its caption-reburn versions
  //    videorev/<dir>/ (V4.8): one video = all three prefixes, so a delete never leaves a copy behind. Listing is authoritative,
  //    immune to format-name drift.
  const keys: string[] = [];
  for (const prefix of [`video/${dir}/`, `videoclean/${dir}/`, `videorev/${dir}/`]) {
  let cursor: string | undefined;
  do {
    const u = new URL(`${base}/objects`);
    u.searchParams.set("per_page", "100");
    u.searchParams.set("prefix", prefix);
    if (cursor) u.searchParams.set("cursor", cursor);
    let listRes: Response;
    try {
      listRes = await fetch(u.toString(), { headers, signal: AbortSignal.timeout(15_000) });
    } catch {
      return { ok: false, error: "r2_video_list_network_error" };
    }
    if (!listRes.ok) return { ok: false, error: `r2_video_list_failed_${listRes.status}` };
    const j = (await listRes.json()) as { result?: { key: string }[]; result_info?: { cursor?: string; is_truncated?: boolean } };
    for (const o of j.result ?? []) keys.push(o.key);
    cursor = j.result_info?.is_truncated ? j.result_info.cursor : undefined;
  } while (cursor);
  }

  // 2) Delete each object found (idempotent — 404 treated as success).
  let deleted = 0;
  for (const key of keys) {
    try {
      const res = await fetch(
        `${base}/objects/${encodeURIComponent(key).replace(/%2F/g, "/")}`,
        { method: "DELETE", headers },
      );
      if (!res.ok && res.status !== 404) {
        return { ok: false, error: `r2_video_delete_failed_${res.status}` };
      }
      deleted++;
    } catch {
      return { ok: false, error: "r2_video_network_error" };
    }
  }
  return { ok: true, deleted };
}

/**
 * Upload one object to the designs bucket. Returns the public URL on success.
 * Caller is responsible for size limits; this function only transports bytes.
 */
export async function putDesignObject(
  objectKey: string,
  body: Buffer,
  contentType: string,
): Promise<R2PutResult | R2PutError> {
  const config = getR2Config();
  if (!config) return { ok: false, error: "r2_not_configured" };
  const put = await r2PutObject(config.bucket, objectKey, body, contentType);
  if ("error" in put) return { ok: false, error: put.error };
  return {
    ok: true,
    objectKey,
    publicUrl: `${config.publicBase}/${objectKey}`,
    byteSize: body.byteLength,
    checksumSha256: sha256Hex(body),
  };
}
