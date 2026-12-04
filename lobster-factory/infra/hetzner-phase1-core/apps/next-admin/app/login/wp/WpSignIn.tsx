"use client";

// Exchanges the one-time token in the URL fragment for this door's session. The fragment never reaches a server
// (access logs, Referer) and is cleared before anything else reads the address bar.
// Login fixation (critic 2026-10-25 M): a member could copy their own link and send it to someone else, who would then
// work inside the sender's account. So: an open session on this door is never replaced, the exchange waits for a button
// press, and the account it signed in to is shown with 「不是我的帳號」 before the door opens. A door already signed in to
// the very account the link is for (uid) just continues: same person, nothing to choose. A link whose bind matches the
// press cookie of this very browser (`pressed`, lib/auth/door-bind.ts) walks in without a click, still showing the
// account's email for ENTERING_MS with 「不是我的帳號」. That pressing browser also replaces an open session of ANOTHER
// account (screenshot 2026-12-04: a Google session left on the door turned the test member's 「進入」 into another
// person's 工作台): pressing 「進入」 on aware-wave.com is the newest proof of who sits here. A forwarded link (no
// matching press) still never replaces anything.
import { markLoginPending } from "@/app/LoginSucceeded";
import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/ssr";
import { isAuthSessionMissingError } from "@supabase/supabase-js";

export function readWpToken(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const token = params.get("token_hash") ?? "";
  return token && params.get("type") === "recovery" ? token : null;
}

