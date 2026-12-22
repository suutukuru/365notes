"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { workTitle } from "@/lib/works";

/** 管理者だけに見せる：作品を非表示にする・消す。できるかどうかはサーバが決める */
export function AdminActions({ work, onDone }: { work: { id: string; title: string; suspended?: boolean }; onDone: () => unknown }) {
  const [ask, setAsk] = useState<"hide" | "delete" | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = `/api/admin/works/${work.id}`;
  const open = (a: "hide" | "delete") => {
    setSure(false);
    setFailed(false);
    setAsk(a);
  };
  const close = () => !busy && setAsk(null);
  const act = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setFailed(false);
    try {
      await f();
      setAsk(null);
      await onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const error = failed && (
    <p className="error" role="alert">
      うまくいきませんでした。もう一度お試しください
    </p>
  );
  return (
    <>
      {work.suspended ? (
        <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => act(() => api("DELETE", `${url}/suspension`))}>
          表示に戻す
        </button>
      ) : (
        <button type="button" className="btn btn--ghost btn--small" onClick={() => open("hide")}>
          非表示にする
        </button>
      )}
      <button type="button" className="btn btn--ghost btn--small" style={{ color: "var(--shu-ink)" }} onClick={() => open("delete")}>
        削除する
      </button>
      {!ask && error}
      {ask && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="admin-ask" onClick={close}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="admin-ask" className="sheet__title">
              『{workTitle(work)}』を{ask === "hide" ? "非表示にしますか" : "削除しますか"}
            </h2>
            {ask === "hide" ? (
              <p className="muted small">ほかの人から見えなくなります。書き手の文は消えず、書き手には「運営が公開を止めています」と出ます。あとから戻せます。</p>
            ) : (
              <>
                <p className="muted small">書き手の手元からも、まだ公開していない日も含めて、すべて消えます。元には戻せません。迷うときは「非表示にする」を選んでください。</p>
                <label className="check">
                  <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                  元に戻せないことを確かめました
                </label>
              </>
            )}
            {error}
            <div className="sheet__actions">
              <button
                type="button"
                className="btn btn--shu"
                disabled={busy || (ask === "delete" && !sure)}
                onClick={() => act(() => (ask === "hide" ? api("PUT", `${url}/suspension`) : api("DELETE", url, { confirm: true })))}
              >
                {ask === "hide" ? "非表示にする" : "削除する"}
              </button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={close}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
