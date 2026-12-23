"use client";

import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from "@simplewebauthn/browser";
import { api, ApiError } from "./api";

/** うまくいかなかったわけ：やめた／この端末では使えない／もう登録してある／知らない鍵／時間がたった／つながらない */
export type KeyFailure = "cancelled" | "unsupported" | "exists" | "unknown" | "stale" | "failed";
export type KeyResult = "ok" | KeyFailure;

export const KEY_MESSAGE: Record<KeyFailure, string> = {
  cancelled: "取りやめました。もう一度お試しください。",
  unsupported: "このブラウザでは、Face IDや指紋を使えません。SafariかChromeで開いてください。",
  exists: "この端末は、もう登録してあります。",
  unknown: "この端末に残っている登録では、ログインできませんでした。復旧コードをお持ちなら、そちらでログインできます。",
  stale: "時間がたったので、もう一度確かめてください。",
  failed: "うまくいきませんでした。つながっているところで、もう一度お試しください。",
};

/** 顔や指紋で入れるブラウザか */
export const canUseKeys = () => browserSupportsWebAuthn();

function reason(e: unknown): KeyFailure {
  if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "exists";
  if (e instanceof ApiError) {
    if (e.body?.code === "NOT_FRESH") return "stale";
    return e.status === 401 || e.status === 400 || e.status === 404 ? "unknown" : "failed";
  }
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return "cancelled";
  if (name === "NotSupportedError" || name === "SecurityError") return "unsupported";
  return "failed";
}

/** この端末の鍵（パスキー）を作り、いま入っている利用者のものにする */
export async function createKey(): Promise<KeyResult> {
  if (!canUseKeys()) return "unsupported";
  try {
    // 端末の鍵の一覧に出る名前。ほかに見分けるものを持たないので、作った日を入れる
    const day = new Intl.DateTimeFormat("ja-JP", { dateStyle: "long" }).format(new Date());
    const optionsJSON = await api("GET", `/api/auth/passkey/generate-register-options?name=${encodeURIComponent(`${day}に作った鍵`)}`);
    const response = await startRegistration({ optionsJSON });
    await api("POST", "/api/auth/passkey/verify-registration", { response, name: day });
    return "ok";
  } catch (e) {
    console.warn("key", e);
    const why = reason(e);
    return why === "unknown" ? "failed" : why;
  }
}

/** 鍵で入る（もう入っているなら、本人だと確かめ直す） */
export async function openWithKey(): Promise<KeyResult> {
  if (!canUseKeys()) return "unsupported";
  try {
    const optionsJSON = await api("GET", "/api/auth/passkey/generate-authenticate-options");
    const response = await startAuthentication({ optionsJSON });
    await api("POST", "/api/auth/passkey/verify-authentication", { response });
    return "ok";
  } catch (e) {
    console.warn("key", e);
    return reason(e);
  }
}
