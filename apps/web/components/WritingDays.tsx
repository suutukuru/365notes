"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { monthDay, todayIn } from "@/lib/dates";
import { workTitle } from "@/lib/works";
import { amountText, Calendar } from "./Calendar";

type Row = { date: string; chars: number; work_id: string; title: string };

/** 「私」の暦：すべての本を合わせて、何日に何字書いたか。日をさわると、本ごとの内訳が出る */
export function WritingDays({ timezone }: { timezone: string }) {
  const today = todayIn(timezone);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    api<{ days: Row[] }>("GET", "/api/me/days")
      .then((r) => setRows(r.days))
      .catch(() => setFailed(true));
  }, []);
  const amounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.date, (m.get(r.date) ?? 0) + r.chars);
    return m;
  }, [rows]);
  const list = rows?.filter((r) => r.date === picked) ?? [];
  return (
    <>
      <h2 className="section-title">書いた日</h2>
      {failed ? (
        <p className="field__hint">いまは読み込めません。つながっているところで、開き直してください。</p>
      ) : (
        <>
          <Calendar
            month={month}
            min={rows?.[0]?.date ?? today}
            max={today}
            onMonthChange={(m) => (setMonth(m), setPicked(null))}
            amounts={amounts}
            today={today}
            picked={picked}
            onPick={(d) => setPicked(d === picked ? null : d)}
          />
          {picked && (
            <div className="cal__day" role="status">
              <strong>{monthDay(picked)}</strong>
              <ul>
                {list.map((r) => (
                  <li key={r.work_id}>
                    <Link href={`/w/${r.work_id}/toc`}>{workTitle(r)}</Link>
                    <span>{r.chars > 0 ? `${amountText(r.chars)}字` : "書き直し"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
