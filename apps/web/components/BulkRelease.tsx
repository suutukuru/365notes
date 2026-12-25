"use client";

import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { api, type OwnWork, type TocPart } from "@/lib/api";
import { useNeedsRegistration } from "@/lib/register";
import { sendLeftovers } from "@/lib/usePart";
import { workTitle } from "@/lib/works";
import { ShareLink } from "./ShareLink";

export type OwnTocPart = TocPart & { state: "written" | "released" | "changed"; revision: number };

/** まだ公開していないところを、まとめて公開する */
export function BulkRelease({ userId, work, parts, onDone, className = "text-btn" }: { userId: string; work: OwnWork; parts: OwnTocPart[]; onDone: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  // 日付と結びつけない作品では、公開したあとに書き足した続きのことが多いので、はじめから入れておく
  const [withChanged, setWithChanged] = useState(!work.dated);
  const [busy, setBusy] = useState(false);
  const registered = useNeedsRegistration();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ released: number; left: number } | null>(null);
  const fresh = parts.filter((p) => p.state === "written" && p.char_count > 0);
  const changed = parts.filter((p) => p.state === "changed" && p.char_count > 0);
  if (work.suspended || (!open && !fresh.length && !changed.length)) return null;

  const all = !fresh.length;
  const picked = [...fresh, ...(withChanged || all ? changed : [])];
  const close = () => {
    setOpen(false);
    setError(null);
    if (done) onDone();
    setDone(null);
  };
  const run = async () => {
    if (!registered({ to: `/w/${work.id}/toc`, why: "公開するには、登録と、書き手の名前が要ります。終わると、この本に戻ります。" })) return;
    setBusy(true);
    setError(null);
    try {
      // 送れていない文が残っていたら、先に送る。版が進んでいれば、いまの版で出す
      await sendLeftovers(userId).catch(() => {});
      const now = await api<{ parts: OwnTocPart[] }>("GET", `/api/me/works/${work.id}`);
      const days = new Set(picked.map((p) => p.day));
      const send = now.parts.filter((p) => days.has(p.day) && p.state !== "released" && p.char_count > 0).map(({ day, revision }) => ({ day, revision }));
      // 先に文を出してから作品を公開する（途中で失敗しても、出していない文が見えることはない）
      const r = send.length ? await api<{ released: number }>("POST", `/api/me/works/${work.id}/release`, { parts: send }) : { released: 0 };
      if (work.visibility === "private") await api("PATCH", `/api/me/works/${work.id}`, { visibility: "public" });
      setDone({ released: r.released, left: send.length - r.released });
    } catch {
      setError("公開できませんでした。通信を確かめて、もう一度お試しください");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {all ? (work.dated ? `直した${changed.length}日ぶんを入れかえる` : "書き足した分を公開する") : `まとめて公開する${work.dated ? `（${fresh.length}日ぶん）` : ""}`}
      </button>
      {/* 下の帯より手前に出すため、画面のいちばん外に置く */}
      {open && createPortal(
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="bulk-title" onClick={() => !busy && close()}>
          <div className={`sheet ${done ? "sheet--done" : "fade-in"}`} onClick={(e) => e.stopPropagation()}>
            {done ? (
              <>
                <span className="stamp" aria-hidden>
                  公開
                </span>
                <h2 id="bulk-title" className="sheet__title" role="status">
                  {work.dated ? `${done.released}日ぶんを公開しました` : "公開しました"}
                </h2>
                <p className="muted small">
                  『{workTitle(work)}』を、ほかの人が読めるようになりました。
                  {done.left > 0 && `${work.dated ? `${done.left}日ぶん` : "一部"}は、ちょうど別の端末で書き直されていたので、公開していません。`}
                </p>
                <div className="sheet__actions">
                  <button type="button" className="btn btn--primary btn--block" autoFocus onClick={close}>
                    閉じる
                  </button>
                  <ShareLink work={work} className="btn btn--ghost btn--block" />
                  <Link href={`/read/${work.id}`} className="btn btn--ghost btn--block">
                    読む人の画面で見る
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h2 id="bulk-title" className="sheet__title">
                  {work.dated ? `${picked.length}日ぶん` : all ? "公開したあとに書いた分" : "まだ公開していないところ"}を{all && work.dated ? "入れかえ" : "公開し"}ますか
                </h2>
                <p className="muted small">
                  {all
                    ? work.dated
                      ? "読む人に見えている文が、直した文に入れかわります。"
                      : "書き足したところや直したところが、読む人にも見えるようになります。"
                    : work.visibility === "private"
                      ? `『${workTitle(work)}』はまだ公開していません。公開すると、みんなの本棚に並びます。あとからやめることもできます。`
                      : `ほかの人が読めるようになります。あとから${work.dated ? "一日" : "一つ"}ずつ、やめることもできます。`}
                </p>
                {!all && changed.length > 0 && (
                  <label className="check">
                    <input type="checkbox" checked={withChanged} onChange={(e) => setWithChanged(e.target.checked)} />
                    {work.dated ? `公開したあとに直した${changed.length}日ぶんも、直した文に入れかえる` : "公開したあとに書き足した・直したところも、公開する"}
                  </label>
                )}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <div className="sheet__actions">
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={run}>
                    {busy ? "送っています" : all ? (work.dated ? "まとめて入れかえる" : "公開する") : "まとめて公開する"}
                  </button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={close}>
                    やめる
                  </button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
