"use client";

/** ログインの入口まわりの覚え：この端末で前に入ったことがあるか、終わったらどこへ戻るか */
const KNOWN = "365notes:known";
const BACK = "365notes:after-login";
const KEEP_MS = 10 * 60_000;

/** 終わったあとに戻る先。cheer があれば、押しかけていた「続きを楽しみにしてる」も届ける */
export interface AfterLogin {
  to: string;
  why: string;
  cheer?: string;
}

export const cameBefore = (): boolean => {
  try {
    return localStorage.getItem(KNOWN) !== null;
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
