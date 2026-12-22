import type { Direction } from "@/lib/config";
import { dayLabel, kanjiMonthDay, monthDay, weekday } from "@/lib/dates";
import type { Heading } from "@/lib/api";

/** 頁の頭に刷るもの。何も刷らないときは null（本文が一行目から始まる） */
export function pageHeading({ heading, day, date, direction, dated }: { heading: Heading; day: number; dated: number; date: string | null; direction: Direction }) {
  if (heading === "none") return null;
  const when = date && `${direction === "vertical" ? kanjiMonthDay(date) : monthDay(date)}（${weekday(date)}）`;
  if (heading === "date" && when) return <span className="head-main">{when}</span>;
  return (
    <>
      <span className="head-main">{dayLabel(day, { dated })}</span>
      {heading === "day_date" && when && <span className="head-sub">{when}</span>}
    </>
  );
}
