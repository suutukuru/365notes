"use client";

import Link from "next/link";
import { useRef } from "react";
import { daysInMonth, iso, kanjiNumber, MONTH_NAMES, WEEK_LABELS } from "@/lib/dates";

export type DayMark = "public" | "private" | "draft";

/**
 * 月ごとの暦。投稿のある日に朱のしるしを付ける。
 *   公開＝朱の塗り / 非公開＝朱の輪 / 下書きのみ＝薄墨の点（いずれも本人の暦のみ。他人の暦は公開だけ）
 */
export function Calendar({
  year,
  month,
  onMonthChange,
  marks,
  hrefFor,
  today,
}: {
  year: number;
  month: number; // 1-12
  onMonthChange: (m: number) => void;
  marks: Map<string, DayMark>;
  hrefFor: (date: string, mark: DayMark | undefined) => string | null;
  today: string;
}) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const n = daysInMonth(year, month);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  // 月ごとの記録の数（年の帯に使う）
  const perMonth = Array.from({ length: 12 }, () => 0);
  for (const [d, m] of marks) {
    if (m !== "draft" && d.startsWith(`${year}-`)) perMonth[Number(d.slice(5, 7)) - 1]!++;
  }

  // 横スワイプで月送り
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div className="cal">
      <nav className="cal__strip" aria-label="月">
        {perMonth.map((count, i) => (
          <button
            key={i}
            type="button"
            className="cal__strip-month"
            aria-current={i + 1 === month ? "true" : undefined}
            onClick={() => onMonthChange(i + 1)}
          >
            <span className="cal__strip-num">{i + 1}</span>
            <span className="cal__strip-bar" style={{ "--fill": Math.min(1, count / 20) } as React.CSSProperties} />
          </button>
        ))}
      </nav>

      <div className="cal__head">
        <button type="button" className="cal__arrow" onClick={() => onMonthChange(month - 1)} disabled={month <= 1} aria-label="前の月">
          ‹
        </button>
        <h2 className="cal__title">
          <span className="cal__title-month">{kanjiNumber(month)}月</span>
          <span className="cal__title-old">{MONTH_NAMES[month - 1]}</span>
        </h2>
        <button type="button" className="cal__arrow" onClick={() => onMonthChange(month + 1)} disabled={month >= 12} aria-label="次の月">
          ›
        </button>
      </div>

      <div
        className="cal__grid"
        role="grid"
        onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) {
            onMonthChange(dx < 0 ? Math.min(12, month + 1) : Math.max(1, month - 1));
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
          const mark = marks.get(date);
          const href = hrefFor(date, mark);
          const cls = [
            "cal__cell",
            mark ? `has-${mark}` : "",
            date === today ? "is-today" : "",
            date > today ? "is-future" : "",
          ].join(" ");
          const inner = (
            <>
              <span className="cal__num">{d}</span>
              <span className="cal__mark" aria-hidden />
            </>
          );
          const label = `${month}月${d}日${mark === "public" ? "（ひらいた記録）" : mark === "private" ? "（とじた記録）" : mark === "draft" ? "（書きかけ）" : ""}`;
          return href ? (
            <Link key={date} href={href} className={cls} aria-label={label} role="gridcell">
              {inner}
            </Link>
          ) : (
            <div key={date} className={cls} aria-label={label} role="gridcell">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}