/** Where to land after the exchange (the portal launcher's 我的作品): a path on this door only. Anything else is "/". */
export function readWpNext(hash: string): string {
  const next = new URLSearchParams(hash.replace(/^#/, "")).get("next") ?? "";
  return next.startsWith("/") && !next.startsWith("//") && /^\/[a-z0-9\-\/]*$/.test(next) ? next : "/";
}

/** The account the link signs in to (door-link.ts); "" when the link names none. */
export function readWpUid(hash: string): string {
  const uid = new URLSearchParams(hash.replace(/^#/, "")).get("uid") ?? "";
  return /^[0-9a-f-]{36}$/i.test(uid) ? uid.toLowerCase() : "";
}

/** The link's bind (sha256 hex, lib/auth/door-bind.ts); "" when the link names none. */
export function readWpBind(hash: string): string {
  const bind = new URLSearchParams(hash.replace(/^#/, "")).get("bind") ?? "";
  return /^[0-9a-f]{64}$/.test(bind) ? bind : "";
}

/** The browser holding this link pressed 「進入」 for it: no question to ask. */
export function pressedByThisBrowser(pressed: string | null, linkBind: string): boolean {
  return !!pressed && !!linkBind && pressed === linkBind;
}

/** getUser() answered "no session" (not some other failure, which may hide an open session): only then is direct
 *  entry allowed to sign in. */
export const noSession = (error: unknown): boolean => error === null || isAuthSessionMissingError(error);

export type FirstStep = "continue" | "switch" | "alreadyIn" | "enter" | "ask";

/** What the door does first. `sessionUserId` = the open session ("" none); `lookupError` = getUser()'s error. */
export function firstStep(sessionUserId: string, lookupError: unknown, linkUid: string, hasToken: boolean, direct: boolean): FirstStep {
  if (sessionUserId && sameAccount(sessionUserId, linkUid)) return "continue";
  if (sessionUserId) return hasToken && direct ? "switch" : "alreadyIn";
  if (hasToken && direct && noSession(lookupError)) return "enter";
  return "ask";
}

/** An open session on this door goes on without a question only when it is the account the link was minted for. */
export function sameAccount(sessionUserId: string | undefined, linkUid: string): boolean {
  return !!linkUid && !!sessionUserId && sessionUserId.toLowerCase() === linkUid;
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; token: string; next: string }
  | { kind: "signedIn"; email: string; next: string }
  | { kind: "alreadyIn"; email: string; next: string }
  | { kind: "failed" }
  | { kind: "signedOut" }
  | { kind: "entering"; email: string; next: string };

/** How long a direct entry shows whose account it signed in to before it goes on (critic 2026-12-04 M2/M3: a planted
 *  press cookie or a WordPress login CSRF must still show the email, as the old 「繼續」 screen did; no click needed). */
export const ENTERING_MS = 1500;

const box: React.CSSProperties = { background: "var(--card-bg)", border: "1px solid var(--card-border)", borderRadius: 12, padding: "24px 28px", maxWidth: 440, color: "var(--text-primary)", fontSize: 15 };
const btn: React.CSSProperties = { background: "var(--btn-primary-bg)", color: "var(--btn-primary-text)", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 14, fontWeight: 700, cursor: "pointer", marginRight: 8 };
const ghost: React.CSSProperties = { ...btn, background: "transparent", color: "var(--text-secondary)", border: "1px solid var(--card-border)" };
const note: React.CSSProperties = { margin: "8px 0 16px", color: "var(--text-secondary)", fontSize: 14 };

export function WpSignIn({ pressed }: { pressed: string | null }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const going = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notMine = useRef(false);   // 「不是我的帳號」 pressed: the timer must not navigate after it (critic 2026-12-04 L)

  useEffect(() => {
    if (started.current) return; // once: React StrictMode runs effects twice in dev
    started.current = true;
    const token = readWpToken(window.location.hash);
    const next = readWpNext(window.location.hash);
    const uid = readWpUid(window.location.hash);
    const direct = token !== null && pressedByThisBrowser(pressed, readWpBind(window.location.hash));
    window.history.replaceState(null, "", window.location.pathname);
    // Direct entry only when the door is known to have no session: a failed lookup may hide another account's open
    // session, which is never replaced without the questions (Codex oracle 2026-12-04).
    const ask = (): void => setState(token ? { kind: "ready", token, next } : { kind: "failed" });
    createSupabaseBrowserClient().auth.getUser()
      .then(({ data, error }) => {
        const step = firstStep(data.user?.id ?? "", error, uid, token !== null, direct);
        if (step === "continue") window.location.replace(next);
        // "switch" = the same exchange as "enter": a successful verifyOtp replaces this browser's session only, and a
        // used or revoked link leaves the other account signed in. No signOut(): its default scope is global and would
        // end that account on every device (Codex oracle 2026-12-04).
        else if ((step === "switch" || step === "enter") && token) void enter(token, next, true);
        else if (step === "alreadyIn") setState({ kind: "alreadyIn", email: data.user?.email ?? "", next });   // forwarded link: never replaced
        else ask();
      })
      .catch(ask);
  }, [pressed]);

  async function enter(token: string, next: string, direct = false) {
    setBusy(true);
    const { data, error } = await createSupabaseBrowserClient().auth.verifyOtp({ type: "recovery", token_hash: token });
    setBusy(false);
    if (!error && data.user) markLoginPending("product");   // reported once the page after the continue button has loaded
    if (error || !data.user) setState({ kind: "failed" });
    else if (direct) {
      setState({ kind: "entering", email: data.user.email ?? "", next });
      going.current = setTimeout(() => { if (!notMine.current) window.location.replace(next); }, ENTERING_MS);
    }
    else setState({ kind: "signedIn", email: data.user.email ?? "", next });
  }

  async function notMe() {
    notMine.current = true;
    if (going.current) clearTimeout(going.current);
    setBusy(true);
    await createSupabaseBrowserClient().auth.signOut().catch(() => undefined);
    setBusy(false);
    setState({ kind: "signedOut" });
  }

  return (
    <div style={box}>
      {state.kind === "loading" ? <p style={{ margin: 0 }}>讀取中…</p> : null}
      {state.kind === "ready" ? (
        <>
          <p style={{ margin: 0, fontWeight: 700 }}>進入這扇門</p>
          <p style={note}>按下「進入」後，會用你的 AwareWave 帳號登入這扇門。</p>
          <button type="button" style={btn} disabled={busy} onClick={() => enter(state.token, state.next)}>{busy ? "登入中…" : "進入"}</button>
        </>
      ) : null}
      {state.kind === "entering" ? (
        <>
          <p style={{ margin: 0, fontWeight: 700 }}>已登入：{state.email}</p>
          <p style={note}>正在進入…不是你的帳號，請按「不是我的帳號」。</p>
          <button type="button" style={ghost} disabled={busy} onClick={notMe}>不是我的帳號</button>
        </>
      ) : null}
      {state.kind === "signedIn" ? (
        <>
          <p style={{ margin: 0, fontWeight: 700 }}>已登入：{state.email}</p>
          <p style={note}>這不是你的帳號，請按「不是我的帳號」，不要繼續使用。</p>
          <button type="button" style={btn} onClick={() => window.location.replace(state.next)}>繼續</button>
          <button type="button" style={ghost} disabled={busy} onClick={notMe}>不是我的帳號</button>
        </>
      ) : null}
      {state.kind === "alreadyIn" ? (
        <>
          <p style={{ margin: 0, fontWeight: 700 }}>你已經登入：{state.email}</p>
          <p style={note}>這扇門目前登入的是另一個帳號。要改用你剛才按「進入」的帳號，請先登出，再回去按一次「進入」。</p>
          <button type="button" style={btn} onClick={() => window.location.replace(state.next)}>用目前的帳號繼續</button>
          <button type="button" style={ghost} disabled={busy} onClick={notMe}>登出</button>
        </>
      ) : null}
      {state.kind === "failed" ? (
        <>
          <p style={{ margin: 0, fontWeight: 700 }}>這個登入連結已經失效</p>
          <p style={note}>連結只能用一次。請回到你按「進入」的那一頁（aware-wave.com 的「我的帳號」或「我的產品」）再按一次，或改用 <a href="/login" style={{ color: "var(--accent-text)" }}>這扇門的登入頁</a>。</p>
        </>
      ) : null}
      {state.kind === "signedOut" ? <p style={{ margin: 0 }}>已登出。請用自己的帳號從「我的帳號」、「我的產品」或 <a href="/login" style={{ color: "var(--accent-text)" }}>這扇門的登入頁</a> 登入。</p> : null}
    </div>
  );
}
