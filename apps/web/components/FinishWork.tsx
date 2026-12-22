"use client";

import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { api, type OwnWork } from "@/lib/api";
import { unitOf } from "@/lib/dates";
import { workTitle } from "@/lib/works";
import { BulkRelease, type OwnTocPart } from "./BulkRelease";

/** 書き終える・また書きはじめる */
export function FinishWork({ userId, work, parts, onChange }: { userId: string; work: OwnWork; parts: OwnTocPart[]; onChange: () => void }) {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const set = async (finished: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      await api("PATCH", `/api/me/works/${work.id}`, { finished });
      if (finished) setDone(true);
      else onChange();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setAsking(false);
    setFailed(false);
    if (done) onChange();
    setDone(false);
  };
  const error = failed && (
    <p className="error" role="alert">
      変えられませんでした。もう一度お試しください
    </p>
  );
  if (work.finished_at && !done)
    return (
      <>
        <button type="button" className="btn btn--ghost btn--block" disabled={busy} onClick={() => set(false)}>
          また書きはじめる
        </button>
        {error}
      </>
    );
  if (!work.written) return null;
  return (
    <>
      <button type="button" className="text-btn" onClick={() => setAsking(true)}>
        この作品を書き終える
      </button>
      {/* 下の帯より手前に出すため、画面のいちばん外に置く */}
      {asking && createPortal(
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="finish-title" onClick={close}>
          <div className={`sheet ${done ? "sheet--done" : "fade-in"}`} onClick={(e) => e.stopPropagation()}>
            {done ? (
              <>
                <span className="stamp" aria-hidden>
                  完結
                </span>
                <h2 id="finish-title" className="sheet__title" role="status">
                  『{workTitle(work)}』を書き終えました
                </h2>
                <p className="muted small">
                  {work.written}
                  {unitOf(work)}、{work.chars.toLocaleString()}字。おつかれさまでした。
                </p>
                <div className="sheet__actions">
                  <Link href={`/w/${work.id}/1`} className="btn btn--primary btn--block">
                    はじめから読む
                  </Link>
                  <BulkRelease userId={userId} work={work} parts={parts} onDone={close} className="btn btn--ghost btn--block" />
                  <button type="button" className="btn btn--ghost btn--block" onClick={close}>
                    閉じる
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="finish-title" className="sheet__title">
                  『{workTitle(work)}』を書き終えますか
                </h2>
                <p className="muted small">作品に「完結」と付きます。文はあとからでも直せて、いつでもまた書きはじめられます。</p>
                {error}
                <div className="sheet__actions">
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={() => set(true)}>
                    書き終える
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={close}>
                    まだ書く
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
