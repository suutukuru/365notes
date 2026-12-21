"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Calendar, type DayMark } from "@/components/Calendar";
import { Masthead } from "@/components/Masthead";
import { api } from "@/lib/api";
import { kanjiYear, todayIn } from "@/lib/dates";

/** 他の人の暦（公開投稿の日だけ） */
export default function UserYearPage() {
  const { handle, year: y } = useParams<{ handle: string; year: string }>();
  const h = decodeURIComponent(handle);
  const year = Number(y);
  const [days, setDays] = useState<string[] | null>(null);
  const [month, setMonth] = useState(1);
  const today = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);

  useEffect(() => {
    api<{ days: string[] }>("GET", `/api/users/${encodeURIComponent(h)}/calendar/${year}`)
      .then((r) => {
        setDays(r.days);
        // 最初に記録のある月をひらく
        if (r.days[0]) setMonth(Number(r.days[r.days.length - 1]!.slice(5, 7)));
      })
      .catch(() => setDays([]));
  }, [h, year]);

  const marks = useMemo(() => new Map<string, DayMark>((days ?? []).map((d) => [d, "public"])), [days]);

  return (
    <>
      <Masthead />
      <main className="page fade-in">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "1.6rem 0 1.4rem" }}>
          <Link href={`/@${h}`} className="faint small">
            ‹ @{h}
          </Link>
          <h1 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 500, letterSpacing: "0.3em" }}>{kanjiYear(year)}年</h1>
          <span className="muted small">{days?.length ?? 0}日</span>
        </div>
        <Calendar
          year={year}
          month={month}
          onMonthChange={(m) => setMonth(Math.min(12, Math.max(1, m)))}
          marks={marks}
          today={today}
          hrefFor={(date, mark) => (mark ? `/@${h}/${date}` : null)}
        />
      </main>
    </>
  );
}
