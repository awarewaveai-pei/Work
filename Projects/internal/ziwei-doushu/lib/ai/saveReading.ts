import type { FrameWindow } from '@/lib/ai/memberRequest';

/**
 * 「存到我的帳號」(卡 P10):解讀顯示後,把解讀原文交給 WordPress 父頁存進會員自己的帳號。純函式,node 測試可直接跑。
 *
 * 父頁腳本 lobster-factory/packages/oracle-wp-plugin/assets/embed-same-origin.js:
 * - 登入會員:window.awOracleSaveReading({ tool, locale, text }) → Promise<{ ok, id, existing } | { ok:false, reason, message }>,
 *   由外掛驗形狀與大小後存進該站 WordPress(加密、只有本人讀得到)。
 * - 匿名訪客:window.awOracleLoginUrl = 登入後回到本頁的網址。
 * 規矩(同 memberRequest.ts 的會員票):只認同源的 window.parent;跨源、不在框內(獨立站)→ 什麼都不顯示、不呼叫。
 * 引擎本身不存任何解讀或個人資料;這裡只是把畫面上的字交給父頁一次。登入網址必須與本頁同源才採用(擋 javascript: 等)。
 */
export const SAVE_TIMEOUT_MS = 15000;

export type SaveState = { kind: 'save' } | { kind: 'login'; url: string } | { kind: 'none' };

export interface ReadingPayload {
  /** 工具代稱(PAGE_SLUGS,例 'ziwei') */
  tool: string;
  locale: string;
  /** 引擎給的解讀原文(markdown 照原樣) */
  text: string;
}

export type SaveOutcome =
  | { kind: 'saved' }
  | { kind: 'limit'; message: string }
  | { kind: 'login' }
  | { kind: 'error' };

type ParentWindow = FrameWindow & { awOracleSaveReading?: unknown; awOracleLoginUrl?: unknown };

/** 同源父頁;不在框內、跨源 → null(跨源時讀 parent 的任何屬性都會丟錯)。 */
function sameOriginParent(win: FrameWindow): ParentWindow | null {
  const parent = win.parent as ParentWindow | null | undefined;
  if (!parent || parent === (win as unknown)) return null;
  try {
    return parent.location.origin === win.location.origin ? parent : null;
  } catch {
    return null;
  }
}

/** 該顯示什麼:'save' 有存的按鈕;'login' 顯示登入連結;'none' 什麼都不顯示。 */
export function parentSaveState(win: FrameWindow): SaveState {
  const parent = sameOriginParent(win);
  if (!parent) return { kind: 'none' };
  try {
    if (typeof parent.awOracleSaveReading === 'function') return { kind: 'save' };
    const raw = parent.awOracleLoginUrl;
    if (typeof raw === 'string' && raw !== '') {
      const url = new URL(raw, win.location.origin);
      if (url.origin === win.location.origin && (url.protocol === 'https:' || url.protocol === 'http:')) return { kind: 'login', url: url.href };
    }
  } catch {
    /* 壞的網址或讀取失敗:不顯示 */
  }
  return { kind: 'none' };
}

/** 交給父頁存一次;任何失敗只回一次結果,不重送。非同源父頁 → 不呼叫,回 error。 */
export async function saveToParent(win: FrameWindow, payload: ReadingPayload, timeoutMs = SAVE_TIMEOUT_MS): Promise<SaveOutcome> {
  const parent = sameOriginParent(win);
  const fn = parent?.awOracleSaveReading;
  if (!parent || typeof fn !== 'function') return { kind: 'error' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const body = { tool: payload.tool, locale: payload.locale, text: payload.text };
    const r = (await Promise.race([Promise.resolve().then(() => fn.call(parent, body)), timeout])) as {
      ok?: unknown;
      reason?: unknown;
      message?: unknown;
    } | null;
    if (r && r.ok === true) return { kind: 'saved' };
    if (r?.reason === 'limit') return { kind: 'limit', message: typeof r.message === 'string' ? r.message : '' };
    if (r?.reason === 'login') return { kind: 'login' };
    return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  } finally {
    clearTimeout(timer);
  }
}
