import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SaveReading from '@/components/SaveReading';
import type { FrameWindow } from './memberRequest';
import { parentSaveState, saveToParent } from './saveReading';

const ORIGIN = 'https://oracle.example';
const PAYLOAD = { tool: 'ziwei', locale: 'zh-TW', text: '# 命格\n<script>x</script>' };

function framed(parentProps: Record<string, unknown>, origin = ORIGIN): FrameWindow {
  return { parent: { location: { origin }, ...parentProps }, location: { origin: ORIGIN } };
}
/** 跨源父頁:讀任何屬性都丟 SecurityError(瀏覽器行為)。 */
function crossOrigin(spy: () => unknown): FrameWindow {
  const parent = new Proxy(
    { awOracleSaveReading: spy },
    {
      get() {
        throw new Error('SecurityError');
      },
    },
  );
  return { parent, location: { origin: ORIGIN } };
}

function html(win: FrameWindow): string {
  return renderToStaticMarkup(createElement(SaveReading, { tool: 'ziwei', text: 'x', locale: 'zh-TW', win }));
}

describe('存到我的帳號按鈕', () => {
  it('同源父頁有 awOracleSaveReading → 出現按鈕', () => {
    const win = framed({ awOracleSaveReading: () => null });
    expect(parentSaveState(win)).toEqual({ kind: 'save' });
    expect(html(win)).toContain('存到我的帳號');
  });

  it('沒有父頁函式(獨立站/父頁就是自己)→ 不顯示', () => {
    const self = { location: { origin: ORIGIN } } as FrameWindow;
    self.parent = self;
    expect(html(self)).toBe('');
    expect(html(framed({}))).toBe('');
  });

  it('匿名:同源登入網址 → 登入連結;別的網域或 javascript: 不採用', () => {
    expect(html(framed({ awOracleLoginUrl: ORIGIN + '/wp-login.php?redirect_to=x' }))).toContain('登入後可以存起來');
    expect(parentSaveState(framed({ awOracleLoginUrl: 'https://evil.example/login' }))).toEqual({ kind: 'none' });
    expect(parentSaveState(framed({ awOracleLoginUrl: 'javascript:alert(1)' }))).toEqual({ kind: 'none' });
  });
});

describe('saveToParent', () => {
  it('同源 → 原文交給父頁一次,回 saved', async () => {
    const fn = vi.fn(async () => ({ ok: true, id: 3, existing: false }));
    expect(await saveToParent(framed({ awOracleSaveReading: fn }), PAYLOAD)).toEqual({ kind: 'saved' });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(PAYLOAD);
  });

  it('非同源 → 不呼叫', async () => {
    const fn = vi.fn();
    expect(await saveToParent(crossOrigin(fn), PAYLOAD)).toEqual({ kind: 'error' });
    expect(parentSaveState(crossOrigin(fn))).toEqual({ kind: 'none' });
    const other = vi.fn();
    expect(await saveToParent(framed({ awOracleSaveReading: other }, 'https://other.example'), PAYLOAD)).toEqual({ kind: 'error' });
    expect(fn).not.toHaveBeenCalled();
    expect(other).not.toHaveBeenCalled();
  });
});
