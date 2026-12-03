// Builds the laptop free image bake-off page (2026-12-03): same 3 prompts x 3 modes x 4 models, from runs.json.
// Source images are shrunk once into img/<tag>.webp (committed); the page embeds them, so it works sandboxed.
//   node agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs
// then: node scripts/sync-model-bakeoff-pages.mjs (copies the page into next-admin content/).
//   --check  write nothing; exit 1 when the committed page differs from runs.json + img/ (run by bakeoff-pages.test.ts)
// A source image (laptop D:\AI\output, absent elsewhere) newer than its webp re-shrinks it; without the source the webp is used.
const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");
const OUT = __dirname;
const PAGE = path.join(OUT, "local-image-bakeoff.html");
const CHECK = process.argv.includes("--check");
const req = createRequire(path.resolve(OUT, "../../../../lobster-factory/infra/hetzner-phase1-core/apps/next-admin/package.json"));
const data = JSON.parse(fs.readFileSync(path.join(OUT, "runs.json"), "utf8"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function img(key, src, width = 720) {
  const file = path.join(OUT, "img", `${key}.webp`);
  const has = fs.existsSync(file);
  const fresh = src && fs.existsSync(src) && (!has || fs.statSync(src).mtimeMs > fs.statSync(file).mtimeMs);
  if (fresh) {
    if (CHECK) throw new Error(`stale: img/${key}.webp is older than ${src} -- run the build`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, await req("sharp")(src).resize({ width, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer());
  } else if (!has) throw new Error(`missing img/${key}.webp and its source ${src}`);
  return "data:image/webp;base64," + fs.readFileSync(file).toString("base64");
}

const MARK = { good: ["通過", "ok"], warn: ["有缺點", "warn"], bad: ["出錯", "bad"] };
const secs = (s) => `${Math.round(s)} 秒`;
// The exact text Codex received: same lines and order as ask() in D:\AI\bench\U1\codex.mjs.
const S = data.sent;
const codexAsk = (text, hasRef) => [...S.codexHead, (hasRef ? S.codexRefLine + "\n" : "") + S.codexTail[0], ...S.codexTail.slice(1), text].join("\n");

(async () => {
  const scenes = data.scenes;
  let modes = "";
  for (const [mk, m] of Object.entries(data.modes)) {
    const given = m.given ? data.given[m.given] : null;
    const givenHtml = given
      ? `<figure class="given"><img src="${await img(m.given, given.src, 520)}" alt="${esc(given.label)}"><figcaption><b>每個模型拿到的同一張圖</b><span>${esc(given.label)}</span>${given.prompt ? `<span>畫這張圖的完整 prompt：</span><pre>${esc(given.prompt)}</pre>` : ""}</figcaption></figure>`
      : `<div class="given none"><b>不給圖</b><span>只有文字提示。</span></div>`;
    let rows = "";
    for (const mo of m.models) {
      const md = data.models[mo];
      let cells = "";
      for (const sc of scenes) {
        const r = data.runs.find((x) => x.mode === mk && x.model === mo && x.scene === sc.key);
        if (!r) { cells += `<figure class="cell"><div class="miss">沒有跑</div></figure>`; continue; }
        const [lab, cls] = MARK[r.mark] ?? MARK.good;
        cells += `<figure class="cell ${cls}"><img src="${await img(r.tag, r.src)}" alt="${esc(md.label)}：${esc(m.label)}，${esc(sc.label)}" loading="lazy">
<figcaption><span class="sc">${esc(sc.label)}</span><span class="t">${secs(r.seconds)}${r.first ? "（含載入模型）" : ""}</span><span class="mk ${cls}">${lab}</span>${r.note ? `<span class="nt">${esc(r.note)}</span>` : ""}</figcaption></figure>`;
      }
      const v = m.verdict[mo];
      rows += `<div class="mrow"><div class="mhead"><b>${esc(md.label)}</b><span>${esc(md.where)}</span>${v ? `<p>${esc(v)}</p>` : ""}</div><div class="cells">${cells}</div></div>`;
    }
    modes += `<section id="${mk}"><h2>${esc(m.label)}</h2><p class="about">${esc(m.about)}</p>
<div class="pick"><span>${esc(data.pickLabel)}</span>${esc(m.pick)}</div>
<div class="givenrow">${givenHtml}<div class="added"><b>三種模式只差這一句</b>${m.add ? `<code>${esc(m.add.trim())}</code><span>接在每句場景提示的最後。</span>` : "<span>文字生圖不加句子。</span>"}</div></div>
${rows}
<div class="full"><h3>完整 prompt（逐字，實際送出的內容）</h3><p>${esc(S.local)}<br>${esc(S.codex)}</p>
${scenes.map((sc) => { const t = sc.text + m.add; return `<div class="fp"><b>${esc(sc.label)}</b><span>本機模型</span><pre>${esc(t)}</pre>${m.models.includes("codex") ? `<span>Codex</span><pre>${esc(codexAsk(t, !!m.given))}</pre>` : ""}</div>`; }).join("")}</div></section>`;
  }

  const avg = (mk, mo) => {
    const rs = data.runs.filter((r) => r.mode === mk && r.model === mo && !r.first);
    const all = data.runs.filter((r) => r.mode === mk && r.model === mo);
    const use = rs.length ? rs : all;
    return use.length ? secs(use.reduce((a, r) => a + r.seconds, 0) / use.length) : "—";
  };
  const table = Object.entries(data.models).map(([mo, md]) => `<tr><td class="mn"><b>${esc(md.label)}</b></td><td data-l="在哪裡跑">${esc(md.where)}</td>${Object.keys(data.modes).map((mk) => `<td data-l="${esc(data.modes[mk].label)}">${data.modes[mk].models.includes(mo) ? avg(mk, mo) : "不適用"}</td>`).join("")}<td data-l="檔案大小">${esc(md.size)}</td><td data-l="授權">${esc(md.license)}</td><td data-l="備註">${esc(md.note)}</td></tr>`).join("");

  const cover = Object.entries(data.models).map(([mo, md]) => `<tr><td class="mn"><b>${esc(md.label)}</b></td>${Object.values(data.modes).map((m) => `<td data-l="${esc(m.label)}">${m.models.includes(mo) ? "✓ 有測" : "✗ 不做"}</td>`).join("")}<td data-l="原因">${esc(md.skip ?? "三種都能做。")}</td></tr>`).join("");

  let earlier = "";
  for (const e of data.earlier) earlier += `<figure class="cell bad"><img src="${await img(e.key, e.src)}" alt="${esc(e.caption)}" loading="lazy"><figcaption><span class="mk bad">出錯</span><span class="nt">${esc(e.caption)}</span></figcaption></figure>`;

  const prompts = scenes.map((s) => `<li><b>${esc(s.label)}</b><code>${esc(s.text)}</code></li>`).join("");
  const nav = Object.entries(data.modes).map(([k, m]) => `<a href="#${k}">${esc(m.label)}</a>`).join("") + `<a href="#table">總表</a><a href="#earlier">之前的錯誤</a><a href="#prompts">場景原句</a>`;

  const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>筆電免費生圖實測</title>
<style>
:root{--bg:#f6f5f1;--card:#fff;--ink:#1d1d1b;--mute:#5f5e5a;--line:#dcdad2;--accent:#0f6e56;--soft:#e9f3ee;--warn:#8a4b12;--warnbg:#faeeda;--bad:#a32d2d;--badbg:#fbe7e7}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#171716;--card:#222220;--ink:#eceae4;--mute:#a9a7a0;--line:#3a3a37;--accent:#5dcaa5;--soft:#1c2b26;--warn:#f0c27a;--warnbg:#3a2a12;--bad:#f09a9a;--badbg:#3a1c1c}}
:root[data-theme="dark"]{--bg:#171716;--card:#222220;--ink:#eceae4;--mute:#a9a7a0;--line:#3a3a37;--accent:#5dcaa5;--soft:#1c2b26;--warn:#f0c27a;--warnbg:#3a2a12;--bad:#f09a9a;--badbg:#3a1c1c}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 system-ui,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}
main{max-width:1240px;margin:0 auto;padding:28px 16px 64px}
h1{font-size:26px;margin:0 0 6px}h2{font-size:22px;margin:48px 0 6px;padding-top:20px;border-top:1px solid var(--line)}
.lead{color:var(--mute);margin:0 0 16px;max-width:74ch}
nav.jump{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px}nav.jump a{font-size:14px;padding:4px 12px;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none;background:var(--card)}
.how{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 18px}.how ul{margin:6px 0 0;padding-left:20px}.how li{margin:2px 0}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin:16px 0}
.sum div{background:var(--soft);border-radius:12px;padding:12px 16px}.sum b{display:block;font-size:15px;color:var(--accent)}.sum span{font-size:15px}
.about{color:var(--mute);margin:0 0 10px;max-width:80ch}
.pick{background:var(--soft);border-radius:10px;padding:8px 14px;margin:0 0 14px;max-width:90ch}.pick span{font-weight:700;color:var(--accent);margin-right:10px}
.givenrow{display:grid;grid-template-columns:minmax(0,280px) minmax(0,1fr);gap:14px;align-items:start;margin:0 0 16px}
.given{margin:0;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}.given img{display:block;width:100%;height:auto}
.given figcaption,.given.none{padding:8px 12px;display:flex;flex-direction:column;gap:2px}.given span,.added span{font-size:13px;color:var(--mute)}
.given.none{border:1px dashed var(--line);border-radius:12px}
.added{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:4px}
table.cv td:last-child{white-space:normal}.tw+.sum{margin-top:14px}
.full{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin-top:14px}.full h3{margin:0 0 4px;font-size:16px}.full p{margin:0 0 10px;font-size:13px;color:var(--mute)}
.fp{display:flex;flex-direction:column;gap:4px;margin-bottom:12px}.fp span{font-size:13px;color:var(--mute)}
code,pre{font:13px/1.5 ui-monospace,Consolas,monospace;margin:0;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:6px 8px;display:block;white-space:pre-wrap;word-break:break-word}
.mrow{display:grid;grid-template-columns:200px minmax(0,1fr);gap:14px;padding:14px 0;border-top:1px solid var(--line)}
.mhead b{font-size:17px;display:block}.mhead span{font-size:13px;color:var(--mute)}.mhead p{font-size:14px;margin:6px 0 0}
.cells{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.cell{margin:0;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}.cell img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}
.cell.warn{border-color:var(--warn)}.cell.bad{border-color:var(--bad);border-width:2px}
.cell figcaption{padding:6px 10px 8px;display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;font-size:13px}
.cell .sc{font-weight:700}.cell .t{color:var(--mute)}.cell .nt{flex-basis:100%;color:var(--ink)}
.mk{font-size:12px;border-radius:999px;padding:0 8px}.mk.ok{background:var(--soft);color:var(--accent)}.mk.warn{background:var(--warnbg);color:var(--warn)}.mk.bad{background:var(--badbg);color:var(--bad)}
.miss{aspect-ratio:16/9;display:grid;place-items:center;color:var(--mute)}
.tw{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:12px}table{border-collapse:collapse;width:100%;font-size:14px}
th,td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}th{white-space:nowrap;background:var(--bg)}td:nth-child(n+3):nth-child(-n+5){white-space:nowrap}
.earlier{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
ul.pr{padding-left:0;list-style:none}ul.pr li{margin:0 0 10px}ul.pr b{display:block;margin-bottom:4px}
.note{background:var(--warnbg);color:var(--warn);border-radius:12px;padding:10px 16px;margin-top:14px;max-width:90ch}
@media (max-width:760px){.givenrow,.mrow{grid-template-columns:1fr}.cells{grid-template-columns:1fr}.mrow{gap:8px}table,tbody,tr,td{display:block}tr:first-child{display:none}tr{border-bottom:1px solid var(--line);padding:6px 0}td{border:0;padding:3px 12px;white-space:normal!important;display:flex;gap:10px}td.mn{font-size:15px}td[data-l]::before{content:attr(data-l);flex:0 0 6.5em;color:var(--mute)}}
</style></head><body><main>
<h1>筆電免費生圖：三種模式實測</h1>
<p class="lead">${esc(data.lead)}</p>
<nav class="jump">${nav}</nav>
<div class="how"><b>怎麼測</b><ul>${data.method.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
<h2 id="cover">四個模型各做哪幾種</h2><p class="about">${esc(data.coverageAbout)}</p>
<div class="tw"><table class="cv"><tr><th>模型</th>${Object.values(data.modes).map((m) => `<th>${esc(m.label)}</th>`).join("")}<th>原因</th></tr>${cover}</table></div>
<h2 id="pick">${esc(data.pickLabel)}</h2>
<div class="sum">${Object.values(data.modes).map((m) => `<div><b>${esc(m.label)}</b><span>${esc(m.pick)}</span></div>`).join("")}</div>
${modes}
<h2 id="table">總表</h2><p class="about">平均每張秒數不含第一張（第一張要多花時間載入模型）。花費全部 NT$0。</p>
<div class="tw"><table><tr><th>模型</th><th>在哪裡跑</th>${Object.values(data.modes).map((m) => `<th>${esc(m.label)}</th>`).join("")}<th>檔案大小</th><th>授權</th><th>備註</th></tr>${table}</table></div>
<h2 id="earlier">之前測到的錯誤</h2><p class="about">${esc(data.earlierAbout)}</p><div class="earlier">${earlier}</div>
<h2 id="prompts">場景原句（三種模式、四個模型共用；每種模式的完整 prompt 在該區最後）</h2><ul class="pr">${prompts}</ul>
<p class="note">${esc(data.footnote)}</p>
</main></body></html>`;
  if (CHECK) {
    if (!fs.existsSync(PAGE) || fs.readFileSync(PAGE, "utf8") !== html) { console.error("stale: local-image-bakeoff.html -- run the build"); process.exit(1); }
    return console.log("ok: local-image-bakeoff.html matches runs.json + img/");
  }
  fs.writeFileSync(PAGE, html);
  console.log("ok", (html.length / 1e6).toFixed(2) + " MB", fs.readdirSync(path.join(OUT, "img")).length, "images");
})().catch((e) => { console.error(e); process.exit(1); });
