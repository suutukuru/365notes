"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "@/lib/api";
import { addDays, dayOfYear, daysOfYear, kanjiMonthDay, kanjiYear, weekday } from "@/lib/dates";
import type { Direction } from "@/lib/config";

/** 書いた頁の頭（本人のものだけ。サーバが本人にだけ返す） */
interface Glimpse {
  date: string;
  text: string;
  writing_direction: Direction;
}
type Sheet = { date: string; text: string; direction: Direction };

const MAX_SHEETS = 9; // これより多いと一枚が速すぎて、文字がちらっとも見えない
const COVER_MS = 620; // 表紙が開く
const FLIP_MS = 420; // 一枚がめくれる
const FADE_MS = 220; // 本物の頁へ溶ける
const WAIT_MS = 600; // 文字を待つ上限。間に合わなければ日付だけでめくる

let played = false; // アプリを開いたとき一度だけ（タブを行き来しても繰り返さない）

export function shouldPlayOpening(): boolean {
  return !played && typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** めくる枚数：元日は 0（表紙を開けばその頁）、年末に近いほど多い */
export function sheetCount(today: string): number {
  const passed = dayOfYear(today) - 1;
  return Math.min(passed, 2 + Math.round((passed / 365) * (MAX_SHEETS - 2)));
}

/** 書いた頁を優先して入れ、足りない分は元日から昨日までの日付で均等に埋める */
export function buildSheets(today: string, glimpses: Glimpse[], fallback: Direction): Sheet[] {
  const n = sheetCount(today);
  const passed = dayOfYear(today) - 1;
  const jan1 = `${today.slice(0, 4)}-01-01`;
  const byDate = new Map<string, Sheet>();
  const g = Math.min(n, glimpses.length);
  for (let i = 0; i < g; i++) {
    const p = glimpses[Math.floor(((i + 1) * glimpses.length) / g) - 1]!;
    byDate.set(p.date, { date: p.date, text: p.text, direction: p.writing_direction });
  }
  for (let i = 0; i < n && byDate.size < n; i++) {
    let d = Math.floor((i * passed) / n);
    while (byDate.has(addDays(jan1, d))) d = (d + 1) % passed;
    const date = addDays(jan1, d);
    byDate.set(date, { date, text: "", direction: fallback });
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** 閉じた本が開き、元日から今日までの頁がめくれて、今日の頁で止まる。さわると飛ばせる */
export function BookOpening({ today: initialToday, binding, onDone }: { today: string; binding: Direction; onDone: () => void }) {
  const [today] = useState(initialToday);
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let live = true;
    const start = (g: Glimpse[]) => {
      if (!live) return;
      live = false;
      played = true;
      setSheets(buildSheets(today, g, binding));
    };
    const limit = setTimeout(() => start([]), WAIT_MS);
    // 閉じた表紙がひと呼吸見えてから開く
    const breath = new Promise((r) => setTimeout(r, 300));
    Promise.all([api<{ pages: Glimpse[] }>("GET", `/api/me/glimpses/${today}`), breath])
      .then(([r]) => start(r.pages))
      .catch(() => {});
    return () => {
      live = false;
      clearTimeout(limit);
    };
  }, [today, binding]);

  // はじめと終わりはゆっくり、途中は速く。年末の9枚でも、開きはじめからめくり終わりまで 1.7 秒ほど
  const delays = useMemo(() => {
    const n = sheets?.length ?? 0;
    const span = n < 2 ? 0 : 160 + n * 80;
    return Array.from({ length: n }, (_, i) => {
      const t = n < 2 ? 0 : i / (n - 1);
      return COVER_MS * 0.6 + span * (0.5 - Math.asin(1 - 2 * t) / Math.PI);
    });
  }, [sheets]);

  useEffect(() => {
    if (!sheets) return;
    const end = delays.length ? Math.max(COVER_MS, delays[delays.length - 1]! + FLIP_MS) : COVER_MS;
    const a = setTimeout(() => setLeaving(true), end);
    const b = setTimeout(() => done.current(), end + FADE_MS);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [sheets, delays]);

  const n = sheets?.length ?? 0;
  return (
    <div
      className={`opening opening--${binding} ${sheets ? "is-open" : ""} ${leaving ? "is-leaving" : ""}`}
      style={{ "--cover-ms": `${COVER_MS}ms`, "--flip-ms": `${FLIP_MS}ms`, "--fade-ms": `${FADE_MS}ms` } as CSSProperties}
      onClick={() => {
        played = true;
        onDone();
      }}
      aria-hidden
    >
      <div className="opening__book">
        <SheetFace sheet={{ date: today, text: "", direction: binding }} />
        {sheets?.map((s, i) => (
          <SheetFace key={s.date} sheet={s} turning style={{ zIndex: n - i, animationDelay: `${delays[i]}ms` }} />
        ))}
        <div className="opening__cover" style={{ zIndex: n + 1 }}>
          <span className="opening__label">{kanjiYear(Number(today.slice(0, 4)))}年</span>
        </div>
      </div>
    </div>
  );
}

function SheetFace({ sheet, turning, style }: { sheet: Sheet; turning?: boolean; style?: CSSProperties }) {
  const vertical = sheet.direction === "vertical";
  return (
    <div className={`opening__sheet ${turning ? "is-turning" : ""}`} style={style}>
      <div className={`leaf ${vertical ? "leaf--vertical" : ""}`}>
        <div className="leaf__head">
          <span className="leaf__date">{kanjiMonthDay(sheet.date)}</span>
          <span className="leaf__sub">{weekday(sheet.date)}曜日</span>
        </div>
        <div className={`prose opening__text ${vertical ? "prose--vertical" : ""}`}>{sheet.text}</div>
      </div>
      <span className="opening__folio">
        {dayOfYear(sheet.date)} ／ {daysOfYear(Number(sheet.date.slice(0, 4)))}
      </span>
    </div>
  );
}
