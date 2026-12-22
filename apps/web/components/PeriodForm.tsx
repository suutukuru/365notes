"use client";

import { useState } from "react";
import { api, ApiError, type OwnWork, type Profile } from "@/lib/api";
import { addDays, monthDay, parts, todayIn, unitOf } from "@/lib/dates";
import { dirtyPages } from "@/lib/draftStore";
import { sendLeftovers } from "@/lib/usePart";

export type Period = "from_today" | "this_year" | "next_year";
/** API に渡す形 */
export const periodBody = (p: Period, y: number) => (p === "from_today" ? { period: "from_today" } : { period: "calendar", year: p === "this_year" ? y : y + 1 });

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
          <small>第1回、第2回と、好きなところで区切る</small>
        </button>
        <button type="button" role="radio" aria-checked={dated} className="choice" onClick={() => onPick(true)}>
          <span>結びつける</span>
          <small>一日が一頁。日記のように書く作品に</small>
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
  const { y, m } = parts(today);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<"keep" | "from_date" | "this_year" | "next_year">("keep");
  const [start, setStart] = useState(work.start_date);
  const [dated, setDated] = useState(!!work.dated);
  const [busy, setBusy] = useState(false);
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
        ...(pick === "keep" ? {} : pick === "from_date" ? { period: "from_date", start } : periodBody(pick, y)),
      });
      setWork(r.work);
      setPick("keep");
      setOpen(false);
      setNote({ text: "変えました。書いた文は、そのまま残っています", bad: false });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setNote({
        text:
          code === "parts_outside"
            ? "この期間だと、書いた文が期間の外に出てしまいます。もっと早い日からにするか、「結びつけない」にしてください"
            : code === "invalid_start_date"
              ? "その日からは、はじめられません"
              : "変えられませんでした。もう一度お試しください",
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const option = (id: typeof pick, label: string, hint: string) => (
    <button key={id} type="button" role="radio" aria-checked={pick === id} className="choice" onClick={() => setPick(id)}>
      <span>{label}</span>
      <small>{hint}</small>
    </button>
  );
  return (
    <>
      <h2 className="section-title">期間と日付</h2>
      <p className="small">
        {fullDate(work.start_date)}から{fullDate(addDays(work.start_date, work.days - 1))}まで・{work.dated ? "一日が一頁" : "日付とは結びつけない"}
      </p>
      {!open ? (
        <button type="button" className="btn btn--ghost" onClick={() => (setOpen(true), setNote(null))}>
          変える
        </button>
      ) : (
        <>
          <div className="field">
            <span className="field__label" id="period-label">
              期間
            </span>
            <div className="choices" role="radiogroup" aria-labelledby="period-label">
              {option("keep", "いまのまま", `${monthDay(work.start_date)}から`)}
              {option("from_date", "はじめの日を選ぶ", "そこから365日")}
              {option("this_year", `${y}年の一年`, "1月1日から12月31日まで")}
              {m >= 11 && option("next_year", `${y + 1}年の一年`, "来年の1月1日から")}
            </div>
            {pick === "from_date" && <input type="date" className="field__input" style={{ marginTop: "0.6rem" }} aria-label="はじめの日" value={start} min="2020-01-01" max={`${y + 1}-01-01`} onChange={(e) => setStart(e.target.value)} />}
          </div>
          <DatedChoice dated={dated} onPick={setDated} />
          <p className="field__hint">
            {dated && work.dated
              ? "書いた日付はそのままで、「第何日」の数だけが変わります。"
              : dated
                ? "第1回が第1日、第2回が第2日になります。"
                : work.dated
                  ? "書かなかった日を詰めて、第1回から番号を振り直します。文は変わりません。"
                  : "期間は、365日のどのあたりかの目安です。書いた文には関わりません。"}
          </p>
          <div className="row-actions">
            <button type="button" className="btn btn--primary" disabled={busy || (pick === "from_date" && !start) || (pick === "keep" && dated === !!work.dated)} onClick={save}>
              {busy ? "変えています" : "この期間にする"}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => (setOpen(false), setNote(null), setPick("keep"), setDated(!!work.dated))}>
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
      {!work.finished_at && work.written > 0 && open && <p className="field__hint">いま{work.written}{unitOf(work)}ぶん書いてあります。</p>}
    </>
  );
}
