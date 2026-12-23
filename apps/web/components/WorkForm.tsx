"use client";

import { useState } from "react";
import { api, ApiError, createWork, type OwnWork, type Profile } from "@/lib/api";
import type { Direction, Visibility } from "@/lib/config";
import { todayIn } from "@/lib/dates";
import { forgetKept, useKept } from "@/lib/kept";
import { isSpan, startOk, type Span } from "@/lib/span";

import { DatedChoice, PeriodPick } from "./PeriodForm";

/** 作品をはじめる・表紙（題やあらすじ）を書き直す */
export function WorkForm({ userId, profile, work, onDone }: { userId: string; profile: Profile; work?: OwnWork; onDone: (w: OwnWork) => void }) {
  const today = todayIn(profile.timezone);
  const group = work ? null : "new:";
  // 新しい作品の入力は、ほかの画面を見て戻っても残しておく
  const [title, setTitle] = useKept(group && `${group}title`, work?.title ?? "");
  const [synopsis, setSynopsis] = useKept(group && `${group}synopsis`, work?.synopsis ?? "");
  const [dir, setDir] = useKept<Direction>(group && `${group}dir`, work?.writing_direction ?? profile.default_direction);
  const [period, setPeriod] = useKept<Span>(group && `${group}span`, "week", isSpan);
  const [start, setStart] = useKept(group && `${group}start`, today);
  const [dated, setDated] = useKept(group && `${group}dated`, false);
  const [vis, setVis] = useKept<Visibility>(group && `${group}vis`, "public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { title, synopsis, writing_direction: dir };
      const saved = work ? (await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, body)).work : await createWork(userId, { ...body, period, start, dated, visibility: vis });
      forgetKept("new:");
      onDone(saved);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "invalid_title" ? "題は40字までです" : code === "invalid_synopsis" ? "あらすじは400字までです" : code === "too_many_works" ? "これ以上は作品を増やせません" : err instanceof ApiError ? "保存できませんでした" : "つながっていないので、保存できませんでした。つながってから、もう一度押してください",
      );
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <label className="field">
        <span className="field__label">題</span>
        <input className="field__input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="無題" />
        <span className="field__hint">決まっていなければ空のままで。あとから変えられます。</span>
      </label>
      {!work && <PeriodPick span={period} start={start} today={today} onSpan={setPeriod} onStart={setStart} />}
      {!work && <DatedChoice dated={dated} onPick={setDated} />}
      <div className="field">
        <span className="field__label">本の向き</span>
        <div className="segmented" role="group" aria-label="本の向き">
          <button type="button" aria-pressed={dir === "vertical"} onClick={() => setDir("vertical")}>
            縦書き
          </button>
          <button type="button" aria-pressed={dir === "horizontal"} onClick={() => setDir("horizontal")}>
            横書き
          </button>
        </div>
        <span className="field__hint">はじめに開く向きです。読む人は、自分の見やすい向きに変えられます。書く画面は、いつも横書きです。</span>
      </div>
      {!work && (
        <div className="field">
          <span className="field__label">だれが読むか</span>
          <div className="segmented" role="group" aria-label="だれが読むか">
            <button type="button" aria-pressed={vis === "public"} onClick={() => setVis("public")}>
              公開
            </button>
            <button type="button" aria-pressed={vis === "private"} onClick={() => setVis("private")}>
              自分だけ
            </button>
          </div>
          <span className="field__hint">{vis === "public" ? "書いている途中の文は見えません。「公開する」を押したところだけが読まれます。" : "作品があることも、ほかの人には分かりません。あとから公開にできます。"}</span>
        </div>
      )}
      <label className="field">
        <span className="field__label">あらすじ（なくてもよい）</span>
        <textarea className="field__input" rows={4} value={synopsis} onChange={(e) => setSynopsis(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy || (!work && !startOk(start, today))}>
        {work ? "保存" : "書きはじめる"}
      </button>
    </form>
  );
}
