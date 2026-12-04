'use client';
import { useCallback, useEffect, useState } from "react";
import { useActiveOrg, withOrg } from "@/lib/outreach/use-active-org";
import { DISCOVER_COST_TWD, MAX_DISCOVER, creditsTwd } from "@/lib/outreach/discover";
import { PLATFORM_HOSTS } from "@/lib/outreach/normalize";
import { PEOPLE_MAX, PEOPLE_MAX_SERPER_CREDITS } from "@/lib/outreach/sources/people-search";
import { MAX_GUESSES } from "@/lib/outreach/email-guess";
import { decodeCsv, parseCsv } from "@/lib/outreach/csv-table";
import { GCIS_ATTRIBUTION, GCIS_COUNTIES, GCIS_MAX_COMPANIES, GCIS_MAX_SERPER_CREDITS } from "@/lib/outreach/sources/gcis";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";

interface InboxItem {
  id: string;
  normalized_name: string | null;
  email: string | null;
  website: string | null;
  social_url: string | null;
  phone: string | null;
  region: string | null;
  normalized_industry: string | null;
  quality_score: number;
  contactability_score: number;
  inbox_status: string;
  source_url: string | null;
}

interface FormState {
  name: string;
  email: string;
  website: string;
  industry: string;
  sourceUrl: string;
  observation: string;
}

