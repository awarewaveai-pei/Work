'use client';

import { useState } from 'react';
import { isLocale } from '@/lib/i18n/config';
import type { FrameWindow } from '@/lib/ai/memberRequest';
import { parentSaveState, saveToParent } from '@/lib/ai/saveReading';

/**
 * 解讀下方的「存到我的帳號」(卡 P10,lib/ai/saveReading.ts)。只在 WordPress 同網域內嵌框裡出現:
 * 會員 → 按鈕(存過顯示已存);匿名 → 「登入後可以存起來」連到登入(target=_top,回到同一頁);獨立站 → 不顯示。
 * 只在解讀出現後才掛上(client 端),所以初始狀態可直接讀父頁,不會有伺服器／瀏覽器畫面不一致。
 * 文字放這裡不放 messages/*.json:兩段式解讀的字典另一張卡正在改,避免互相覆蓋;只有這一個元件用。
 */
const TEXT = {
  'zh-TW': {
    save: '存到我的帳號',
    saving: '儲存中…',
    saved: '已存到我的帳號',
    login: '登入後可以存起來',
    loginAgain: '登入已過期,請重新整理頁面後再存',
    error: '沒存成功,請再試一次',
  },
  en: {
    save: 'Save to my account',
    saving: 'Saving…',
    saved: 'Saved to your account',
    login: 'Log in to save it',
    loginAgain: 'Your login expired. Reload the page and save again.',
    error: 'It was not saved. Please try again.',
  },
} as const;

export default function SaveReading({
  tool,
  text,
  locale,
  win,
}: {
  tool: string;
  text: string;
  /** 沒給就用本頁 <html lang>(引擎頁的路由語言) */
  locale?: string;
  /** 測試用;預設 window */
  win?: FrameWindow;
}) {
  const w = win ?? (window as unknown as FrameWindow);
  const [state] = useState(() => parentSaveState(w));
  // 存過的那份字;解讀換了(重跑)就回到可存
  const [savedText, setSavedText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const lang = locale ?? (typeof document !== 'undefined' ? document.documentElement.lang : '');
  const loc = isLocale(lang) ? lang : 'zh-TW';
  const t = TEXT[loc];

  if (state.kind === 'none') return null;
  if (state.kind === 'login') {
    return (
      <p style={{ marginTop: '1rem', fontSize: '0.875rem' }}>
        <a href={state.url} target="_top" style={{ color: 'var(--gold-400)' }}>
          {t.login}
        </a>
      </p>
    );
  }

  const saved = savedText === text;

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      const out = await saveToParent(w, { tool, locale: loc, text });
      if (out.kind === 'saved') setSavedText(text);
      else setProblem(out.kind === 'limit' ? out.message || t.error : out.kind === 'login' ? t.loginAgain : t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: '1rem' }}>
      <button type="button" onClick={save} disabled={busy || saved} className="btn-gold" data-aw-save-reading="">
        {saved ? t.saved : busy ? t.saving : t.save}
      </button>
      {problem ? (
        <p role="alert" style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--text-caption)' }}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}
