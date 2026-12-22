"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** 退会：登録は消え、作品は残る。元に戻せないので、確かめの印を付けてから */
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
      <button type="button" className="text-btn" style={{ color: "var(--danger, var(--shu-ink))" }} onClick={() => setOpen(true)}>
        退会する
      </button>
      {open && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="withdraw-title" onClick={close}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="withdraw-title" className="sheet__title">
              退会しますか
            </h2>
            <p className="muted small">登録（名前・本をひらく鍵・復旧コードなど）が消えます。元には戻せません。同じユーザーIDは、もう使えなくなります。</p>
            <p className="muted small">
              <strong>作品は残ります。</strong>公開している作品は「退会した書き手」の作品として読まれ続け、非公開の作品はほかの利用者からは見えないまま残ります（片づけのために消すことがあります）。あなたの作品だという記録は残らないので、退会したあとは、直すことも消すこともできません。
            </p>
            <p className="muted small">
              消したい作品があるときは、先に<Link href="/works" className="inline-link">自分の本</Link>から消してください。手元に残したいときは、この画面の「バックアップ」で保存できます。
            </p>
            <label className="check">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              退会すると作品に手を入れられないことを確かめました
            </label>
            {failed && (
              <p className="error" role="alert">
                退会できませんでした。つながっているところで、もう一度お試しください。
              </p>
            )}
            <div className="sheet__actions">
              <button type="button" className="btn btn--shu" disabled={!sure || busy} onClick={withdraw}>
                {busy ? "手続きしています" : "退会する"}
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
