"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { api, type OwnWork } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays } from "@/lib/dates";
import { excerptText } from "@/lib/typeset";
import { directionOf, typeVars, useView } from "@/lib/view";
import { coverColor, workTitle } from "@/lib/works";
import { pageHeading } from "./PageHeading";

/** 書いた頁の頭（本人のものだけ。サーバが本人にだけ返す） */
type Glimpse = { day: number; text: string };

const MAX_SHEETS = 9; // これより多いと一枚が速すぎて、文字がちらっとも見えない
const COVER_MS = 620; // 表紙が開く
const FLIP_MS = 420; // 一枚がめくれる
const FADE_MS = 220; // 本物の頁へ溶ける
const WAIT_MS = 400; // さわってから文字を待つ上限。間に合わなければ日付だけでめくる

const played = new Set<string>(); // 作品ごとに、アプリを開いたとき一度だけ（タブを行き来しても繰り返さない）

export function shouldPlayOpening(workId: string): boolean {
  return !played.has(workId) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** めくる枚数：第1日は 0（表紙を開けばその頁）、終わりに近いほど多い */
export function sheetCount(today: number, days: number): number {
  const passed = today - 1;
  return Math.min(passed, 2 + Math.round((passed / days) * (MAX_SHEETS - 2)));
}

/** 書いた頁を優先して入れ、足りない分は第1日から前の日までで均等に埋める */
export function buildSheets(today: number, days: number, glimpses: Glimpse[]): Glimpse[] {
  const n = sheetCount(today, days);
  const passed = today - 1;
  const byDay = new Map<number, Glimpse>();
  const g = Math.min(n, glimpses.length);
  for (let i = 0; i < g; i++) {
    const p = glimpses[Math.floor(((i + 1) * glimpses.length) / g) - 1]!;
    byDay.set(p.day, p);
  }
  for (let i = 0; i < n && byDay.size < n; i++) {
    let d = Math.floor((i * passed) / n);
    while (byDay.has(d + 1)) d = (d + 1) % passed;
    byDay.set(d + 1, { day: d + 1, text: "" });
  }
  return [...byDay.values()].sort((a, b) => a.day - b.day);
}

/**
 * 閉じた本が置いてあり、さわると開く。第1日から今日までの頁がめくれて、今日の頁で止まる。
 * めくれている途中でもう一度さわると飛ばせる。
 */
export function BookOpening({
  work,
  today: liveToday,
  auto,
  onOpen,
  onDone,
}: {
  work: OwnWork;
  today: number;
  /** さわるのを待たずに開く（棚から表紙をさわって来たとき） */
  auto: boolean;
  /** 開きはじめたとき。閉じたまま日付が変わっていることもあるので、開く日を渡す */
  onOpen: (day: number) => void;
  onDone: () => void;
}) {
  const view = useView();
  const binding = directionOf(view, work.writing_direction);
  const [opened, setOpened] = useState<{ day: number; sheets: Glimpse[] } | null>(null);
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const today = opened?.day ?? liveToday;
  const sheets = opened?.sheets ?? null;

  // ちらっと見せる文字は、閉じているあいだに取っておく
  const glimpses = useRef<Promise<Glimpse[]>>(Promise.resolve([]));
  useEffect(() => {
    glimpses.current = api<{ pages: Glimpse[] }>("GET", `/api/me/works/${work.id}/glimpses/${liveToday}`)
      .then((r) => r.pages)
      .catch(() => []);
  }, [work.id, liveToday]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const open = async () => {
    if (touched) return onDone(); // 二度目は飛ばす
    setTouched(true);
    played.add(work.id);
    const day = liveToday;
    onOpen(day);
    const limit = new Promise<Glimpse[]>((r) => setTimeout(() => r([]), WAIT_MS));
    const g = await Promise.race([glimpses.current, limit]);
    if (alive.current) setOpened({ day, sheets: buildSheets(day, work.days, g) });
  };
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => void openRef.current(), 250); // 閉じた表紙がひと呼吸見えてから
    return () => clearTimeout(t);
  }, [auto]);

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
      style={{ ...typeVars(view, null), "--cover-ms": `${COVER_MS}ms`, "--flip-ms": `${FLIP_MS}ms`, "--fade-ms": `${FADE_MS}ms`,
        "--c": coverColor(work.id),
        // 本の厚み：書いた字数が文庫本一冊ぶんに近づくほど厚くなる
        "--thick": `${(2 + 16 * Math.min(1, work.chars / CONFIG.bookChars)).toFixed(1)}px`,
      } as CSSProperties}
      onClick={open}
    >
      <div className="opening__book" aria-hidden>
        <div className="opening__block" />
        <SheetFace work={work} sheet={{ day: today, text: "" }} />
        {sheets?.map((p, i) => (
          <SheetFace key={p.day} work={work} sheet={p} turning style={{ zIndex: n - i, animationDelay: `${delays[i]}ms` }} />
        ))}
        <div className="opening__cover" style={{ zIndex: n + 1 }}>
          <span className="opening__label">{workTitle(work)}</span>
        </div>
      </div>
      {!auto && (
        <Link href="/works" className={`opening__others ${touched ? "is-gone" : ""}`} onClick={(e) => e.stopPropagation()}>
          作品をえらぶ
        </Link>
      )}
      {/* 画面のどこをさわっても開く。ボタンはキーボードと読み上げのため（押すと外側の onClick に届く） */}
      <button type="button" className={`opening__hint ${touched || auto ? "is-gone" : ""}`} aria-label={touched ? "演出を飛ばす" : undefined}>
        本を開く
      </button>
    </div>
  );
}

function SheetFace({ work, sheet, turning, style }: { work: OwnWork; sheet: Glimpse; turning?: boolean; style?: CSSProperties }) {
  const direction = directionOf(useView(), work.writing_direction);
  const vertical = direction === "vertical";
  return (
    <div className={`opening__sheet ${turning ? "is-turning" : ""}`} style={style}>
      <div className={`opening__type ${vertical ? "is-v" : ""}`}>
        <div className="sheet-head">{pageHeading({ heading: work.heading, day: sheet.day, date: addDays(work.start_date, sheet.day - 1), direction })}</div>
        <div className="opening__text">
          {excerptText(sheet.text)
            .split("\n")
            .map((l, i) => (
              <p key={i} className={work.indent && !/^[\s「『（]/.test(l) ? "is-indent" : undefined}>
                {l || "\u00a0"}
              </p>
            ))}
        </div>
      </div>
    </div>
  );
}
