"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Calendar, CalendarLegend, YearView, type DayMark } from "@/components/Calendar";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { api } from "@/lib/api";
import { todayIn } from "@/lib/dates";

export default function BookPage() {
  const { year } = useParams<{ year: string }>();
  return (
    <Shell>
      <Gate>{({ profile }) => <MyYear key={year} year={Number(year)} timezone={profile.timezone} />}</Gate>
    </Shell>
  );
}

function MyYear({ year, timezone }: { year: number; timezone: string }) {
  const today = todayIn(timezone);
  const thisYear = Number(today.slice(0, 4));
  const [view, setView] = useState<"month" | "year">("month");
  const [month, setMonth] = useState(year === thisYear ? Number(today.slice(5, 7)) : 12);
  const [data, setData] = useState<{ days: { date: string; visibility: "public" | "private" }[]; drafts: string[] } | null>(null);

  useEffect(() => {
    api("GET", `/api/me/calendar/${year}`).then(setData).catch(() => setData({ days: [], drafts: [] }));
  }, [year]);

  const marks = useMemo(() => {
    const m = new Map<string, DayMark>();
    for (const d of data?.drafts ?? []) m.set(d, "draft");
    for (const d of data?.days ?? []) m.set(d.date, d.visibility);
    return m;
  }, [data]);

  const count = data?.days.length ?? 0;
  const opened = data?.days.filter((d) => d.visibility === "public").length ?? 0;

  return (
    <main className="page fade-in">
      <span className="eyebrow page-eyebrow">MY BOOK</span>
      <div className="cal-head">
        <div className="cal-head__title-wrap">
          <Link href={`/book/${year - 1}`} className="cal__arrow" aria-label="前の年">
            ‹
          </Link>
          <h1 className="cal-head__title">{year}年の本</h1>
          {year < thisYear ? (
            <Link href={`/book/${year + 1}`} className="cal__arrow" aria-label="次の年">
              ›
            </Link>
          ) : (
            <span className="cal__arrow" aria-hidden />
          )}
        </div>
        <p className="cal-head__sub">
          {count}日綴った・公開 {opened}日
        </p>
        <div className="segmented" role="group" aria-label="表示">
          <button type="button" aria-pressed={view === "month"} onClick={() => setView("month")}>
            月
          </button>
          <button type="button" aria-pressed={view === "year"} onClick={() => setView("year")}>
            年
          </button>
        </div>
      </div>

      {view === "month" ? (
        <Calendar
          year={year}
          month={month}
          onMonthChange={(m) => setMonth(Math.min(12, Math.max(1, m)))}
          marks={marks}
          today={today}
          hrefFor={(date, mark) => (mark === "public" || mark === "private" ? `/read/${date}` : date <= today ? `/write/${date}` : null)}
        />
      ) : (
        <YearView
          year={year}
          marks={marks}
          today={today}
          onPick={(m) => {
            setMonth(m);
            setView("month");
          }}
        />
      )}
      <CalendarLegend own />
    </main>
  );
}