const EMPTY: FormState = { name: "", email: "", website: "", industry: "", sourceUrl: "", observation: "" };
const PASTED_SOURCE_TYPE = "pasted_person";
// The four columns of a Meta lead-ad export the import reads; the guesses are the names Meta uses, each is changed by a button.
const CSV_FIELDS = [
  { key: "email", label: "Email", guess: /^e-?mail$/i },
  { key: "full_name", label: "姓名", guess: /^(full_?name|name)$/i },
  { key: "phone", label: "電話", guess: /^phone(_?number)?$/i },
  { key: "created_time", label: "送出時間", guess: /^created_?time$/i },
] as const;
type CsvKey = (typeof CSV_FIELDS)[number]["key"];
const INBOX_API = "/api/outreach/inbox";
const LEADS_API = "/api/outreach/leads";
// Only http(s) becomes a link: website and source_url are imported text, and a javascript: URL in href runs on click.
const httpUrl = (v: string | null) => (v && /^https?:\/\//i.test(v.trim()) ? v.trim() : null);
const twdCost = (v: number) => `NT$${v < 1 ? v.toFixed(2) : Math.ceil(v)}`;

function badge(status: string): string {
  if (status === "high_quality") return "badge-green";
  if (status === "risky") return "badge-red";
  return "badge-gray";
}

/** What the answer says about the next run of the same search (search-cursor.ts). */
function searchNote(j: { search?: { more?: boolean; exhausted?: boolean } }): string {
  if (j.search?.exhausted) return "這個條件已經搜完，沒有新的了；要從頭再搜一次就按「從頭再搜」";
  if (j.search?.more === true) return "；還有更多：同樣條件再按一次，會接著往下找";
  if (j.search?.more === false) return "；這個條件已經搜完";
  return "";
}

export default function InboxClient() {
  const money = useViewerMoney();
  const twd = (v: number) => money.text(twdCost(v));
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // The search that answered "nothing more under these conditions": its button runs it again from the beginning.
  const [ended, setEnded] = useState<"places" | "gcis" | "people" | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [bulk, setBulk] = useState("");
  const [find, setFind] = useState({ query: "", location: "" });
  const [co, setCo] = useState({ text: "", county: "" });
  const [coItems, setCoItems] = useState<Array<{ code: string; desc: string }> | null>(null);
  const [coPick, setCoPick] = useState<{ code: string; desc: string } | null>(null);
  const [people, setPeople] = useState({ role: "", company: "", location: "", keyword: "" });
  const [paste, setPaste] = useState({ name: "", email: "", url: "", source: "" });
  const [emailDomain, setEmailDomain] = useState("");
  const [csv, setCsv] = useState<{ headers: string[]; rows: string[][]; form: string; map: Partial<Record<CsvKey, number>> } | null>(null);

  const org = useActiveOrg();

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(withOrg(INBOX_API, org));
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "load failed");
      setItems(j.items as InboxItem[]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [org]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function addOne(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() && !form.email.trim()) {
      setErr("至少填名稱或 email");
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lead: form, organizationId: org }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "import failed");
      setForm(EMPTY);
      setMsg(`已匯入 ${j.imported} 筆`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function importBulk() {
    setErr(null);
    setMsg(null);
    let leads: unknown;
    try {
      leads = JSON.parse(bulk);
    } catch {
      setErr("批次匯入需要合法 JSON 陣列，例：[{\"name\":\"A\",\"email\":\"a@b.com\"}]");
      return;
    }
    if (!Array.isArray(leads)) {
      setErr("JSON 必須是陣列");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leads, organizationId: org }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "import failed");
      setBulk("");
      setMsg(`批次匯入 ${j.imported} 筆 — ${JSON.stringify(j.summary)}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function discover(e?: React.FormEvent, restart = false) {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    setEnded(null);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ discover: find, organizationId: org, restart }),
      });
      const j = await r.json();
      const cost = j.discovery ? `（用了 ${j.discovery.credits} 次查詢，約 ${twd(j.discovery.twd)}）` : "";
      if (!j.ok) throw new Error(`${j.detail || j.error || "查詢失敗"}${cost}`);
      const dup = j.summary?.suspected_dup ?? 0;
      const skipped = j.discovery?.skipped ? `；${j.discovery.skipped} 家沒有網站也沒有電話，沒放進來` : "";
      if (j.search?.exhausted) { setEnded("places"); setMsg(searchNote(j)); return; }
      setMsg(`${j.imported ? `找到 ${j.imported} 家，已放進收件匣${dup ? `，其中 ${dup} 家已在名單或收件匣裡（標成 suspected_dup）` : ""}` : "沒有找到可聯絡的店家"}${skipped}${searchNote(j)}${cost}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function findItems(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    setCoPick(null);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gcisItems: co.text, organizationId: org }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "查詢失敗");
      setCoItems(j.items as Array<{ code: string; desc: string }>);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function importCompanies(restart = false) {
    if (!coPick || !co.county) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    setEnded(null);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gcis: { item: coPick.code, itemDesc: coPick.desc, county: co.county }, organizationId: org, restart }),
      });
      const j = await r.json();
      const cost = j.discovery ? `（用了 ${j.discovery.credits} 次查詢，約 ${twd(j.discovery.twd)}）` : "";
      if (!j.ok) throw new Error(`${j.detail || j.error || "查詢失敗"}${cost}`);
      const dup = j.summary?.suspected_dup ?? 0;
      const noSite = j.discovery?.withoutWebsite ? `；${j.discovery.withoutWebsite} 家找不到官網` : "";
      if (j.search?.exhausted) { setEnded("gcis"); setMsg(searchNote(j)); return; }
      setMsg(`${j.imported ? `找到 ${j.imported} 家公司，已放進收件匣${dup ? `，其中 ${dup} 家已在名單或收件匣裡（標成 suspected_dup）` : ""}` : "這個營業項目在該縣市沒有找到公司"}${noSite}${searchNote(j)}${cost}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function findPeople(e?: React.FormEvent, restart = false) {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    setEnded(null);
    try {
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ people, organizationId: org, restart }),
      });
      const j = await r.json();
      const cost = j.discovery ? `（用了 ${j.discovery.credits} 次查詢，約 ${twd(j.discovery.twd)}）` : "";
      if (!j.ok) throw new Error(`${j.detail || j.error || "查詢失敗"}${cost}`);
      const dup = j.summary?.suspected_dup ?? 0;
      if (j.search?.exhausted) { setEnded("people"); setMsg(searchNote(j)); return; }
      setMsg(`${j.imported ? `找到 ${j.imported} 位，已放進收件匣${dup ? `，其中 ${dup} 位已在名單或收件匣裡（標成 suspected_dup）` : ""}` : "沒有找到公開簡介"}${j.discovery?.skipped ? `；${j.discovery.skipped} 筆不是個人簡介頁，沒放進來` : ""}${searchNote(j)}${cost}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function addPasted(e: React.FormEvent) {
    e.preventDefault();
    const url = paste.url.trim();
    if (!paste.name.trim() || !paste.source.trim() || (!paste.email.trim() && !url)) {
      setErr("姓名、來源一句，以及 email 或個人頁網址至少一項");
      return;
    }
    const host = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    const onPlatform = PLATFORM_HOSTS.some((p) => host === p || host.endsWith(`.${p}`));
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      // consent_source is not sent: a pasted row never claims where the data came from (approval ignores it for this type).
      // source_note, not observation: where the data came from is not a fact about the person, so never evidence (C9.2).
      const lead = { name: paste.name, contact_name: paste.name, email: paste.email, source_type: PASTED_SOURCE_TYPE, source_url: url || null,
        social_url: onPlatform ? url : null, website: url && !onPlatform ? url : null, source_note: paste.source };
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lead, organizationId: org }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "import failed");
      setPaste({ name: "", email: "", url: "", source: "" });
      setMsg(`已匯入 ${j.imported} 筆 — ${JSON.stringify(j.summary)}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function readCsv(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setMsg(null);
    const { headers, rows } = parseCsv(decodeCsv(await file.arrayBuffer()));
    if (headers.length === 0 || rows.length === 0) { setCsv(null); setErr("這個檔案沒有資料列"); return; }
    const map: Partial<Record<CsvKey, number>> = {};
    for (const f of CSV_FIELDS) { const i = headers.findIndex((h) => f.guess.test(h)); if (i >= 0) map[f.key] = i; }
    setCsv({ headers, rows, form: file.name.replace(/\.[^.]+$/, ""), map });
  }

  async function importCsv() {
    if (!csv || csv.map.email === undefined || !csv.form.trim()) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const cell = (r: string[], k: CsvKey) => (csv.map[k] === undefined ? "" : r[csv.map[k]!] ?? "");
      const rows = csv.rows.map((r) => ({ email: cell(r, "email"), full_name: cell(r, "full_name"), phone: cell(r, "phone"), created_time: cell(r, "created_time") }));
      const r = await fetch(INBOX_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ warmLeads: { form: csv.form.trim(), rows }, organizationId: org }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "import failed");
      const s = j.summary as Record<string, number>;
      const label: Record<string, string> = { synced: "已同步 FluentCRM", already_synced: "先前已同步", failed: "FluentCRM 同步失敗（再匯入一次會補）", not_eligible: "在拒收名單，未同步",
        blocked: "已退出或不可聯絡，略過", invalid_email: "email 不正確，略過", db_error: "寫入失敗，再匯入一次會補" };
      setCsv(null);
      setMsg(`新增 ${j.imported} 位、原本就有 ${j.existing} 位 — ${Object.entries(s).map(([k, n]) => `${label[k] ?? k} ${n}`).join("；")}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function findEmail(it: InboxItem) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch(LEADS_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ findEmail: { fromInboxId: it.id, domain: it.website ? undefined : emailDomain.trim() || undefined } }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.detail || j.error || "查詢失敗");
      const calls = `（付費查詢 ${j.paidCalls} 次）`;
      const list = (j.candidates as Array<{ email: string }>).map((c) => c.email).join("、");
      setMsg(j.outcome === "valid" ? `找到並驗證通過：${j.email}${calls}`
        : j.outcome === "unverified" ? `還沒有驗證用的 key，只通過網域收信檢查，未驗證，沒有寫入：${list}`
        : j.outcome === "pending" ? `驗證還在跑，稍後再按一次${calls}`
        : j.outcome === "suppressed" ? `找到的地址在拒收名單裡，沒有寫入${calls}`
        : `沒有找到可寄達的 email${calls}${list ? `；試過：${list}` : ""}`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function approve(id: string) {
    setErr(null);
    try {
      const r = await fetch(LEADS_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fromInboxId: id }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "approve failed");
      if (j.existing) setMsg(`「${j.lead?.name ?? ""}」已經在名單裡，沒有再建一筆`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(id: string) {
    setErr(null);
    try {
      const r = await fetch(`${INBOX_API}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "delete failed");
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div style={{ padding: 16, display: "grid", gap: 16 }}>
      {err && <div className="card-badge badge-red" role="alert">{err}</div>}
      {msg && <div className="card-badge badge-green">{msg}</div>}
      {ended && (
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => void (ended === "places" ? discover(undefined, true) : ended === "gcis" ? importCompanies(true) : findPeople(undefined, true))}>
          從頭再搜
        </button>
      )}

      <form className="card" onSubmit={discover} style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">找名單（地圖上的店家）</span></div>
        <p className="card-sub">一次最多 {MAX_DISCOVER} 家，連網站與電話放進收件匣；沒有網站也沒有電話的店家不放。已經在名單或收件匣裡的會標成 suspected_dup。沒有 email 的，核准後按「研究這家」補。</p>
        <input placeholder="找什麼（例：咖啡廳、瑜珈教室）" value={find.query} onChange={(e) => setFind((f) => ({ ...f, query: e.target.value }))} />
        <input placeholder="地區（例：台中市；更細用英文：Xinyi District, Taipei City, Taiwan）" value={find.location}
          onChange={(e) => setFind((f) => ({ ...f, location: e.target.value }))} />
        <button type="submit" className="btn-primary" disabled={busy || !find.query.trim() || !find.location.trim()}>
          {busy ? "處理中…" : `找名單（每次最多約 ${twd(DISCOVER_COST_TWD)}）`}
        </button>
      </form>

      <div className="card" style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">找公司（經濟部商工登記）</span></div>
        <p className="card-sub">先搜營業項目，點一個；再點縣市；一次最多 {GCIS_MAX_COMPANIES} 家，附負責人姓名，官網盡量找。沒有 email 的，核准後按「研究這家」補。</p>
        <form onSubmit={findItems} style={{ display: "flex", gap: 8 }}>
          <input style={{ flex: 1 }} placeholder="營業項目（例：餐館、咖啡、F501060，或代碼）" value={co.text}
            onChange={(e) => setCo((c) => ({ ...c, text: e.target.value }))} />
          <button type="submit" className="btn-secondary" disabled={busy || !co.text.trim()}>搜尋營業項目</button>
        </form>
        {coItems && (coItems.length === 0 ? <p className="card-sub">沒有符合的營業項目（目前只支援批發零售餐飲等已開放的大類）。</p> : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="group" aria-label="符合的營業項目">
            {coItems.map((it) => (
              <button key={it.code} type="button" className={coPick?.code === it.code ? "btn-primary" : "btn-secondary"}
                aria-pressed={coPick?.code === it.code} onClick={() => setCoPick(it)}>{it.code} {it.desc}</button>
            ))}
          </div>
        ))}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }} role="group" aria-label="縣市">
          {GCIS_COUNTIES.map((c) => (
            <button key={c} type="button" className={co.county === c ? "btn-primary" : "btn-secondary"}
              aria-pressed={co.county === c} onClick={() => setCo((x) => ({ ...x, county: c }))}>{c}</button>
          ))}
        </div>
        <button type="button" className="btn-primary" disabled={busy || !coPick || !co.county} onClick={() => void importCompanies()}>
          {busy ? "處理中…" : `找公司${coPick && co.county ? `：${coPick.desc}／${co.county}` : ""}（每次最多約 ${twd(creditsTwd(GCIS_MAX_SERPER_CREDITS))}）`}
        </button>
      </div>

      <form className="card" onSubmit={findPeople} style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">找人（搜尋引擎公開的個人簡介）</span></div>
        <p className="card-sub">一次最多 {PEOPLE_MAX} 位。只讀搜尋結果的標題、摘要與連結，不開任何社群頁。職稱查 LinkedIn 簡介，關鍵字查 Instagram；兩項至少填一項。email 只有簡介摘要裡有才會填，其餘核准後用「找 email」推。</p>
        <input placeholder="職稱（例：行銷經理、創辦人）" value={people.role} onChange={(e) => setPeople((p) => ({ ...p, role: e.target.value }))} />
        <input placeholder="公司或產業（選填）" value={people.company} onChange={(e) => setPeople((p) => ({ ...p, company: e.target.value }))} />
        <input placeholder="縣市（選填，例：台中）" value={people.location} onChange={(e) => setPeople((p) => ({ ...p, location: e.target.value }))} />
        <input placeholder="Instagram 關鍵字（選填，例：瑜珈老師）" value={people.keyword} onChange={(e) => setPeople((p) => ({ ...p, keyword: e.target.value }))} />
        <button type="submit" className="btn-primary" disabled={busy || (!people.role.trim() && !people.keyword.trim())}>
          {busy ? "處理中…" : `找人（每次最多約 ${twd(creditsTwd(PEOPLE_MAX_SERPER_CREDITS))}）`}
        </button>
      </form>

      <form className="card" onSubmit={addPasted} style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">貼上個人資料</span></div>
        <p className="card-sub">你手上已有的一個人：姓名、email、個人頁網址，加一句資料從哪來。照一般匯入檢查重複與拒收名單；首封信會附個資來源告知。</p>
        <input placeholder="姓名" value={paste.name} onChange={(e) => setPaste((p) => ({ ...p, name: e.target.value }))} />
        <input placeholder="Email" value={paste.email} onChange={(e) => setPaste((p) => ({ ...p, email: e.target.value }))} />
        <input placeholder="個人頁網址（LinkedIn、Instagram 或自己的網站）" value={paste.url} onChange={(e) => setPaste((p) => ({ ...p, url: e.target.value }))} />
        <input placeholder="資料從哪來（一句，例：2026 年 10 月展覽現場交換名片）" value={paste.source} onChange={(e) => setPaste((p) => ({ ...p, source: e.target.value }))} />
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "處理中…" : "匯入收件匣"}</button>
      </form>

      <div className="card" style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">匯入 Meta 名單 CSV</span></div>
        <p className="card-sub">Meta 名單廣告表單匯出的檔案。這些人自己填了表單，直接成為暖名單並同步到 FluentCRM，不進收件匣審核，也不會收到開發信；名單裡已有的 email 不重複建，已排好的開發信會取消。</p>
        <input type="file" accept=".csv,text/csv" aria-label="選擇 CSV 檔" onChange={(e) => void readCsv(e.target.files?.[0])} />
        {csv && (
          <>
            <input placeholder="表單名稱" value={csv.form} onChange={(e) => setCsv((c) => (c ? { ...c, form: e.target.value } : c))} />
            {CSV_FIELDS.map((f) => (
              <div key={f.key} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }} role="group" aria-label={`${f.label}是哪一欄`}>
                <span className="card-sub">{f.label}{f.key === "email" ? "（必選）" : ""}：</span>
                {csv.headers.map((h, i) => (
                  <button key={`${f.key}-${i}`} type="button" className={csv.map[f.key] === i ? "btn-primary" : "btn-secondary"} aria-pressed={csv.map[f.key] === i}
                    onClick={() => setCsv((c) => (c ? { ...c, map: { ...c.map, [f.key]: c.map[f.key] === i && f.key !== "email" ? undefined : i } } : c))}>{h}</button>
                ))}
              </div>
            ))}
            <p className="card-sub">共 {csv.rows.length} 列{csv.rows.length > 50 ? "（一次最多 50 列，請分檔）" : ""}。</p>
            <button type="button" className="btn-primary" disabled={busy || csv.map.email === undefined || !csv.form.trim() || csv.rows.length > 50} onClick={() => void importCsv()}>
              {busy ? "處理中…" : `匯入 ${csv.rows.length} 位為暖名單`}
            </button>
          </>
        )}
      </div>

      <form className="card" onSubmit={addOne} style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">手動新增一筆</span></div>
        <input placeholder="名稱 / 品牌" value={form.name} onChange={set("name")} />
        <input placeholder="Email" value={form.email} onChange={set("email")} />
        <input placeholder="官網" value={form.website} onChange={set("website")} />
        <input placeholder="產業" value={form.industry} onChange={set("industry")} />
        <input placeholder="來源 URL（source_url，冷信必備）" value={form.sourceUrl} onChange={set("sourceUrl")} />
        <input placeholder="觀察點 observation（冷信必備）" value={form.observation} onChange={set("observation")} />
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "處理中…" : "匯入收件匣"}</button>
      </form>

      <div className="card" style={{ display: "grid", gap: 8 }}>
        <div className="card-header"><span className="card-label">批次匯入（JSON 陣列）</span></div>
        <textarea
          rows={4}
          placeholder='[{"name":"Acme","email":"hi@acme.com","website":"acme.com","industry":"yoga","source_url":"https://dir/acme","observation":"常辦週末小班"}]'
          value={bulk}
          onChange={(e) => setBulk(e.target.value)}
        />
        <button type="button" className="btn-secondary" onClick={() => void importBulk()} disabled={busy || !bulk.trim()}>
          批次匯入
        </button>
      </div>

      <div className="card">
        <div className="card-header"><span className="card-label">收件匣（{items.length}）</span></div>
        <input placeholder="公司網域（「找 email」用；名單沒有官網時才填，例：acme.com）" value={emailDomain} onChange={(e) => setEmailDomain(e.target.value)} />
        {loading ? (
          <p className="card-sub">載入中…</p>
        ) : items.length === 0 ? (
          <p className="card-sub">收件匣為空。手動或批次匯入名單即可開始。</p>
        ) : (
          <ul style={{ display: "grid", gap: 8, listStyle: "none", padding: 0 }}>
            {items.map((it) => (
              <li key={it.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span>
                  <strong>{it.normalized_name ?? it.email ?? "(未命名)"}</strong>
                  {it.normalized_industry ? <span className="card-sub"> · {it.normalized_industry}</span> : null}
                  {it.phone ? <span className="card-sub"> · {it.phone}</span> : null}
                  {httpUrl(it.website) ? <span className="card-sub"> · <a href={httpUrl(it.website)!} target="_blank" rel="noreferrer">網站</a></span>
                    : httpUrl(it.social_url) ? <span className="card-sub"> · <a href={httpUrl(it.social_url)!} target="_blank" rel="noreferrer">社群頁</a></span> : null}
                  {httpUrl(it.source_url) ? <span className="card-sub"> · <a href={httpUrl(it.source_url)!} target="_blank" rel="noreferrer">來源</a></span> : null}
                  <span className="card-sub"> · Q{it.quality_score}/C{it.contactability_score}</span>
                  <span className={`card-badge ${badge(it.inbox_status)}`} style={{ marginLeft: 8 }}>{it.inbox_status}</span>
                </span>
                <span style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={it.inbox_status === "risky" || it.inbox_status === "approved"}
                    onClick={() => void approve(it.id)}
                    title={it.inbox_status === "risky" ? "suppression 命中，不可開發" : "核可進 Leads"}
                  >
                    Approve → Leads
                  </button>
                  {it.inbox_status === "approved" && !it.email ? (
                    <button type="button" className="btn-secondary" disabled={busy || (!it.website && !emailDomain.trim())} onClick={() => void findEmail(it)}
                      title={`用英文姓名推最多 ${MAX_GUESSES} 個地址，先查網域收信，再付費驗證，通過才寫入；每個付費查詢約 ${money.text("US$0.003–0.01")}`}>找 email</button>
                  ) : null}
                  <button type="button" className="btn-secondary" onClick={() => void remove(it.id)}>刪除</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="card-sub">{GCIS_ATTRIBUTION}</p>
    </div>
  );
}
