"use client";

import Link from "next/link";
import { useRef } from "react";
import { daysInMonth, iso, MONTH_NAMES, WEEK_LABELS } from "@/lib/dates";

export type DayMark = "public" | "private" | "draft";

/**
 * 月ごとの暦。記録のある日に朱のしるしを付ける。
 *   公開＝朱の丸（判子） / 非公開＝淡い墨の丸 / 書きかけ＝小さな点
 *   （他人の暦では、公開の日だけが渡される）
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

  let written = 0;
  for (const [d, m] of marks) if (m !== "draft" && d.startsWith(`${year}-${String(month).padStart(2, "0")}`)) written++;

  // 横スワイプで月送り
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div className="panel cal">
      <div className="cal__head">
        <h2 className="cal__title">
          <span className="cal__title-month">{month}月</span>
          <span className="cal__title-old">{MONTH_NAMES[month - 1]}</span>
          <span className="faint small">{written ? `${written}日綴った` : ""}</span>
        </h2>
        <div className="cal__arrows">
          <button type="button" className="cal__arrow" onClick={() => onMonthChange(month - 1)} disabled={month <= 1} aria-label="前の月">
            ‹
          </button>
          <button type="button" className="cal__arrow" onClick={() => onMonthChange(month + 1)} disabled={month >= 12} aria-label="次の月">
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
          const cls = ["cal__cell", mark ? `has-${mark}` : "", date === today ? "is-today" : "", date > today ? "is-future" : ""].join(" ");
          const inner = (
            <>
              <span className="cal__mark" aria-hidden />
              <span className="cal__num">{d}</span>
            </>
          );
          const label = `${month}月${d}日${mark === "public" ? "（公開）" : mark === "private" ? "（非公開）" : mark === "draft" ? "（書きかけ）" : ""}`;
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

/** 一年を見わたす：十二の小さな月。月を押すとその月をひらく */
export function YearView({
  year,
  marks,
  today,
  onPick,
}: {
  year: number;
  marks: Map<string, DayMark>;
  today: string;
  onPick: (month: number) => void;
}) {
  const curMonth = today.startsWith(`${year}-`) ? Number(today.slice(5, 7)) : 0;
  return (
    <div className="year">
      {Array.from({ length: 12 }, (_, i) => {
        const m = i + 1;
        const first = new Date(Date.UTC(year, i, 1)).getUTCDay();
        const n = daysInMonth(year, m);
        let count = 0;
        const dots = [
          ...Array.from({ length: first }, (_, k) => <span key={`b${k}`} className="year__dot is-blank" />),
          ...Array.from({ length: n }, (_, k) => {
            const date = iso(year, m, k + 1);
            const mark = marks.get(date);
            if (mark && mark !== "draft") count++;
            return <span key={date} className={`year__dot ${mark ? `has-${mark}` : ""} ${date > today ? "is-future" : ""}`} />;
          }),
        ];
        return (
          <button key={m} type="button" className={`year__month ${m === curMonth ? "is-current" : ""}`} onClick={() => onPick(m)}>
            <span className="year__label">
              {m}月<small>{count ? `${count}日` : ""}</small>
            </span>
            <span className="year__dots">{dots}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CalendarLegend({ own }: { own: boolean }) {
  return (
    <div className="cal__legend">
      <span>
        <i style={{ background: "var(--accent)" }} />
        公開
      </span>
      {own && (
        <>
          <span>
            <i style={{ background: "var(--paper-deep)", boxShadow: "inset 0 0 0 1px var(--rule-strong)" }} />
            非公開
          </span>
          <span>
            <i style={{ background: "var(--ink-faint)", width: "0.35rem", height: "0.35rem" }} />
            書きかけ
          </span>
        </>
      )}
    </div>
  );
}
