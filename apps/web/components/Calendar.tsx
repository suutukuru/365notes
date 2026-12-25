"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CONFIG } from "@/lib/config";
import { daysInMonth, iso, WEEK_LABELS } from "@/lib/dates";
import { Chevron } from "./Chevron";

/** 升目に入る字数の書き方：1,234 / 1.2万 */
export const amountText = (n: number) => (n >= 10_000 ? `${Math.floor(n / 1000) / 10}万` : n.toLocaleString());
/** 濃さは三段。目安の一日ぶんを書いたら、いちばん濃く */
const level = (n: number) => (n <= 0 ? 0 : n < CONFIG.dailyChars / 3 ? 1 : n < CONFIG.dailyChars ? 2 : 3);

/** 月ごとの暦（書き手本人用）。書いた日に、その日の字数を出す。多く書いた日ほど濃い */
export function Calendar({
  month: ym,
  min,
  max,
  onMonthChange,
  amounts,
  released,
  hrefFor,
  today,
  picked,
  onPick,
}: {
  /** YYYY-MM */
  month: string;
  /** この範囲の月だけをめくれる */
  min: string;
  max: string;
  onMonthChange: (ym: string) => void;
  /** その日に書いた字数。0以下は、書き直しただけの日 */
  amounts: Map<string, number>;
  /** 公開した日（一日が一頁の作品だけ） */
  released?: Set<string>;
  hrefFor?: (date: string) => string | null;
  today: string;
  picked?: string | null;
  onPick?: (date: string) => void;
}) {
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  const step = (d: 1 | -1) => new Date(Date.UTC(year, month - 1 + d, 1)).toISOString().slice(0, 7);
  const prev = step(-1) >= min.slice(0, 7) ? step(-1) : null;
  const next = step(1) <= max.slice(0, 7) ? step(1) : null;
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const n = daysInMonth(year, month);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  /** 書いた日数と字数。「2026-12」なら月、「2026-」なら年の合計 */
  const sumOf = (head: string) => {
    let days = 0;
    let chars = 0;
    for (const [d, c] of amounts) if (d.startsWith(head)) (days++, (chars += c));
    return { days, chars };
  };
  const sumText = (head: string) => {
    const { days, chars } = sumOf(head);
    return days ? `${days}日${chars > 0 ? `・${head.length > 5 ? chars.toLocaleString() : amountText(chars)}字` : ""}` : "";
  };

  /** 年と月を選んでいるあいだの、見ている年。選んでいなければ null */
  const [shownYear, setShownYear] = useState<number | null>(null);
  const go = (to: string | null) => (to ? () => onMonthChange(to) : null);
  const goYear = (y: number) => (y >= Number(min.slice(0, 4)) && y <= Number(max.slice(0, 4)) ? () => setShownYear(y) : null);
  const back = shownYear === null ? go(prev) : goYear(shownYear - 1);
  const forward = shownYear === null ? go(next) : goYear(shownYear + 1);

  // 横スワイプで月送り
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div className="panel cal">
      <div className="cal__head">
        <h2 className="cal__title">
          <button type="button" className="cal__pick" aria-expanded={shownYear !== null} aria-label={`${year}年${month}月。年と月を選ぶ`} onClick={() => setShownYear(shownYear === null ? year : null)}>
            <span className="cal__title-year">{shownYear === null ? `${year}年` : "月を選ぶ"}</span>
            <span className="cal__title-row">
              <span className="cal__title-month">{shownYear === null ? `${month}月` : `${shownYear}年`}</span>
              <span className="cal__caret" aria-hidden />
              <span className="cal__sum">{sumText(shownYear === null ? ym : `${shownYear}-`)}</span>
            </span>
          </button>
        </h2>
        <div className="cal__arrows">
          <button type="button" className="cal__arrow" onClick={back ?? undefined} disabled={!back} aria-label={shownYear === null ? "前の月" : "前の年"}>
            <Chevron left />
          </button>
          <button type="button" className="cal__arrow" onClick={forward ?? undefined} disabled={!forward} aria-label={shownYear === null ? "次の月" : "次の年"}>
            <Chevron left={false} />
          </button>
        </div>
      </div>

      <div className="cal__body">
        {shownYear !== null && (
          <div className="cal__months" role="group" aria-label={`${shownYear}年の月`}>
            {Array.from({ length: 12 }, (_, i) => {
              const m = `${shownYear}-${String(i + 1).padStart(2, "0")}`;
              const { days, chars } = sumOf(m);
              return (
                <button
                  key={m}
                  type="button"
                  className={`cal__month ${days ? "is-written" : ""}`}
                  aria-pressed={m === ym}
                  aria-label={`${i + 1}月${days ? `、${sumText(m)}` : ""}`}
                  disabled={m < min.slice(0, 7) || m > max.slice(0, 7)}
                  onClick={() => {
                    setShownYear(null);
                    if (m !== ym) onMonthChange(m);
                  }}
                >
                  {i + 1}月<small>{chars > 0 ? `${amountText(chars)}字` : days ? `${days}日` : ""}</small>
                </button>
              );
            })}
          </div>
        )}
        <div
          className="cal__grid"
          role="grid"
          inert={shownYear !== null}
          onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={(e) => {
            const s = start.current;
            start.current = null;
            if (!s) return;
            const dx = e.clientX - s.x;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) {
              const to = dx < 0 ? next : prev;
              if (to) onMonthChange(to);
            }
          }}
        >
          {WEEK_LABELS.map((w, i) => (
            <div key={w} className={`cal__week ${i === 0 ? "is-sun" : ""}`} role="columnheader">
              {w}
            </div>
          ))}
          {cells.map((d, i) => {
            if (d === null) return <div key={`e${i}`} className="cal__cell is-empty" />;
            const date = iso(year, month, d);
            const n = amounts.get(date);
            const out = !!released?.has(date);
            const href = hrefFor?.(date) ?? null;
            const cls = ["cal__cell", n === undefined ? "" : `has-${level(n)}`, date === today ? "is-today" : "", date === picked ? "is-picked" : "", date > today || (hrefFor && !href) ? "is-future" : ""].join(" ");
            const inner = (
              <>
                <span className="cal__mark" aria-hidden />
                <span className="cal__num">{d}</span>
                <span className="cal__amount">{n === undefined ? "" : n > 0 ? amountText(n) : "直し"}</span>
                {out && <span className="cal__out" aria-hidden />}
              </>
            );
            const label = `${month}月${d}日${n === undefined ? "" : n > 0 ? `、${n}字` : "、書き直し"}${out ? "、公開した" : ""}`;
            return href ? (
              <Link key={date} href={href} className={cls} aria-label={label} role="gridcell">
                {inner}
              </Link>
            ) : onPick && n !== undefined ? (
              <button key={date} type="button" className={cls} aria-label={label} aria-pressed={date === picked} onClick={() => onPick(date)}>
                {inner}
              </button>
            ) : (
              <div key={date} className={cls} aria-label={label} role="gridcell">
                {inner}
              </div>
            );
          })}
        </div>
      </div>
      {released && (
        <p className="cal__legend">
          <i /> 公開した日
        </p>
      )}
    </div>
  );
}
