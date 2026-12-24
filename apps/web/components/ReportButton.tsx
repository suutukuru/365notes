"use client";

import { useState } from "react";
import { api, ApiError, type TocPart } from "@/lib/api";
import { excerptText } from "@/lib/typeset";
import { useNeedsRegistration } from "@/lib/register";
import { REASONS } from "@/lib/reports";
import { useSession } from "@/lib/session";

/** 作品の扉のいちばん下：この作品を運営に知らせる。書き手には伝わらない */
export function ReportButton({ workId, authorHandle, parts, dated }: { workId: string; authorHandle: string | null; parts: TocPart[]; dated: number }) {
  const { status, guest, profile } = useSession();
  const registered = useNeedsRegistration();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  if (profile && profile.handle === authorHandle) return null;

  const close = () => {
    setOpen(false);
    setSent(false);
    setError(null);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/api/me/reports/${workId}`, { reason, day: day ? Number(day) : null, note });
      setSent(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.status : 0;
      setError(code === 404 ? "この作品は、もう公開されていません" : code === 429 ? "一日に送れる数を超えました。明日またお知らせください" : "送れませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="text-btn report-btn" onClick={() => setOpen(true)}>
        この作品を通報する
      </button>
      {open && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={close}>
          <div className="sheet fade-in" style={{ overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            {sent ? (
              <>
                <h2 id="report-title" className="sheet__title" role="status">
                  お知らせを受け取りました
                </h2>
                <p className="muted small">運営が確かめます。あなたが知らせたことは、書き手には伝わりません。</p>
                <div className="sheet__actions">
                  <button type="button" className="btn btn--primary btn--block" onClick={close}>
                    閉じる
                  </button>
                </div>
              </>
            ) : status !== "authenticated" || guest ? (
              <>
                <h2 id="report-title" className="sheet__title">
                  この作品を通報する
                </h2>
                <p className="muted small">いたずらを防ぐため、通報には登録が要ります。</p>
                <div className="sheet__actions">
                  <button type="button" className="btn btn--primary" onClick={() => registered({ to: `/read/${workId}`, why: "通報には、登録が要ります。終わると、元の作品に戻ります。" }, false)}>
                    登録へすすむ
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={close}>
                    やめる
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={send}>
                <h2 id="report-title" className="sheet__title">
                  この作品を通報する
                </h2>
                <p className="muted small">書き手には伝わりません。</p>
                <fieldset className="reasons">
                  <legend className="field__label">理由</legend>
                  {REASONS.map(([k, label]) => (
                    <label key={k}>
                      <input type="radio" name="reason" value={k} checked={reason === k} onChange={() => setReason(k)} />
                      {label}
                    </label>
                  ))}
                </fieldset>
                <label className="field">
                  <span className="field__label">どこが</span>
                  <select className="field__input" value={day} onChange={(e) => setDay(e.target.value)}>
                    <option value="">作品ぜんたい</option>
                    {parts.map((p) => (
                      <option key={p.day} value={p.day}>
                        {dated ? `第${p.day}日` : `「${Array.from(excerptText(p.opening).trim().split("\n")[0] ?? "").slice(0, 16).join("")}」のところ`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field__label">くわしく（なくてもよい）</span>
                  <textarea className="field__input" rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <div className="sheet__actions">
                  <button type="submit" className="btn btn--primary" disabled={busy || !reason}>
                    {busy ? "送っています" : "通報する"}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={close}>
                    やめる
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
