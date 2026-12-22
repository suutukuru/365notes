"use client";

import { useState } from "react";
import { api, ApiError, type OwnWork, type Profile } from "@/lib/api";
import type { Direction } from "@/lib/config";
import { monthDay, parts, todayIn } from "@/lib/dates";

import { DatedChoice, periodBody, type Period } from "./PeriodForm";

/** 作品をはじめる・表紙（題やあらすじ）を書き直す */
export function WorkForm({ profile, work, onDone }: { profile: Profile; work?: OwnWork; onDone: (w: OwnWork) => void }) {
  const today = todayIn(profile.timezone);
  const { y, m } = parts(today);
  const [title, setTitle] = useState(work?.title ?? "");
  const [synopsis, setSynopsis] = useState(work?.synopsis ?? "");
  const [dir, setDir] = useState<Direction>(work?.writing_direction ?? profile.default_direction);
  const [period, setPeriod] = useState<Period>("from_today");
  const [dated, setDated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const periods = [
    { id: "from_today" as const, label: "今日から365日", hint: `${monthDay(today)}から` },
    { id: "this_year" as const, label: `${y}年の一年`, hint: "1月1日から12月31日まで" },
    // 年の終わりには、来年の作品も用意できる
    ...(m >= 11 ? [{ id: "next_year" as const, label: `${y + 1}年の一年`, hint: "来年の1月1日にはじまる" }] : []),
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { title, synopsis, writing_direction: dir };
      const r = work
        ? await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, body)
        : await api<{ work: OwnWork }>("POST", "/api/me/works", {
            ...body,
            ...periodBody(period, y),
            dated,
          });
      onDone(r.work);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "invalid_title" ? "題は40字までです" : code === "invalid_synopsis" ? "あらすじは400字までです" : code === "too_many_works" ? "これ以上は作品を増やせません" : "保存できませんでした",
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
      {!work && (
        <div className="field">
          <span className="field__label" id="period-label">
            いつから書く
          </span>
          <div className="choices" role="radiogroup" aria-labelledby="period-label">
            {periods.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={period === p.id} className="choice" onClick={() => setPeriod(p.id)}>
                <span>{p.label}</span>
                <small>{p.hint}</small>
              </button>
            ))}
          </div>
          <span className="field__hint">あとから変えられます。</span>
        </div>
      )}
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
        <span className="field__hint">はじめに開く向きです。読む人は、自分の見やすい向きに変えられます。書く向きは別に選べます。</span>
      </div>
      <label className="field">
        <span className="field__label">あらすじ（なくてもよい）</span>
        <textarea className="field__input" rows={4} value={synopsis} onChange={(e) => setSynopsis(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
        {work ? "保存" : "書きはじめる"}
      </button>
    </form>
  );
}
