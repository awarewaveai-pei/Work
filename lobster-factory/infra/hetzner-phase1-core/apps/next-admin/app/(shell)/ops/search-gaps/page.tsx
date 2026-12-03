import Link from "next/link";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { gapsReport } from "@/lib/portal/search-gaps";

export const dynamic = "force-dynamic";
export const metadata = { title: "搜尋缺口 · Ops" };

export default async function SearchGapsPage({ searchParams }: { searchParams?: Promise<{ month?: string }> }) {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const [year, month] = today.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - i, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
  });
  const requested = (await searchParams)?.month;
  const selected = requested && months.includes(requested) ? requested : months[0];
  let report: Awaited<ReturnType<typeof gapsReport>> | null = null;
  try {
    const db = getSupabaseWriteClient();
    if (!db) throw new Error("db_unavailable");
    report = await gapsReport(db, selected);
  } catch (error) { console.error("[ops/search-gaps] failed", String(error).slice(0, 200)); }
  return <main style={{ padding: 24, color: "var(--text-primary)" }}>
    <h1>搜尋缺口</h1>
    <nav aria-label="月份" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {months.map((value) => <Link key={value} href={`/ops/search-gaps?month=${value}`} className={value === selected ? "btn-primary" : "btn-secondary"}>{value.slice(0, 7)}</Link>)}
    </nav>
    {!report ? <p>讀不到搜尋缺口</p> : <>
      <h2>找不到的詞</h2>
      {report.noResults.length ? <table><thead><tr><th>詞</th><th>人數</th></tr></thead><tbody>
        {report.noResults.map((row) => <tr key={row.query}><td>{row.query}</td><td>{row.people}</td></tr>)}
      </tbody></table> : <p>這個月沒有</p>}
      <h2>客人的需求</h2>
      {report.requests.length ? <table><thead><tr><th>日期</th><th>產品</th><th>詞</th><th>內容</th></tr></thead><tbody>
        {report.requests.map((row, index) => <tr key={`${index}-${row.day}`}><td>{row.day}</td><td>{row.productKey ?? "—"}</td><td>{row.query}</td><td>{row.message}</td></tr>)}
      </tbody></table> : <p>這個月沒有</p>}
    </>}
  </main>;
}
