import ReadingText from '@/components/ReadingText';
import { BASIS_HEADING } from '@/lib/ai/twoStage/types';

/**
 * 深度報告的閱讀畫面(卡 Z2b):依「## 」切章,上方章節目錄可點跳到各章,各章內文交給 ReadingText 排版;
 * 各章最後的「### 盤面依據」(程式列出的事實)放進預設收合的 <details>。
 * 安全守衛同 ReadingText:章節錨點只用序號(deep-ch-0…),目錄文字只成為文字節點;報告內容不進任何屬性。
 * 購買後顯示(Z3)與本機預覽共用此元件。
 */
export function splitChapters(text: string): { title: string; body: string; basis: string }[] {
  const out: { title: string; body: string; basis: string }[] = [];
  for (const line of text.split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) out.push({ title: m[1], body: '', basis: '' });
    else if (out.length) out[out.length - 1].body += `${line}\n`;
  }
  for (const c of out) {
    const i = c.body.indexOf(`\n### ${BASIS_HEADING}\n`);
    if (i >= 0) {
      c.basis = c.body.slice(i + `\n### ${BASIS_HEADING}\n`.length);
      c.body = c.body.slice(0, i);
    }
  }
  return out;
}

export default function DeepReport({ text, tocLabel }: { text: string; tocLabel: string }) {
  const chapters = splitChapters(text);
  return (
    <div className="deep-report">
      <nav id="deep-toc-top" className="glass-card p-6" aria-label={tocLabel}>
        <h3 style={{ marginTop: 0 }}>{tocLabel}</h3>
        <ol className="deep-toc" style={{ lineHeight: 1.9, paddingLeft: '1.25rem', margin: 0 }}>
          {chapters.map((c, i) => (
            <li key={i}>
              <a href={`#deep-ch-${i}`}>{c.title}</a>
            </li>
          ))}
        </ol>
      </nav>
      {chapters.map((c, i) => (
        <section key={i} id={`deep-ch-${i}`} className="glass-card p-6 mt-4">
          <h3 style={{ marginTop: 0 }}>{c.title}</h3>
          <ReadingText text={c.body} />
          {c.basis ? (
            <details style={{ marginTop: '1rem' }}>
              <summary style={{ cursor: 'pointer' }}>{BASIS_HEADING}</summary>
              <ReadingText text={c.basis} />
            </details>
          ) : null}
          <p style={{ marginTop: '1rem', fontSize: '0.8125rem' }}>
            <a href="#deep-toc-top">↑</a>
          </p>
        </section>
      ))}
    </div>
  );
}
