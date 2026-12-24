"use client";

import { api, browserTimeZone, type Me } from "./api";
import { installed } from "@/lib/browser";

/** 登録とログインの入口まわりの覚え：この端末で本を残した（登録した）ことがあるか、終わったらどこへ戻るか */
const KNOWN = "365notes:known";
const BACK = "365notes:after-login";
const KEEP_MS = 30 * 60_000;
const VISITS = "365notes:guest-visits";

/** 終わったあとに戻る先。cheer があれば、押しかけていた「続きを楽しみにしてる」も届ける */
export interface AfterLogin {
  to: string;
  why: string;
  cheer?: string;
}

/** 前に登録した本があるはずの人か。ホーム画面から開いたものは、記録が別になっているので、置いた人は登録した人とみなす */
export const cameBefore = (): boolean => {
  try {
    return installed() || localStorage.getItem(KNOWN) !== null;
  } catch {
    return false;
  }
};
export const markCame = () => {
  try {
    localStorage.setItem(KNOWN, "1");
  } catch {}
};
export function setAfterLogin(a: AfterLogin | null) {
  try {
    if (a) sessionStorage.setItem(BACK, JSON.stringify({ ...a, at: Date.now() }));
    else sessionStorage.removeItem(BACK);
  } catch {}
}
export function afterLogin(): AfterLogin | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(BACK) ?? "null");
    return v && Date.now() - v.at < KEEP_MS ? v : null;
  } catch {
    return null;
  }
}

const TABS = "365notes:tabs-intro";
/** はじめて本ができた人に、下のタブの使い分けを一度だけ伝える */
export const introduceTabs = () => {
  try {
    localStorage.setItem(TABS, "1");
  } catch {}
};
export const tabsIntroduced = (): boolean => {
  try {
    return localStorage.getItem(TABS) === null;
  } catch {
    return true;
  }
};
export const endTabsIntro = () => {
  try {
    localStorage.removeItem(TABS);
  } catch {}
};

/** 登録せずに書きはじめる。はじめてなら、その人の情報（GET /api/me と同じ形）が付く。もう入っていれば、そのままで何も付かない */
export const startGuest = () => api<{ me?: Me }>("POST", "/api/auth/guest", { timezone: browserTimeZone() });

/** 登録せずに書いている人が続きを開いた回数。3回目に一度だけ、残すことを勧める（閉じて30分以内の開き直しは数えない） */
export function shouldSuggestKeeping(): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(VISITS) ?? "null") ?? { n: 0, at: 0 };
    const now = Date.now();
    if (now - v.at < 30 * 60_000) return false;
    localStorage.setItem(VISITS, JSON.stringify({ n: v.n + 1, at: now }));
    return v.n + 1 === 3;
  } catch {
    return false;
  }
}
