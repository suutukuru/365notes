"use client";

import { useState } from "react";
import { api, ApiError, type OwnWork, type Profile } from "@/lib/api";
import { addDays, monthDay, parts, todayIn } from "@/lib/dates";
import { dirtyPages } from "@/lib/draftStore";
import { lastDate, SPANS, spanOf, START_MIN, startMax, startOk, type Span } from "@/lib/span";
import { sendLeftovers } from "@/lib/usePart";

/** 作品の長さ。compact は、はじめての画面で一行に並べる形 */
export function SpanChoice({ span, onPick, compact = false }: { span: Span; onPick: (s: Span) => void; compact?: boolean }) {
  if (compact)
    return (
      <div className="span-start">
        <div className="segmented" role="group" aria-label="本の長さ">
          {SPANS.map((s) => (
            <button key={s.id} type="button" aria-pressed={span === s.id} onClick={() => onPick(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="faint small">{SPANS.find((s) => s.id === span)!.hint}</p>
      </div>
    );
  return (
    <div className="field">
      <span className="field__label" id="span-label">
        長さ
      </span>
      <div className="choices" role="radiogroup" aria-labelledby="span-label">
        {SPANS.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={span === s.id} className="choice" onClick={() => onPick(s.id)}>
            <span>{s.label}</span>
            <small>{s.hint}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 長さと、はじめの日 */
export function PeriodPick({ span, start, today, onSpan, onStart }: { span: Span; start: string; today: string; onSpan: (s: Span) => void; onStart: (d: string) => void }) {
  return (
    <>
      <SpanChoice span={span} onPick={onSpan} />
      <label className="field">
        <span className="field__label">はじめの日</span>
        <input type="date" className="field__input" value={start} min={START_MIN} max={startMax(today)} onChange={(e) => onStart(e.target.value)} />
        <span className="field__hint">
          {startOk(start, today) ? `${start === today ? "今日" : fullDate(start)}から、${fullDate(lastDate(start, span))}まで。あとから変えられます。` : `${START_MIN.slice(0, 4)}年から来年の終わりまでの日を選んでください。`}
        </span>
      </label>
    </>
  );
}

/** 日付と結びつけるかどうか */
export function DatedChoice({ dated, onPick }: { dated: boolean; onPick: (v: boolean) => void }) {
  return (
    <div className="field">
      <span className="field__label" id="dated-label">
        日付との結びつき
      </span>
      <div className="choices" role="radiogroup" aria-labelledby="dated-label">
        <button type="button" role="radio" aria-checked={!dated} className="choice" onClick={() => onPick(false)}>
          <span>結びつけない</span>
          <small>好きなときに書いて、好きなところで区切る</small>
        </button>
        <button type="button" role="radio" aria-checked={dated} className="choice" onClick={() => onPick(true)}>
          <span>結びつける</span>
          <small>一日が一ページ。日記のように書く本に</small>
        </button>
      </div>
    </div>
  );
}

const fullDate = (d: string) => `${parts(d).y}年${monthDay(d)}`;

/** はじめたあとで、期間と日付との結びつきを変える */
export function PeriodForm({ userId, profile, work: initial }: { userId: string; profile: Profile; work: OwnWork }) {
  const [work, setWork] = useState(initial);
  const today = todayIn(profile.timezone);
  const [open, setOpen] = useState(false);
  const [span, setSpan] = useState(spanOf(work.days));
  const [start, setStart] = useState(work.start_date);
  const [dated, setDated] = useState(!!work.dated);
  const [busy, setBusy] = useState(false);
  const moved = span !== spanOf(work.days) || start !== work.start_date;
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      // 番号が変わるので、この端末に残っている文を先に送りきる
      await sendLeftovers(userId).catch(() => {});
      if (dirtyPages(userId).some((p) => p.startsWith(`${work.id}:`))) return setNote({ text: "まだ保存できていない文があります。つながっているところで、もう一度お試しください", bad: true });
      const r = await api<{ work: OwnWork }>("PUT", `/api/me/works/${work.id}/period`, {
        dated,
        ...(moved ? { period: span, start } : {}),
      });
      setWork(r.work);
      setOpen(false);
      setNote({ text: "変えました。書いた文は、そのまま残っています", bad: false });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setNote({
        text:
          code === "parts_outside"
            ? "この期間だと、書いた文が期間の外に出てしまいます。長くするか、はじめの日を早くするか、「結びつけない」にしてください"
            : code === "invalid_start_date"
              ? "その日からは、はじめられません"
              : "変えられませんでした。もう一度お試しください",
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="section-title">期間と日付</h2>
      <p className="small">
        {fullDate(work.start_date)}から{fullDate(addDays(work.start_date, work.days - 1))}まで・{work.dated ? "一日が一ページ" : "日付とは結びつけない"}
      </p>
      {!open ? (
        <button type="button" className="btn btn--ghost" onClick={() => (setOpen(true), setNote(null))}>
          変える
        </button>
      ) : (
        <>
          <PeriodPick span={span} start={start} today={today} onSpan={setSpan} onStart={setStart} />
          <DatedChoice dated={dated} onPick={setDated} />
          <p className="field__hint">
            {dated && work.dated
              ? "書いた日付はそのままで、「第何日」の数だけが変わります。"
              : dated
                ? "書いた順に、第1日、第2日になります。"
                : work.dated
                  ? "書かなかった日を詰めて、書いた順に並べます。文は変わりません。"
                  : "期間は、いまどのあたりかの目安です。書いた文には関わりません。"}
          </p>
          <div className="row-actions">
            <button type="button" className="btn btn--primary" disabled={busy || !startOk(start, today) || (!moved && dated === !!work.dated)} onClick={save}>
              {busy ? "変えています" : "この期間にする"}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (setOpen(false), setNote(null), setSpan(spanOf(work.days)), setStart(work.start_date), setDated(!!work.dated))}>
              やめる
            </button>
          </div>
        </>
      )}
      {note && (
        <p className={note.bad ? "error" : "field__hint"} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}
      {!work.finished_at && work.written > 0 && open && <p className="field__hint">いま{work.dated ? `${work.written}日ぶん、` : ""}{work.chars.toLocaleString()}字書いてあります。</p>}
    </>
  );
}
