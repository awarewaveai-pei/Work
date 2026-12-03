const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const root = __dirname,
  types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".wasm": "application/wasm",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".png": "image/png",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".cube": "text/plain; charset=utf-8",
    ".glb": "model/gltf-binary",
    ".bvh": "text/plain; charset=utf-8",
    ".otf": "font/otf",
    ".ttf": "font/ttf",
  };
// Served at /scripts/media-cache-sw.js while <dataDir>/media-cache-off exists (kill switch for shared/media-cache.js): no fetch handler,
// so nothing is intercepted; it deletes the copy database and unregisters. Same database name as scripts/media-cache-sw.js.
const RETIRED_MEDIA_WORKER = `"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  // "blocked" only means a connection is still open (the old worker closes it on versionchange): wait for the real end, so
  // the copies are gone before the worker unregisters. 10 s cap: unregistering is still right if the delete never ends.
  await new Promise((done) => { const r = indexedDB.deleteDatabase("vw-media-cache"); r.onsuccess = r.onerror = done; setTimeout(done, 10000); });
  await self.registration.unregister();
})()));
`;
function createServer({
  dataDir = require("./backend/env-compat.cjs").vwEnv(process.env, "DATA_DIR") || path.join(root, ".data"),
  env = process.env,
  fetchImpl = fetch,
  awareWaveDir = require("./backend/appearance.cjs").resolveSource(root, env),
  staticBuild,
} = {}) {
  // The 筆電 queue exists from start: in proxy mode an org's api is made only on its first request, the laptop's never.
  const laptopDir = path.join(dataDir, "laptop-video");
  require("./backend/laptop-video.cjs").configure(laptopDir);
  const createApi = (orgDir, orgId) => require("./backend/api.cjs").createApi({
    dataDir: orgDir,
    orgId,
    env,
    fetchImpl,
    appDir: awareWaveDir,
    laptopDir, // one 筆電 queue for the server, never one per org
  });
  // P6 L1 / D2+D4: behind nginx (VW_TRUST_PROXY_IDENTITY=1) every /api/vw, /media, /generated request carries the
  // X-VW-User-Id + X-VW-Org-Id that nginx auth_request set, and each org gets its own <dataDir>/orgs/<orgId>/.
  // Local mode (unset) keeps the single dataDir exactly as before. One createApi per org (own queue, state, ledger).
  const trustProxy = env.VW_TRUST_PROXY_IDENTITY === "1";
  const organization = trustProxy ? require(path.join(awareWaveDir, "public/editor-shared/video-organization.cjs")) : null;
  const savedTheme = require("./backend/appearance.cjs").savedTheme({ env, fetchImpl });
  const orgs = new Map();
  const local = trustProxy ? null : { dir: dataDir, api: createApi(dataDir) };
  const forOrg = (orgId) => {
    if (!orgs.has(orgId)) {
      const dir = path.join(dataDir, "orgs", orgId);
      orgs.set(orgId, { dir, api: createApi(dir, orgId) });
    }
    return orgs.get(orgId);
  };
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  // Usage still owed from before a restart is sent at startup, not on the org's next request (main-system.cjs outbox).
  if (trustProxy && fs.existsSync(path.join(dataDir, "orgs")))
    for (const org of fs.readdirSync(path.join(dataDir, "orgs")))
      if (uuid.test(org) && fs.existsSync(path.join(dataDir, "orgs", org, "usage-outbox.json"))) forOrg(org);
  const identity = (req) => {
    const user = req.headers["x-vw-user-id"], org = String(req.headers["x-vw-org-id"] || "").toLowerCase();
    if (!user || !uuid.test(org)) return null;
    // Invariant: only next-admin-signed identity is accepted; any container on the network can reach this port.
    if (!require("./backend/session-signature.cjs").verify(String(require("./backend/env-compat.cjs").vwEnv(env, "INTERNAL_TOKEN") || "").trim(), req.headers)) return null;
    // P6 L3: who acts and which billing account pays (permits, job createdBy) -- only nginx sets these headers.
    const billing = String(req.headers["x-vw-billing-org-id"] || "").toLowerCase();
    req.vwIdentity = { userId: String(user), orgId: org, ...(uuid.test(billing) ? { billingOrgId: billing } : {}), userKind: req.headers["x-vw-user-kind"], role: req.headers["x-vw-role"] };
    return forOrg(org);
  };
  const version = require("./package.json").version;
  // Browser media copy kill switch: a file named media-cache-off in the data directory (on the host volume), checked on each
  // request -- `touch` it to retire every browser's worker and copies, delete it to allow them again. No restart, no compose edit.
  const mediaCacheSwitch = path.join(dataDir, "media-cache-off"), mediaCacheOff = () => fs.existsSync(mediaCacheSwitch);
  // Edge-cacheable static files (backend/static-version.cjs). Only where the files cannot change while the server runs (the
  // container image); local start.cmd keeps no-store so an edited file is never pinned under an old ?v=.
  const staticVersion = require("./backend/static-version.cjs");
  const build = staticBuild !== undefined ? staticBuild : trustProxy ? staticVersion.buildId(root, awareWaveDir) : null;
  const server = http.createServer(async (req, res) => {
    let file;
    try {
      const pathname = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      );
      if (pathname === "/healthz" && (req.method === "GET" || req.method === "HEAD")) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(req.method === "HEAD" ? undefined : JSON.stringify({ ok: true, version }));
        return;
      }
      // Card P6.16: next-admin POSTs here after a theme save (lib/theme/notify-video.ts), so the next theme.css is new.
      // Bearer = VW_INTERNAL_TOKEN; unset or wrong = 401. nginx 404s /api/internal on the public door.
      if (pathname === "/api/internal/theme/invalidate") {
        const crypto = require("node:crypto"), digest = (v) => crypto.createHash("sha256").update(v).digest(),
          expected = String(require("./backend/env-compat.cjs").vwEnv(env, "INTERNAL_TOKEN") || "").trim(),
          given = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ""))?.[1] || "";
        const ok = req.method === "POST" && !!expected && !!given && crypto.timingSafeEqual(digest(given), digest(expected));
        if (ok) savedTheme.invalidate();
        res.writeHead(ok ? 204 : 401, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // Browser media copy kill switch (<dataDir>/media-cache-off exists): this url answers a worker that deletes every copy and
      // unregisters itself, and config.js tells pages not to register again. Browsers re-fetch the worker url on each
      // navigation (no-store), so every open tab retires on its next page load. Unset = the real worker.
      if (pathname === "/scripts/media-cache-sw.js" && mediaCacheOff()) {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Service-Worker-Allowed": "/" });
        res.end(req.method === "HEAD" ? undefined : RETIRED_MEDIA_WORKER);
        return;
      }
      // P6 L3: VW_CONFIG_MODE=http (container) serves config.js with mode "http"; the file itself stays the local default.
      if (pathname === "/config.js" && env.VW_CONFIG_MODE === "http") {
        const source = fs.readFileSync(path.join(root, "config.js"), "utf8");
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(source.replace(/mode:\s*"local"/, mediaCacheOff() ? 'mode: "http", mediaCache: false' : 'mode: "http"'));
        return;
      }
      // 筆電（免費）: the operator's laptop claims / reports / returns clips (backend/laptop-video.cjs; Bearer LAPTOP_VIDEO_SECRET,
      // unset = 404). Before any org: the queue is the server's, the laptop carries no user identity.
      if (pathname.startsWith("/api/laptop-video/") && (await require("./backend/laptop-video.cjs").handle(req, res, env))) return;
      if (pathname.startsWith("/reference/")) {
        // Unsigned, non-staff and non-whitelisted names are all the same 404 (existence is not revealed).
        if (trustProxy) identity(req);
        const reference = require("./backend/reference.cjs"),
          found = (req.method === "GET" || req.method === "HEAD") && reference.allowed(env, req) && reference.file(env, pathname.slice("/reference/".length));
        if (!found) throw Error();
        const body = fs.readFileSync(found);
        res.writeHead(200, { "Content-Type": types[path.extname(found)] || "application/octet-stream", "Content-Length": body.length, "Cache-Control": "private", "X-Content-Type-Options": "nosniff" });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      if (pathname.startsWith("/library/")) {
        // Card ED.6: the built-in audio library, one folder for every org (backend/library.cjs). Behind the proxy any signed
        // identity reads it; unsigned, other methods and non-whitelisted or missing names are the same 404.
        const found = (req.method === "GET" || req.method === "HEAD") && (!trustProxy || identity(req)) && require("./backend/library.cjs").fromUrl(env, pathname);
        if (!found) throw Error();
        const body = fs.readFileSync(found);
        res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": body.length, "Cache-Control": "private", "X-Content-Type-Options": "nosniff" });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      let tenant = local;
      if (trustProxy && /^\/(api\/vw|media|generated)\//.test(pathname)) {
        tenant = identity(req);
        if (!tenant) {
          res.writeHead(401, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          res.end(JSON.stringify({ error: { message: "需要登入" } }));
          return;
        }
        if (pathname !== "/api/vw/identity") {
          const pin = String(req.headers[organization.HEADER_NAME] || "").trim().toLowerCase();
          const selected = organization.readOrganizationCookie(req.headers.cookie);
          // Old documents must fail closed after selection, including direct uploads that bypass the state queue.
          if ((selected !== null && !pin) || (pin && pin !== req.vwIdentity.orgId)) {
            res.writeHead(403, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
            res.end(JSON.stringify({ error: { code: "org_context_changed", message: "客戶已切換，請重新載入此頁。" } }));
            return;
          }
        }
      }
      if (tenant && (await tenant.api(req, res))) return;
      const dataDir = tenant ? tenant.dir : null;
      if (
        pathname === "/awarewave/theme.css" ||
        pathname === "/awarewave/forms.css"
      ) {
        const content = require("./backend/appearance.cjs").appearance(pathname, awareWaveDir) +
          (pathname === "/awarewave/theme.css" ? "\n" + (await savedTheme({ fresh: new URL(req.url, "http://localhost").searchParams.has("fresh") })) : "");
        res.writeHead(200, {
          "Content-Type": "text/css; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(content);
        return;
      }
      // Card R2: shared definitions the pages need from the main system (public/editor-shared/, shipped by
      // awarewave-files.txt): the intro styles' previews and the transitions module. Under /awarewave/ because the public
      // proxy sends that prefix to this server (nginx/default.conf), so they come from this image, versioned with it.
      // Fixed names only, nothing else there.
      if (/^\/awarewave\/editor-shared\/(intro-styles\/[a-z0-9-]{1,60}\.jpg|transitions\.js)$/.test(pathname)) {
        const shared = path.join(awareWaveDir, "public", pathname.slice("/awarewave/".length));
        if (!fs.existsSync(shared)) throw Error();
        const body = fs.readFileSync(shared), script = pathname.endsWith(".js"),
          // a script is versioned like every page script (static-version.cjs hashes it into the build id)
          policy = script ? staticVersion.cachePolicy(pathname, new URL(req.url, "http://localhost").search, build, shared) : "preview";
        if (policy === "stale") throw Error();
        res.writeHead(200, { "Content-Type": script ? "text/javascript; charset=utf-8" : "image/jpeg", "Cache-Control": policy === "immutable" ? "public, max-age=31536000, immutable" : script ? "no-store" : "public, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Length": body.length });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      if (
        /^\/generated\/[a-f0-9-]+\.(png|jpg|webp|gif|mp3|wav|m4a|mp4|webm|mov|cube)$/.test(
          pathname,
        ) ||
        // R26: an AI video's thumbnail, made beside it by this org's api (backend/media-store.cjs generatedThumb).
        /^\/generated\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.thumb\.jpg$/.test(pathname)
      )
        file = path.join(dataDir, pathname.slice(1));
      else if (pathname.startsWith("/media/")) {
        // backend/media-store.cjs layout only; other names and "/.." segments are 404.
        if (
          !/^\/media\/[a-f0-9]{64}\/(original\.(mp3|wav|m4a|mp4|webm|mov|glb|bvh)|(proxy|preview720)\.(mp4|webm)|thumb\.jpg|waveform\.json|probe\.json)$/.test(
            pathname,
          )
        )
          throw Error();
        file = path.join(dataDir, pathname.slice(1));
      } else
        file = path.resolve(
          root,
          "." +
            decodeURIComponent(new URL(req.url, "http://localhost").pathname),
        );
      const boundary = pathname.startsWith("/generated/")
        ? path.resolve(dataDir, "generated")
        : pathname.startsWith("/media/")
          ? path.resolve(dataDir, "media")
          : root;
      file = path.resolve(file);
      if (!file.startsWith(boundary + path.sep) && file !== root) throw Error();
      if (file === root) file = path.join(root, "index.html");
      if (
        /[\\/](node_modules|\.data|backend|runtime)([\\/]|$)/i.test(file) &&
        !pathname.startsWith("/generated/") &&
        !pathname.startsWith("/media/")
      )
        throw Error();
      const stat = fs.statSync(file);
      if (!stat.isFile()) throw Error();
      const policy = boundary === root ? staticVersion.cachePolicy(pathname, new URL(req.url, "http://localhost").search, build, file) : "no-store";
      if (policy === "stale") {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end("Not found");
        return;
      }
      if (build && boundary === root && /\.html$/i.test(file)) {
        const body = Buffer.from(staticVersion.versionHtml(fs.readFileSync(file, "utf8"), build));
        res.writeHead(200, { "Content-Type": types[".html"], "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "Content-Length": body.length });
        res.end(req.method === "HEAD" ? undefined : body);
        return;
      }
      const size = stat.size;
      const send = (start, end) => {
        if (req.method === "HEAD" || !size) {
          res.end();
          return;
        }
        const stream = fs.createReadStream(file, { start, end });
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        stream.pipe(res);
      };
      const headers = {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": policy === "immutable" ? "public, max-age=31536000, immutable" : "no-store",
        "Accept-Ranges": "bytes",
        "Content-Length": size,
      };
      // The media copy worker lives under /scripts/ (the public prefix nginx forwards) but controls every page.
      if (file === path.join(root, "scripts", "media-cache-sw.js")) headers["Service-Worker-Allowed"] = "/";
      // EffectCraft Web (scripts/vendor-effectcraft.cjs): cross-origin isolated on its own path only,
      // so the rest of the workbench keeps loading cross-origin resources without CORP headers. Decided on the
      // resolved file, not the URL: an encoded /engines/effectcraft/%2e%2e/ path must not reach other files.
      if (file.startsWith(path.join(root, "engines", "effectcraft") + path.sep))
        Object.assign(headers, {
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Embedder-Policy": "require-corp",
          "Cross-Origin-Resource-Policy": "same-origin",
        });
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        let start = 0,
          end = size - 1;
        if (match) {
          start = match[1]
            ? Number(match[1])
            : Math.max(0, size - Number(match[2]));
          end =
            match[1] && match[2]
              ? Math.min(Number(match[2]), size - 1)
              : size - 1;
        }
        if (
          !match ||
          (!match[1] && (!match[2] || Number(match[2]) === 0)) ||
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start < 0 ||
          start > end ||
          start >= size
        ) {
          res.writeHead(416, {
            ...headers,
            "Content-Range": `bytes */${size}`,
            "Content-Length": 0,
          });
          res.end();
          return;
        }
        res.writeHead(206, {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": end - start + 1,
        });
        send(start, end);
      } else {
        res.writeHead(200, headers);
        send(0, size - 1);
      }
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(error.code === "ERR_INVALID_URL" ? 400 : 404);
      res.end("Not found");
    }
  });
  return server;
}
if (require.main === module) {
  // Local default 127.0.0.1; the container sets VW_HOST=0.0.0.0 (no host port is published, only lobster-net).
  const host = process.env.VW_HOST || "127.0.0.1", port = process.env.PORT || 4178;
  createServer().listen(port, host, () =>
    console.log("AwareWave 影片工作台: http://" + host + ":" + port),
  );
}
module.exports = { createServer };
