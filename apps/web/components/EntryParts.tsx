import Link from "next/link";
import type { Direction } from "@/lib/config";
import { fullDate, kanjiMonthDay, kanjiYear, monthDay, parts, weekday } from "@/lib/dates";

/** 1ページ目の見出し */
export function EntryHeading({
  date,
  direction,
  recordedDate,
  author,
}: {
  date: string;
  direction: Direction;
  recordedDate: string | null;
  author?: { handle: string; display_name: string };
}) {
  const v = direction === "vertical";
  const { y } = parts(date);
  return (
    <div className="dateline">
      <span className="dateline__main">{v ? kanjiMonthDay(date) : `${monthDay(date)}`}</span>
      <span className="dateline__sub">
        {v ? `${kanjiYear(y)}年` : `${y}年`}・{weekday(date)}曜
        {recordedDate && <span className="late-mark">　{v ? kanjiMonthDay(recordedDate) : monthDay(recordedDate)} 記録</span>}
      </span>
      {author && (
        <span className="dateline__sub">
          <Link href={`/@${author.handle}`} className="dateline__author">
            {author.display_name}
          </Link>
        </span>
      )}
    </div>
  );
}

/** 奥付 */
export function Colophon({
  date,
  recordedDate,
  author,
  chars,
  prevHref,
  nextHref,
  extra,
}: {
  date: string;
  recordedDate: string | null;
  author?: { handle: string; display_name: string };
  chars: number;
  prevHref: string | null;
  nextHref: string | null;
  extra?: React.ReactNode;
}) {
  return (
    <div>
      <dl className="colophon">
        <p className="colophon__title">奥付</p>
        <div className="colophon__row">
          <dt>日付</dt>
          <dd>{fullDate(date)}</dd>
        </div>
        {recordedDate && (
          <div className="colophon__row">
            <dt>記録</dt>
            <dd>{fullDate(recordedDate)}</dd>
          </div>
        )}
        {author && (
          <div className="colophon__row">
            <dt>書き手</dt>
            <dd>
              <Link href={`/@${author.handle}`} style={{ borderBottom: "1px solid var(--rule-strong)" }}>
                {author.display_name}
              </Link>
            </dd>
          </div>
        )}
        <div className="colophon__row">
          <dt>字数</dt>
          <dd>{chars.toLocaleString()}字</dd>
        </div>
      </dl>
      <div className="colophon__nav">
        {prevHref ? (
          <Link href={prevHref} className="btn btn--ghost">
            ‹ 前の日
          </Link>
        ) : (
          <span />
        )}
        {nextHref ? (
          <Link href={nextHref} className="btn btn--ghost">
            次の日 ›
          </Link>
        ) : (
          <span />
        )}
      </div>
      <div className="colophon__links">
        <Link href={`/day/${date}`} className="btn btn--ghost">
          同じ日の、誰かの文章
        </Link>
        {extra}
      </div>
    </div>
  );
}
