"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** 退会：元に戻せないので、何が消えるかを見せ、確かめの印を付けてから */
export function Withdraw() {
  const { signOut } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    if (busy) return;
    setOpen(false);
    setSure(false);
    setFailed(false);
  };
  const withdraw = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api("DELETE", "/api/me", { confirm: true });
    } catch {
      setBusy(false);
      return setFailed(true);
    }
    await signOut().catch(() => {}); // 登録はもうない。この端末に残っているものを片づける
    router.replace("/");
  };
  return (
    <>
      <button type="button" className="text-btn" style={{ color: "var(--shu-ink)" }} onClick={() => setOpen(true)}>
        退会する
      </button>
      {open && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="withdraw-title" onClick={close}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="withdraw-title" className="sheet__title">
              退会しますか
            </h2>
            <p className="muted small">登録と、書いた作品がすべて消えます。公開していた作品も読めなくなります。元には戻せません。</p>
            <p className="muted small">作品を残したいときは、先にこの画面の「バックアップ」で保存してください。同じユーザーIDは、もう使えなくなります。</p>
            <label className="check">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              すべて消えることを確かめました
            </label>
            {failed && (
              <p className="error" role="alert">
                退会できませんでした。つながっているところで、もう一度お試しください。
              </p>
            )}
            <div className="sheet__actions">
              <button type="button" className="btn btn--shu" disabled={!sure || busy} onClick={withdraw}>
                {busy ? "消しています" : "すべて消して退会する"}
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
