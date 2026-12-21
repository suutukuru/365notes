"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Calendar, type DayMark } from "@/components/Calendar";
import { Gate } from "@/components/Gate";
import { Masthead } from "@/components/Masthead";
import { api } from "@/lib/api";
import { kanjiYear, todayIn } from "@/lib/dates";

export default function BookPage() {
  const { year } = useParams<{ year: string }>();
  return (
    <>
      <Masthead />
      <Gate>{({ profile }) => <MyYear year={Number(year)} timezone={profile.timezone} />}</Gate>
    </>
  );
}

function MyYear({ year, timezone }: { year: number; timezone: string }) {
  const today = todayIn(timezone);
  const thisYear = Number(today.slice(0, 4));
  const [month, setMonth] = useState(year === thisYear ? Number(today.slice(5, 7)) : 1);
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

  return (
    <main className="page fade-in">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "1.6rem 0 1.4rem" }}>
        <Link href={`/book/${year - 1}`} className="faint small">
          ‹ {year - 1}
        </Link>
        <h1 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 500, letterSpacing: "0.3em" }}>
          {kanjiYear(year)}年の本
          <span className="muted small" style={{ marginLeft: "0.8em", letterSpacing: "0.1em" }}>
            {count}日
          </span>
        </h1>
        {year < thisYear ? (
          <Link href={`/book/${year + 1}`} className="faint small">
            {year + 1} ›
          </Link>
        ) : (
          <span />
        )}
      </div>
      <Calendar
        year={year}
        month={month}
        onMonthChange={(m) => setMonth(Math.min(12, Math.max(1, m)))}
        marks={marks}
        today={today}
        hrefFor={(date, mark) => (mark === "public" || mark === "private" ? `/read/${date}` : date <= today ? `/write/${date}` : null)}
      />
      <div className="cal__legend">
        <span>
          <i style={{ background: "var(--shu)" }} />
          ひらいた日
        </span>
        <span>
          <i style={{ border: "1.5px solid var(--shu)" }} />
          とじた日
        </span>
        <span>
          <i style={{ background: "var(--ink-faint)", width: "0.3rem", height: "0.3rem" }} />
          書きかけ
        </span>
      </div>
    </main>
  );
}
