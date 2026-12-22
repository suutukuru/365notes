"use client";

import Link from "next/link";
import { useRef } from "react";
import { daysInMonth, iso, WEEK_LABELS } from "@/lib/dates";

export type DayMark = "released" | "changed" | "written";
const MARK_LABEL: Record<DayMark, string> = { released: "（公開した）", changed: "（公開したあと直している）", written: "（書いた）" };

/** 月ごとの暦（書き手本人用）。書いた日＝淡い墨の丸 / 出した日＝朱の丸。日をさわるとその頁へ */
export function Calendar({
  month: ym,
  min,
  max,
  onMonthChange,
  marks,
  hrefFor,
  today,
}: {
  /** YYYY-MM */
  month: string;
  /** 作品の最初の日と最後の日。この範囲の月だけをめくれる */
  min: string;
  max: string;
  onMonthChange: (ym: string) => void;
  marks: Map<string, DayMark>;
  hrefFor: (date: string) => string | null;
  today: string;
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

  let written = 0;
  for (const d of marks.keys()) if (d.startsWith(ym)) written++;

  // 横スワイプで月送り
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div className="panel cal">
      <div className="cal__head">
        <h2 className="cal__title">
          <span className="cal__title-month">{month}月</span>
          <span className="cal__title-old">{year}年</span>
          <span className="faint small">{written ? `${written}日書いた` : ""}</span>
        </h2>
        <div className="cal__arrows">
          <button type="button" className="cal__arrow" onClick={() => prev && onMonthChange(prev)} disabled={!prev} aria-label="前の月">
            ‹
          </button>
          <button type="button" className="cal__arrow" onClick={() => next && onMonthChange(next)} disabled={!next} aria-label="次の月">
            ›
          </button>
        </div>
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
          const mark = marks.get(date);
          const href = hrefFor(date);
          const cls = ["cal__cell", mark ? `has-${mark}` : "", date === today ? "is-today" : "", !href ? "is-future" : ""].join(" ");
          const inner = (
            <>
              <span className="cal__mark" aria-hidden />
              <span className="cal__num">{d}</span>
            </>
          );
          const label = `${month}月${d}日${mark ? MARK_LABEL[mark] : ""}`;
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

export function CalendarLegend() {
  return (
    <div className="cal__legend">
      <span>
        <i style={{ background: "var(--shu)" }} />
        公開した
      </span>
      <span>
        <i style={{ background: "var(--paper-deep)", boxShadow: "inset 0 0 0 1px var(--rule-strong)" }} />
        書いた
      </span>
    </div>
  );
}
