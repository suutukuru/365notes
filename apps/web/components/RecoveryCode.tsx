"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/files";
import { KEY_MESSAGE, openWithKey } from "@/lib/keys";

/** 復旧コードを出して、控えてもらう */
export function RecoveryCode({ again = false, onDone }: { /** 作り直すとき */ again?: boolean; onDone: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch {
      setError(KEY_MESSAGE.failed);
    } finally {
      setBusy(false);
    }
  };
  const show = () =>
    run(async () => {
      if (stale) {
        const r = await openWithKey();
        if (r !== "ok") return setError(KEY_MESSAGE[r]);
        setStale(false);
      }
      try {
        setCode((await api<{ code: string }>("POST", "/api/me/recovery")).code);
      } catch (e) {
        if (!(e instanceof ApiError && e.code === "not_fresh")) throw e;
        setStale(true);
      }
    });
  const kept = () =>
    run(async () => {
      await api("PUT", "/api/me/recovery", { code });
      onDone();
    });

  return (
    <>
      <p className="small">端末をなくしたり替えたりして、Face IDや指紋でログインできなくなったときに使います。</p>
      {code ? (
        <>
          <p className="recovery" translate="no">
            {code.split("-").map((s, i) => (
              <span key={i}>{s}</span>
            ))}
          </p>
          <button type="button" className="btn btn--ghost btn--block" onClick={async () => setNote((await copyText(code)) ? "写しました。メモなど、あとで見つけられるところに貼り付けてください" : "写せませんでした。書き写すか、画面を写真に撮ってください")}>
            コードを写す
          </button>
          <p className="field__hint" role="status">
            {note || "紙に書くか、この画面を写真に撮っても構いません。"}
          </p>
          <p className="muted small">
            このコードは、いましか出せません。人に見せないでください。ログインに使う端末とコードの両方をなくすと、運営者にも本を開けるようにはできません。
            {again && "「控えた」を押すと、前のコードは使えなくなります。"}
          </p>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={kept}>
            控えた
          </button>
        </>
      ) : (
        <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={show}>
          {stale ? "Face IDや指紋で確かめる" : again ? "新しいコードを出す" : "復旧コードを出す"}
        </button>
      )}
      {stale && !error && <p className="muted small">ご本人だと確かめてから、コードを出します。</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
