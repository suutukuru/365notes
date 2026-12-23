"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { createKey, KEY_MESSAGE, openWithKey } from "@/lib/keys";
import { useSession } from "@/lib/session";
import { RecoveryCode } from "./RecoveryCode";

interface Key {
  id: string;
  name?: string;
  createdAt?: string;
}

/** 「私」の画面：入るための鍵と、復旧コード */
export function Keys() {
  const { recovery, refresh } = useSession();
  const [keys, setKeys] = useState<Key[]>([]);
  const [target, setTarget] = useState<Key | null>(null);
  const [remaking, setRemaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(() => api<Key[]>("GET", "/api/auth/passkey/list-user-passkeys").then(setKeys), []);
  useEffect(() => void load().catch(() => {}), [load]);

  /** 確かめ直してから行う */
  const confirmed = async (f: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNote("");
    try {
      const r = await openWithKey();
      const why = r === "ok" ? await f() : KEY_MESSAGE[r];
      if (why) setError(why);
      await load();
    } catch (e) {
      setError(e instanceof ApiError && e.body?.code === "LAST_PASSKEY" ? "最後の一つは消せません。" : KEY_MESSAGE.failed);
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    // コードで入った直後は、確かめ直さずにそのまま足せる
    setBusy(true);
    setError(null);
    const r = await createKey();
    if (r === "stale")
      return confirmed(async () => {
        const again = await createKey();
        if (again === "ok") setNote("この端末でも開けるようになりました");
        return again === "ok" ? null : KEY_MESSAGE[again];
      });
    if (r === "ok") setNote("この端末でも開けるようになりました");
    else setError(KEY_MESSAGE[r]);
    await load().catch(() => {});
    setBusy(false);
  };
  const remove = () =>
    confirmed(async () => {
      await api("POST", "/api/auth/passkey/delete-passkey", { id: target!.id });
      setTarget(null);
      setNote("消しました。ほかの端末のログインも切りました");
      return null;
    });
  const label = (k: Key) => (k.name ? `${k.name}に登録` : "登録した端末");

  return (
    <>
      <h2 className="section-title">ログイン方法</h2>
      <dl className="panel settings">
        {keys.map((k) => (
          <div className="settings__row" key={k.id}>
            <dt>{label(k)}</dt>
            <dd>
              {keys.length > 1 && (
                <button type="button" className="text-btn" disabled={busy} onClick={() => (setTarget(k), setError(null))}>
                  消す
                </button>
              )}
            </dd>
          </div>
        ))}
        <div className="settings__row">
          <dt>復旧コード</dt>
          <dd>
            {recovery ? "控えてある　" : "まだ控えていない　"}
            <button type="button" className="text-btn" onClick={() => setRemaking(true)}>
              {recovery ? "作り直す" : "控える"}
            </button>
          </dd>
        </div>
      </dl>
      <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: "0.6rem" }} disabled={busy} onClick={add}>
        この端末のFace IDや指紋を足す
      </button>
      {error && !target && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="field__hint" role="status">
        {note || "iCloudやGoogleなどを通して、同じアカウントのほかの端末でも、そのままログインできることがあります。"}
      </p>
      {target && (
        <Sheet title="このログイン方法を消しますか" onClose={() => !busy && setTarget(null)}>
          <p className="muted small">{label(target)}したFace IDや指紋では、もうログインできなくなります。ほかの端末のログインも切れます。端末をなくしたときに使ってください。</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="sheet__actions">
            <button type="button" className="btn btn--shu" disabled={busy} onClick={remove}>
              確かめて消す
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setTarget(null)}>
              やめる
            </button>
          </div>
        </Sheet>
      )}
      {remaking && (
        <Sheet title={recovery ? "復旧コードを作り直す" : "復旧コードを控える"} onClose={() => setRemaking(false)}>
          <RecoveryCode
            again={recovery}
            onDone={() => {
              setRemaking(false);
              setNote("復旧コードを控えました");
              void refresh();
            }}
          />
          <p style={{ textAlign: "center", marginTop: "0.8rem" }}>
            <button type="button" className="text-btn" onClick={() => setRemaking(false)}>
              やめる
            </button>
          </p>
        </Sheet>
      )}
    </>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
        <h2 className="sheet__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}
