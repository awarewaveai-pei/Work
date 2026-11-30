// Original Image Probe 0.1.2, extended with the AW-WP-05 draft-only workflow.

import express from "express";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { fetchImage } from "./download.mjs";
import { createTestPost, TestPostInput, configuredSites } from "./test-post.mjs";
import { getSites, getBrief, getArticleHistory, getJobStatus, getDailyReport } from "./site-tools.mjs";
import { submitArticle, SubmitArticleInput } from "./submit-article.mjs";
import sharp from "sharp";
import { getBannerJob, submitBannerResult, GetBannerJobInput, SubmitBannerResultInput } from "./banner-job.mjs";
const VERSION = "0.4.0";

const PORT = Number(process.env.PORT || 8787);
const SECRET = process.env.PROBE_SECRET || "";          // URL path secret: /mcp/<SECRET>
const INBOX = process.env.PROBE_INBOX || "/data/inbox";

if (!/^[a-f0-9]{32,}$/.test(SECRET)) {
  console.error("PROBE_SECRET must be at least 32 hex chars (openssl rand -hex 24)");
  process.exit(1);
}

const MAGIC = [
  { type: "image/png", ext: "png", test: (b) => b.length > 8 && b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG" },
  { type: "image/jpeg", ext: "jpg", test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/webp", ext: "webp", test: (b) => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
  { type: "image/gif", ext: "gif", test: (b) => b.length > 6 && b.toString("ascii", 0, 3) === "GIF" },
];

async function log(entry) {
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n";
  process.stdout.write(line);
  await appendFile(path.join(INBOX, "probe.log"), line).catch(() => {});
}

// Never log or return the download URL itself; only its host.
function describe(arg) {
  if (arg === null || arg === undefined) return { kind: String(arg) };
  if (typeof arg === "string") return { kind: "string", length: arg.length, prefix: arg.slice(0, 24) };
  if (typeof arg === "object") {
    const out = { kind: "object", keys: Object.keys(arg) };
    if (typeof arg.download_url === "string") {
      try { out.download_host = new URL(arg.download_url).host; } catch { out.download_host = "unparseable"; }
    }
    for (const k of ["file_id", "mime_type", "file_name"]) if (typeof arg[k] === "string") out[k] = arg[k];
    return out;
  }
  return { kind: typeof arg };
}

// OpenAI file object contract: all four properties declared, only download_url + file_id required.
const FileObject = z.object({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});

function buildServer() {
  const server = new McpServer({ name: "aw-image-probe", version: VERSION });
  const readTool = (name, description, inputSchema, run) => server.registerTool(name, {
    description, inputSchema, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async args => {
    try {
      const result = await run(args);
      return { isError: !result.ok, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch (e) {
      const error = /^[a-z][a-z0-9_]{1,100}$/.test(e.message || '') ? e.message : 'read_unavailable';
      const result = { ok: false, error };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
  });
  readTool('get_sites', 'List the sites that take hand-ins (submit_article): site_id, name, url, connected social channels, articles per day, and the picture rules. Returns no passwords or keys. Call first, then get_brief for each site before writing.', {}, () => getSites());
  readTool('get_brief', 'Call BEFORE writing for a site from get_sites. Returns its writing brief: language, country, tone, article type, readability, point of view, brand voice, marketing brief, audience, must-carry paragraphs, forbidden terms, image style; connected channels with their length limits (write social text only for these); titles and keywords of the last 90 days (do not repeat them); open topics of this month (write these first); how many articles the site can still take today (remaining = 0: do not submit); and the submission format (meta block, IMAGE_PLACEHOLDER_N, body 3:2, cover 16:9 without text, square 1:1 optional).', {
    site_id: TestPostInput.shape.site_id,
  }, getBrief);
  readTool('get_daily_report', "Call AFTER the day's submit_article calls are done, then report the result to the operator. For every site that takes hand-ins it returns one day (date YYYY-MM-DD; omit = each site's today): articles allowed, handed in by GPT today and still remaining (web-form hand-ins are listed but not counted); each article's title, state (queued, making, reviewed = waiting for the operator to press 發布, published, failed), the failure reason, the WordPress draft edit URL, and the checks that did not pass in one line. Read only.", {
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }, getDailyReport);
  readTool('get_article_history', 'Read recent published posts and up to the latest 30 drafts from ONE authorized site to check recent topic duplication. This is a bounded recent history, not a complete archive.', {
    site_id: TestPostInput.shape.site_id, limit: z.number().int().min(1).max(50).default(20),
  }, getArticleHistory);
  readTool('get_job_status', 'Look up a submission using BOTH site_id and request_id. Returns persisted processing result and known post/media IDs; for submit_article also the current topic status in Aware Wave. No writes or retries are performed.', {
    site_id: TestPostInput.shape.site_id, request_id: TestPostInput.shape.request_id,
  }, getJobStatus);
  server.registerTool("create_test_post", {
    title: "Create WordPress test draft with 4-10 images",
    description: "AW-WP-05/06. Creates a DRAFT ONLY on ONE authorized WordPress site from get_sites. Pass 4-10 native ChatGPT image FILES in images (not paths or descriptions). First = 4:3 featured cover; remaining 3-9 = 3:2 inline images after the HTML body, using blocks compatible with that site. Centre-crops other ratios; compresses every image to WebP under 200 KB. Reuse BOTH site_id and request_id on retries; never change them after an uncertain result. Preview requires WordPress login. No AI generation API is called.",
    inputSchema: TestPostInput.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: { "openai/fileParams": ["images"] },
  }, async (args) => {
    try {
      const result = await createTestPost(args);
      await log({ result: "test_post", request_id: args.request_id, ok: result.ok, post_id: result.post_id, error: result.error });
      return { isError: !result.ok, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch {
      const result = { ok: false, error: "test_post_unavailable", request_id: args.request_id };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
  });

  server.registerTool("submit_article", {
    title: "Hand in one finished article with its images",
    description: "Hands ONE finished article for ONE site from get_sites to Aware Wave, which makes the article and social posts from it. Pass native ChatGPT image FILES (not paths or descriptions): body_images = 3-4 in IMAGE_PLACEHOLDER order, cover_image = one 16:9 background with no text, square_image = optional 1:1. Images keep their ratio and are compressed to WebP. Returns topic_id and topic_status. Reuse BOTH site_id and request_id on retries; never change them after an uncertain result. No AI generation API is called.",
    inputSchema: SubmitArticleInput.shape,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: { "openai/fileParams": ["body_images", "cover_image", "square_image"] },
  }, async (args) => {
    try {
      const result = await submitArticle(args);
      await log({ result: "submit_article", request_id: args.request_id, ok: result.ok, topic_id: result.topic_id, error: result.error });
      return { isError: !result.ok, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch {
      const result = { ok: false, error: "submit_article_unavailable", request_id: args.request_id };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
  });

  // Banner 「GPT 訂閱」 (banner-job.mjs): the operator says a code BN-XXXXX in this chat.
  server.registerTool("get_banner_job", {
    title: "Read a banner job step",
    description: "The operator said 「做 banner」 (or 「做 banner 工作 BN-XXXXX」). Call without a code to take the newest banner job, or with the code. Returns the next step: kind 'text' (write the JSON the instructions ask for) or kind 'images' (draw `count` pictures with YOUR OWN image generation, one per prompt in order, each at its aspect ratio, NO text on them; the attached reference images: the first is the product photo to place, the rest style references). After each step call submit_banner_result, then call get_banner_job again with the same code; stop when it says done. Waits up to 50 s for the banner page to add the next step. No AI generation API is called.",
    inputSchema: GetBannerJobInput,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async (args) => {
    try {
      const result = await getBannerJob(args);
      const pics = [];
      for (const url of (result.refs || []).slice(0, 4)) {
        try {
          const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
          if (!res.ok) continue;
          const jpg = await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
          pics.push({ type: "image", data: jpg.toString("base64"), mimeType: "image/jpeg" });
        } catch { /* a reference that cannot be read is left out; the instructions still name it by URL */ }
      }
      await log({ result: "get_banner_job", code: args.code, ok: result.ok, kind: result.kind, done: result.done });
      return { isError: !result.ok, content: [{ type: "text", text: result.instructions || JSON.stringify(result) }, ...pics], structuredContent: result };
    } catch {
      const result = { ok: false, error: "banner_job_unavailable" };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
  });
  server.registerTool("submit_banner_result", {
    title: "Hand back one banner job step",
    description: "Hands back ONE step of a banner job (code + step from get_banner_job). Text step: text = your whole JSON answer. Picture step: images = the picture FILES from this conversation, exactly `count` of them, in prompt order (files, never paths or links). Then call get_banner_job again with the same code. No AI generation API is called.",
    inputSchema: SubmitBannerResultInput,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    _meta: { "openai/fileParams": ["images"] },
  }, async (args) => {
    try {
      const result = await submitBannerResult(args);
      await log({ result: "submit_banner_result", code: args.code, step: args.step, ok: result.ok, error: result.error });
      return { isError: !result.ok, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    } catch {
      const result = { ok: false, error: "submit_banner_result_unavailable" };
      return { isError: true, content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    }
  });

  server.registerTool(
    "receive_image",
    {
      title: "Receive image (test)",
      description:
        "TEST ONLY. Pass an image that is in this conversation (an image you generated, or one the user attached) " +
        "as the `image` argument: pass the file itself, not a /mnt/data path, sandbox: link or text description. " +
        "The server downloads it, stores it, and returns its size, type and SHA-256. Nothing is published anywhere.",
      inputSchema: {
        image: FileObject.describe("The image file from this conversation."),
        note: z.string().optional().describe("Optional label, e.g. 'cover test 1'."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { "openai/fileParams": ["image"] },
    },
    async ({ image, note }) => {
      const received = describe(image);
      const id = randomUUID();
      try {
        if (!image || typeof image !== "object" || typeof image.download_url !== "string") {
          await log({ id, result: "no_download_url", note, received });
          return {
            isError: true,
            content: [{ type: "text", text: `FAIL: no download_url received. What arrived: ${JSON.stringify(received)}` }],
          };
        }
        const t0 = Date.now();
        const { bytes, contentType } = await fetchImage(image.download_url);
        const kind = MAGIC.find((m) => m.test(bytes));
        if (!kind) throw new Error(`not an image (content-type "${contentType}", ${bytes.length} bytes)`);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        const file = path.join(INBOX, `${new Date().toISOString().slice(0, 10)}_${sha256.slice(0, 16)}.${kind.ext}`);
        await writeFile(file, bytes, { flag: "w" });
        const result = { id, result: "ok", note, received, bytes: bytes.length, type: kind.type, sha256, saved_as: path.basename(file), download_ms: Date.now() - t0 };
        await log(result);
        return {
          content: [{ type: "text", text: `OK: received ${bytes.length} bytes, ${kind.type}, sha256 ${sha256}, saved as ${path.basename(file)}.` }],
          structuredContent: { ok: true, bytes: bytes.length, type: kind.type, sha256, saved_as: path.basename(file) },
        };
      } catch (err) {
        await log({ id, result: "error", note, received, error: String(err?.message || err) });
        return { isError: true, content: [{ type: "text", text: `FAIL: ${err?.message || err}` }] };
      }
    },
  );
  // Batch variant: one top-level field holding an array of file objects (allowed by the contract), max 8.
  server.registerTool(
    "receive_images",
    {
      title: "Receive up to 8 images (test)",
      description:
        "TEST ONLY. Pass up to eight images from this conversation (images you generated, or ones the user attached) " +
        "in the `images` array, in order (first = cover). Pass the files themselves, not /mnt/data paths, sandbox: links " +
        "or descriptions. The server downloads and stores each one and returns size, type and SHA-256 per image.",
      inputSchema: {
        images: z.array(FileObject).min(1).max(8).describe("Image files from this conversation, in order."),
        note: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { "openai/fileParams": ["images"] },
    },
    async ({ images, note }) => {
      const batch = randomUUID();
      const lines = [];
      const results = [];
      for (const [i, image] of images.entries()) {
        const slot = `#${i + 1}`;
        const received = describe(image);
        try {
          const t0 = Date.now();
          const { bytes, contentType } = await fetchImage(image.download_url);
          const kind = MAGIC.find((m) => m.test(bytes));
          if (!kind) throw new Error(`not an image (content-type "${contentType}", ${bytes.length} bytes)`);
          const sha256 = createHash("sha256").update(bytes).digest("hex");
          const name = `${new Date().toISOString().slice(0, 10)}_img${i + 1}_${sha256.slice(0, 16)}.${kind.ext}`;
          await writeFile(path.join(INBOX, name), bytes);
          const r = { slot, ok: true, bytes: bytes.length, type: kind.type, sha256, saved_as: name, download_ms: Date.now() - t0 };
          results.push(r);
          lines.push(`${slot}: OK ${bytes.length} bytes ${kind.type} sha256 ${sha256}`);
          await log({ batch, note, received, ...r });
        } catch (err) {
          const r = { slot, ok: false, error: String(err?.message || err) };
          results.push(r);
          lines.push(`${slot}: FAIL ${r.error}`);
          await log({ batch, note, received, ...r });
        }
      }
      const okCount = results.filter((r) => r.ok).length;
      return {
        isError: okCount === 0,
        content: [{ type: "text", text: `${okCount}/${results.length} received.\n` + lines.join("\n") }],
        structuredContent: { received: okCount, attempted: results.length, results },
      };
    },
  );
  // Text-only write probe: tells apart "background can't call our tools at all" from "background can't send files".
  server.registerTool(
    "log_note",
    {
      title: "Log a text note (test)",
      description: "TEST ONLY. Writes a short text note to the server log and returns the server time. No files.",
      inputSchema: {
        note: z.string().min(1).max(500).describe("Short note, e.g. which test run is calling."),
        context: z.enum(["foreground_chat", "scheduled_task", "other"]).describe("Where this call is being made from."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ note, context }) => {
      const id = randomUUID();
      await log({ id, result: "note", context, note });
      return { content: [{ type: "text", text: `OK: note logged at ${new Date().toISOString()} (id ${id}).` }], structuredContent: { ok: true, id } };
    },
  );
  return server;
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({ ok: true, version: VERSION }));

// Stateless Streamable HTTP: a fresh server + transport per request.
app.all(`/mcp/${SECRET}`, async (req, res) => {
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").end();
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "internal error" }, id: null });
  }
});
app.use((_req, res) => res.status(404).end());

await mkdir(INBOX, { recursive: true });
configuredSites(); // refuse corrupt site configuration before accepting requests
const listener = app.listen(PORT, "0.0.0.0", () => console.log(`aw-image-probe listening on :${listener.address().port}`));
