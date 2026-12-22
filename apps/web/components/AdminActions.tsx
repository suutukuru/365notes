"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { workTitle } from "@/lib/works";

/** 管理者だけに見せる：作品を非表示にする・消す・書き手に知らせる。できるかどうかはサーバが決める */
export function AdminActions({ work, onDone }: { work: { id: string; title: string; suspended?: boolean; departed?: boolean }; onDone: () => unknown }) {
  const [ask, setAsk] = useState<"hide" | "delete" | "tell" | null>(null);
  const [message, setMessage] = useState("");
  const [told, setTold] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = `/api/admin/works/${work.id}`;
  const open = (a: "hide" | "delete" | "tell") => {
    setMessage("");
    setTold(false);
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
      if (ask !== "tell") await onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const run = async () => {
    if (ask === "hide") return api("PUT", `${url}/suspension`, { message });
    if (ask === "delete") return api("DELETE", url, { confirm: true, message });
    await api("POST", `${url}/notices`, { message });
    setTold(true);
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
      <button type="button" className="btn btn--ghost btn--small" style={{ color: "var(--danger, var(--shu-ink))" }} onClick={() => open("delete")}>
        削除する
      </button>
      {!work.departed && (
        <button type="button" className="btn btn--ghost btn--small" onClick={() => open("tell")}>
          書き手に知らせる
        </button>
      )}
      {told && (
        <p className="muted small" role="status">
          お知らせを送りました
        </p>
      )}
      {!ask && error}
      {ask && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="admin-ask" onClick={close}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="admin-ask" className="sheet__title">
              『{workTitle(work)}』{{ hide: "を非表示にしますか", delete: "を削除しますか", tell: "の書き手に知らせる" }[ask]}
            </h2>
            {ask === "hide" ? (
              <p className="muted small">ほかの人から見えなくなります。書き手の文は消えず、あとから戻せます。</p>
            ) : ask === "tell" ? (
              <p className="muted small">書き手の「私」の「運営からのお知らせ」に届きます。返事は受け取れません。</p>
            ) : (
              <>
                <p className="muted small">書き手の手元からも、まだ公開していない日も含めて、すべて消えます。元には戻せません。迷うときは「非表示にする」を選んでください。</p>
                <label className="check">
                  <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                  元に戻せないことを確かめました
                </label>
              </>
            )}
            {!work.departed && (
              <label className="field">
                <span className="field__label">{ask === "tell" ? "伝えること" : "書き手へのひとこと（なくてもよい）"}</span>
                <textarea className="field__input" rows={3} maxLength={400} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={ask === "tell" ? "" : "理由など"} />
                {ask !== "tell" && <span className="field__hint">{ask === "hide" ? "非表示にした" : "削除した"}ことは、書かなくても書き手に知らせます。</span>}
              </label>
            )}
            {error}
            <div className="sheet__actions">
              <button
                type="button"
                className="btn btn--shu"
                disabled={busy || (ask === "delete" && !sure) || (ask === "tell" && !message.trim())}
                onClick={() => act(run)}
              >
                {{ hide: "非表示にする", delete: "削除する", tell: "送る" }[ask]}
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
